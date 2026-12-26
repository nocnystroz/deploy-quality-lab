import type { Artifact, Metrics, TestProfile, TestRun } from "../shared/types";
import { blockedUrlPatterns } from "../shared/network";

type Debuggee = chrome.debugger.Debuggee;
interface NetworkRecord {
  request?: any;
  response?: any;
  started?: number;
  finished?: number;
  encodedDataLength?: number;
  /** Bytes seen so far; used for requests that have not finished. */
  receivedBytes?: number;
  redirectURL?: string;
}

const transferredBytes = (records: Map<string, NetworkRecord>) =>
  [...records.values()].reduce(
    (sum, record) => sum + (record.encodedDataLength ?? record.receivedBytes ?? 0),
    0,
  );

const send = (target: Debuggee, method: string, params?: object) =>
  chrome.debugger.sendCommand(target, method, params);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Mirrors the relevant web-vitals behaviour without adding code to the tested app.
// `first-input` is deliberately observed as a fallback: Event Timing can filter
// very fast interactions even when `event` is observed with a low threshold.
export function vitalsProbeSource(): string {
  return `(() => {
    const vitals = window.__deploySpeedVitals = {
      lcp: undefined, cls: 0, inp: undefined, inpEntries: [],
      eventTimingSupported: PerformanceObserver.supportedEntryTypes?.includes('event') || false,
      firstInputSupported: PerformanceObserver.supportedEntryTypes?.includes('first-input') || false
    };
    const interactions = new Map();
    const updateInp = entry => {
      const duration = Number(entry.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const key = entry.interactionId || ('first-' + entry.startTime + '-' + entry.name);
      interactions.set(key, Math.max(interactions.get(key) || 0, duration));
      const values = [...interactions.values()].sort((a, b) => b - a);
      vitals.inp = values[Math.floor(values.length / 50)];
      vitals.inpEntries = [...interactions.entries()].slice(-12).map(([interactionId, value]) => ({ interactionId, duration: value }));
    };
    const observe = (type, callback, options = {}) => {
      try { new PerformanceObserver(list => list.getEntries().forEach(callback)).observe({ type, buffered: true, ...options }); }
      catch (error) { vitals[type + 'ObserverError'] = String(error); }
    };
    observe('largest-contentful-paint', entry => { vitals.lcp = Math.max(vitals.lcp || 0, entry.startTime || 0); });
    // Core Web Vitals CLS: largest session window (gaps < 1 s, window <= 5 s).
    let sessionValue = 0, sessionStart = 0, sessionEnd = 0;
    observe('layout-shift', entry => {
      if (entry.hadRecentInput) return;
      if (sessionValue && entry.startTime - sessionEnd < 1000 && entry.startTime - sessionStart < 5000) sessionValue += entry.value || 0;
      else { sessionValue = entry.value || 0; sessionStart = entry.startTime; }
      sessionEnd = entry.startTime;
      vitals.cls = Math.max(vitals.cls, sessionValue);
    });
    observe('first-input', updateInp);
    observe('event', updateInp, { durationThreshold: 16 });
  })()`;
}

function cdpEvent(
  target: Debuggee,
  method: string,
  timeout = 30_000,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.debugger.onEvent.removeListener(listener);
      reject(new Error(`Timeout: ${method}`));
    }, timeout);
    const listener = (source: Debuggee, event: string, params: any) => {
      if (source.tabId === target.tabId && event === method) {
        clearTimeout(timer);
        chrome.debugger.onEvent.removeListener(listener);
        resolve(params);
      }
    };
    chrome.debugger.onEvent.addListener(listener);
  });
}

function toHar(records: Map<string, NetworkRecord>): string {
  const entries = [...records.values()]
    .filter((record) => record.request && record.response)
    .map((record) => ({
      startedDateTime: new Date().toISOString(),
      time: Math.max(
        0,
        ((record.finished ?? record.started ?? 0) - (record.started ?? 0)) *
          1000,
      ),
      request: {
        method: record.request.method,
        url: record.request.url,
        httpVersion: "HTTP/1.1",
        headers: Object.entries(record.request.headers ?? {}).map(
          ([name, value]) => ({ name, value: String(value) }),
        ),
        queryString: [],
        cookies: [],
        headersSize: -1,
        bodySize: -1,
      },
      response: {
        status: record.response.status,
        statusText: record.response.statusText ?? "",
        httpVersion: "HTTP/1.1",
        headers: Object.entries(record.response.headers ?? {}).map(
          ([name, value]) => ({ name, value: String(value) }),
        ),
        cookies: [],
        content: {
          size: record.encodedDataLength ?? 0,
          mimeType: record.response.mimeType ?? "",
        },
        redirectURL: record.redirectURL ?? "",
        headersSize: -1,
        bodySize: record.encodedDataLength ?? -1,
      },
      cache: {},
      timings: { send: 0, wait: -1, receive: -1 },
    }));
  return JSON.stringify(
    {
      log: {
        version: "1.2",
        creator: { name: "Deploy Speed Tester", version: "0.1.0" },
        entries,
      },
    },
    null,
    2,
  );
}

async function runActions(
  target: Debuggee,
  profile: TestProfile,
): Promise<void> {
  const tabId = target.tabId;
  if (tabId === undefined) throw new Error("Brak karty dla interakcji.");
  for (const action of profile.actions) {
    if (action.type === "wait") {
      await sleep(action.durationMs);
      continue;
    }
    const deadline =
      Date.now() + (action.type === "click" ? action.timeoutMs : 0);
    let found = false;
    do {
      const result = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: (step: typeof action) => {
          if (step.type === "scroll") {
            window.scrollTo(step.x, step.y);
            return true;
          }
          const el = document.querySelector(
            step.selector,
          ) as HTMLElement | null;
          if (!el) return { found: false };
          el.scrollIntoView({ block: "center", inline: "center" });
          const rect = el.getBoundingClientRect();
          return {
            found: true,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
        },
        args: [action],
      });
      const value = result[0]?.result as
        boolean | { found: boolean; x?: number; y?: number } | undefined;
      if (action.type === "scroll") found = value === true;
      else if (
        value &&
        typeof value !== "boolean" &&
        value.found &&
        typeof value.x === "number" &&
        typeof value.y === "number"
      ) {
        await send(target, "Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: value.x,
          y: value.y,
          button: "left",
          clickCount: 1,
        });
        await send(target, "Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: value.x,
          y: value.y,
          button: "left",
          clickCount: 1,
        });
        found = true;
      }
      if (!found && action.type === "click") await sleep(100);
    } while (!found && Date.now() < deadline);
    if (!found)
      throw new Error(
        `Nie znaleziono elementu dla kroku: ${action.type === "click" ? action.selector : "scroll"}`,
      );
    if (action.type === "click") await sleep(Math.min(action.timeoutMs, 1_000));
  }
}

/** Reads navigation timing of the loaded page, before interactions can replace the document. */
async function navigationTiming(tabId: number) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: () => {
        const navigation = performance.getEntriesByType("navigation")[0] as
          PerformanceNavigationTiming | undefined;
        return (
          navigation && {
            responseStart: navigation.responseStart,
            domContentLoadedEventEnd: navigation.domContentLoadedEventEnd,
            loadEventEnd: navigation.loadEventEnd,
            duration: navigation.duration,
          }
        );
      },
    });
    const nav = result?.result;
    // loadEventEnd and duration stay 0 until the load handlers have returned.
    if (nav && nav.loadEventEnd > 0 && nav.duration > 0) return nav;
    await sleep(100);
  }
  throw new Error("Brak danych Navigation Timing dla załadowanej strony.");
}

async function pageMetrics(
  tabId: number,
  nav: Awaited<ReturnType<typeof navigationTiming>>,
  transferBytes: number,
): Promise<{ metrics: Metrics; vitals: unknown }> {
  const [snapshot] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: () => ({
      fcp: performance
        .getEntriesByType("paint")
        .find((p) => p.name === "first-contentful-paint")?.startTime,
      vitals: (window as any).__deploySpeedVitals,
    }),
  });
  const value = snapshot.result as any;
  return {
    metrics: {
      totalMs: Math.round(nav.duration),
      ttfbMs: nav.responseStart,
      domContentLoadedMs: nav.domContentLoadedEventEnd,
      loadMs: nav.loadEventEnd,
      fcpMs: value.fcp,
      lcpMs: value.vitals?.lcp,
      cls: value.vitals?.cls,
      inpMs: value.vitals?.inp,
      transferBytes,
    },
    vitals: value.vitals,
  };
}

async function readTrace(target: Debuggee, stream: string): Promise<string> {
  let output = "";
  while (true) {
    const chunk = (await send(target, "IO.read", { handle: stream })) as {
      data?: string;
      eof?: boolean;
    };
    output += chunk.data ?? "";
    if (chunk.eof) break;
  }
  await send(target, "IO.close", { handle: stream });
  return output;
}

export async function runBrowser(
  profile: TestProfile,
  url: string,
  index: number,
  /** Tracing slows the page down, so it is only enabled for unmeasured diagnostic runs. */
  { trace = false, onTab }: { trace?: boolean; onTab?: (tabId: number) => void } = {},
): Promise<TestRun> {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  // Core Web Vitals intentionally do not report FCP/LCP for background pages.
  // Keeping this short-lived test tab foregrounded also lets Event Timing record
  // the configured click interaction for INP.
  const tab = await chrome.tabs.create({ url: "about:blank", active: true });
  if (tab.id === undefined)
    throw new Error("Nie udało się utworzyć karty testowej.");
  onTab?.(tab.id);
  const target = { tabId: tab.id };
  const records = new Map<string, NetworkRecord>();
  const debugEvents: { at: string; method: string }[] = [];
  let mainFrameId: string | undefined;
  let mainRequestId: string | undefined;
  let redirects = 0;
  const onEvent = (source: Debuggee, method: string, params: any) => {
    if (source.tabId !== tab.id) return;
    if (profile.debugMode && debugEvents.length < 500)
      debugEvents.push({ at: new Date().toISOString(), method });
    if (method === "Network.requestWillBeSent") {
      // A redirect reuses the requestId: keep the finished hop under its own key.
      const previous = records.get(params.requestId);
      if (previous && params.redirectResponse)
        records.set(`${params.requestId}:redirect:${++redirects}`, {
          ...previous,
          response: params.redirectResponse,
          finished: params.timestamp,
          encodedDataLength: params.redirectResponse.encodedDataLength ?? 0,
          redirectURL: params.request.url,
        });
      records.set(params.requestId, {
        request: params.request,
        started: params.timestamp,
      });
      // The first main-frame navigation; its final response carries the page status.
      if (
        !mainRequestId &&
        params.type === "Document" &&
        params.frameId === mainFrameId &&
        params.requestId === params.loaderId
      )
        mainRequestId = params.requestId;
    }
    if (method === "Network.dataReceived") {
      const r = records.get(params.requestId);
      if (r)
        r.receivedBytes =
          (r.receivedBytes ?? r.response?.encodedDataLength ?? 0) +
          (params.encodedDataLength ?? 0);
    }
    if (method === "Network.responseReceived") {
      const r = records.get(params.requestId) ?? {};
      r.response = params.response;
      records.set(params.requestId, r);
    }
    if (method === "Network.loadingFinished") {
      const r = records.get(params.requestId) ?? {};
      r.finished = params.timestamp;
      r.encodedDataLength = params.encodedDataLength;
      records.set(params.requestId, r);
    }
  };
  chrome.debugger.onEvent.addListener(onEvent);
  try {
    await chrome.debugger.attach(target, "1.3");
    await send(target, "Network.enable");
    await send(target, "Performance.enable");
    await send(target, "Page.enable");
    const frames = (await send(target, "Page.getFrameTree")) as {
      frameTree: { frame: { id: string } };
    };
    mainFrameId = frames.frameTree.frame.id;
    await send(target, "Emulation.setFocusEmulationEnabled", {
      enabled: true,
    }).catch(() => undefined);
    await send(target, "Page.addScriptToEvaluateOnNewDocument", {
      source: vitalsProbeSource(),
    });
    await send(target, "Network.setCacheDisabled", {
      cacheDisabled: profile.disableCache,
    });
    if (profile.userAgent)
      await send(target, "Network.setUserAgentOverride", {
        userAgent: profile.userAgent,
      });
    const blockedPatterns = blockedUrlPatterns(profile.blockedPatterns);
    if (blockedPatterns.length)
      await send(target, "Network.setBlockedURLs", { urls: blockedPatterns });
    if (profile.network)
      await send(target, "Network.emulateNetworkConditions", {
        offline: false,
        latency: profile.network.latencyMs,
        downloadThroughput:
          profile.network.downloadKbps > 0
            ? (profile.network.downloadKbps * 1024) / 8
            : -1,
        uploadThroughput:
          profile.network.uploadKbps > 0
            ? (profile.network.uploadKbps * 1024) / 8
            : -1,
        connectionType: "other",
      });
    if (profile.cpuSlowdown && profile.cpuSlowdown !== 1)
      await send(target, "Emulation.setCPUThrottlingRate", {
        rate: profile.cpuSlowdown,
      });
    if (profile.viewport)
      await send(
        target,
        "Emulation.setDeviceMetricsOverride",
        profile.viewport,
      );
    if (trace)
      await send(target, "Tracing.start", {
        categories: "devtools.timeline,blink.user_timing,loading",
        transferMode: "ReturnAsStream",
      });
    const loaded = cdpEvent(
      target,
      "Page.loadEventFired",
      profile.requestTimeoutMs ?? 30_000,
    );
    await chrome.tabs.update(tab.id, { url });
    await loaded;
    const nav = await navigationTiming(tab.id);
    await runActions(target, profile);
    await sleep(1_000);
    const { metrics, vitals } = await pageMetrics(
      tab.id,
      nav,
      transferredBytes(records),
    );
    metrics.status = mainRequestId
      ? records.get(mainRequestId)?.response?.status
      : undefined;
    const artifacts: Artifact[] = [
      {
        kind: "har",
        filename: `run-${index}.har`,
        mimeType: "application/json",
        content: toHar(records),
      },
    ];
    if (trace) {
      const traceComplete = cdpEvent(
        target,
        "Tracing.tracingComplete",
        profile.requestTimeoutMs ?? 30_000,
      );
      await send(target, "Tracing.end");
      const traceInfo = await traceComplete;
      if (traceInfo.stream)
        artifacts.push({
          kind: "trace",
          filename: "diagnostic-trace.json",
          mimeType: "application/json",
          content: await readTrace(target, traceInfo.stream),
        });
    }
    if (profile.debugMode)
      artifacts.push({
        kind: "debug",
        filename: `run-${index}-debug.json`,
        mimeType: "application/json",
        content: JSON.stringify(
          {
            url,
            config: {
              disableCache: profile.disableCache,
              blockedPatterns,
              network: profile.network,
              viewport: profile.viewport,
            },
            vitals,
            events: debugEvents,
          },
          null,
          2,
        ),
      });
    return {
      id: crypto.randomUUID(),
      url,
      index,
      startedAt,
      durationMs: performance.now() - start,
      metrics,
      artifacts,
    };
  } catch (error) {
    return {
      id: crypto.randomUUID(),
      url,
      index,
      startedAt,
      durationMs: performance.now() - start,
      error: String(error),
      artifacts: profile.debugMode
        ? [
            {
              kind: "debug",
              filename: `run-${index}-debug.json`,
              mimeType: "application/json",
              content: JSON.stringify(
                { url, error: String(error), events: debugEvents },
                null,
                2,
              ),
            },
          ]
        : undefined,
    };
  } finally {
    chrome.debugger.onEvent.removeListener(onEvent);
    await chrome.debugger.detach(target).catch(() => undefined);
    await chrome.tabs.remove(tab.id).catch(() => undefined);
  }
}
