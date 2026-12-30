import type { Language } from "../shared/i18n";
import type {
  Artifact,
  SmokeCase,
  SmokeCheckResult,
  SmokeSuite,
} from "../shared/types";
import { blockedUrlPatterns } from "../shared/network";
import { smokeUrl } from "../shared/smoke";
import { createPageMonitor, errorFailures, statusFailures, xRobotsTagDirectives } from "../shared/page-monitor";
import { indexingFailure, seoFailure } from "../shared/smoke-messages";
import { counted } from "../shared/plural";
import { tr } from "../shared/i18n";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (
  target: chrome.debugger.Debuggee,
  method: string,
  params?: object,
) => chrome.debugger.sendCommand(target, method, params);
function event(
  target: chrome.debugger.Debuggee,
  name: string,
  timeout: number,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.debugger.onEvent.removeListener(listener);
      reject(new Error(`Timeout: ${name}`));
    }, timeout);
    const listener = (
      source: chrome.debugger.Debuggee,
      method: string,
      params: any,
    ) => {
      if (source.tabId === target.tabId && method === name) {
        clearTimeout(timer);
        chrome.debugger.onEvent.removeListener(listener);
        resolve(params);
      }
    };
    chrome.debugger.onEvent.addListener(listener);
  });
}
async function trace(
  target: chrome.debugger.Debuggee,
  timeout: number,
): Promise<Artifact | undefined> {
  const complete = event(target, "Tracing.tracingComplete", timeout);
  await send(target, "Tracing.end");
  const info = await complete;
  if (!info.stream) return undefined;
  let output = "";
  while (true) {
    const chunk = (await send(target, "IO.read", { handle: info.stream })) as {
      data?: string;
      eof?: boolean;
    };
    output += chunk.data ?? "";
    if (chunk.eof) break;
  }
  await send(target, "IO.close", { handle: info.stream });
  return {
    kind: "trace",
    filename: "smoke-trace.json",
    mimeType: "application/json",
    content: output,
  };
}

type Interaction = NonNullable<SmokeCheckResult["interactions"]>[number];

function normalizedUrl(value: string, base: string): string | undefined {
  try {
    const url = new URL(value, base);
    url.hash = "";
    return url.href;
  } catch {
    return undefined;
  }
}

export function hasReciprocalHreflang(
  html: string,
  sourceUrl: string,
  sourceLanguage: string,
  targetUrl: string,
): boolean {
  const source = normalizedUrl(sourceUrl, targetUrl);
  return [...html.matchAll(/<link\b[^>]*>/gi)].some(([tag]) => {
    const attr = (name: string) =>
      new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag)?.[1];
    const rel = attr("rel")?.toLowerCase().split(/\s+/) ?? [];
    const href = attr("href");
    return (
      rel.includes("alternate") &&
      attr("hreflang")?.toLowerCase() === sourceLanguage.toLowerCase() &&
      href !== undefined &&
      normalizedUrl(href, targetUrl) === source
    );
  });
}

async function hreflangsAreReciprocal(
  links: { href: string }[],
  sourceUrl: string,
  sourceLanguage: string,
): Promise<boolean> {
  if (!links.length || !sourceLanguage) return false;
  const checks = await Promise.all(
    links.map(async (link) => {
      try {
        const response = await fetch(link.href);
        return (
          response.ok &&
          hasReciprocalHreflang(
            await response.text(),
            sourceUrl,
            sourceLanguage,
            link.href,
          )
        );
      } catch {
        return false;
      }
    }),
  );
  return checks.every(Boolean);
}
async function snapshot(tabId: number) {
  const result = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: () => {
      const resources = performance.getEntriesByType(
        "resource",
      ) as PerformanceResourceTiming[];
      return {
        at: performance.now(),
        url: location.href,
        resources: resources.length,
        bytes: resources.reduce(
          (sum, item) => sum + (item.transferSize || 0),
          0,
        ),
      };
    },
  });
  return result[0]?.result as {
    at: number;
    url: string;
    resources: number;
    bytes: number;
  };
}
async function actions(
  tabId: number,
  steps: SmokeCase["actions"],
  failures: string[],
  lang: Language,
): Promise<Interaction[]> {
  const measurements: Interaction[] = [];
  for (const step of steps) {
    if (step.type === "wait") {
      await sleep(step.durationMs);
      continue;
    }
    if (step.type === "scroll") {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (x, y) => window.scrollTo(x, y),
        args: [step.x, step.y],
      });
      continue;
    }
    const before = await snapshot(tabId);
    const deadline = Date.now() + step.timeoutMs;
    let found = false;
    while (Date.now() < deadline && !found) {
      const result = await chrome.scripting.executeScript({
        target: { tabId },
        func: (selector) => {
          const item = document.querySelector(selector) as HTMLElement | null;
          item?.click();
          return Boolean(item);
        },
        args: [step.selector],
      });
      found = Boolean(result[0]?.result);
      if (!found) await sleep(100);
    }
    if (!found && !step.optional)
      failures.push(tr(lang, { en: `Required click not found: ${step.selector}`, pl: `Nie znaleziono wymaganego elementu do kliknięcia: ${step.selector}`, de: `Erforderliches Klickziel nicht gefunden: ${step.selector}`, fr: `Élément à cliquer introuvable : ${step.selector}`, es: `No se encontró el elemento obligatorio para hacer clic: ${step.selector}`, pt: `Elemento obrigatório para clicar não encontrado: ${step.selector}`, ja: `必須のクリック対象が見つかりません: ${step.selector}`, it: `Elemento da cliccare obbligatorio non trovato: ${step.selector}`, tr: `Tıklanması gereken öğe bulunamadı: ${step.selector}` }));
    if (found) {
      await sleep(500);
      const after = await snapshot(tabId);
      measurements.push({
        action: `click ${step.selector}`,
        durationMs: Math.round(after.at - before.at),
        routeChanged: after.url !== before.url,
        resources: Math.max(0, after.resources - before.resources),
        transferBytes: Math.max(0, after.bytes - before.bytes),
      });
    }
  }
  return measurements;
}

export async function runSmokeCase(
  suite: SmokeSuite,
  item: SmokeCase,
  onTab?: (tabId: number) => void,
  lang: Language = "en",
): Promise<SmokeCheckResult> {
  const url = smokeUrl(suite, item.path);
  const started = performance.now();
  const failures: string[] = [];
  let monitor: ReturnType<typeof createPageMonitor> | undefined;
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  if (tab.id === undefined) throw new Error("Could not create test tab.");
  onTab?.(tab.id);
  const target = { tabId: tab.id };
  const listener = (
    source: chrome.debugger.Debuggee,
    method: string,
    params: any,
  ) => {
    if (source.tabId === tab.id) monitor?.handle(method, params);
  };
  chrome.debugger.onEvent.addListener(listener);
  try {
    await chrome.debugger.attach(target, "1.3");
    await send(target, "Network.enable");
    await send(target, "Page.enable");
    const frames = (await send(target, "Page.getFrameTree")) as {
      frameTree: { frame: { id: string } };
    };
    monitor = createPageMonitor(frames.frameTree.frame.id);
    await send(target, "Runtime.enable");
    await send(target, "Log.enable");
    // Chrome caches permanent redirects; a deploy check must see the server's current answer.
    await send(target, "Network.setCacheDisabled", { cacheDisabled: true });
    await send(target, "Tracing.start", {
      categories: "devtools.timeline,loading",
      transferMode: "ReturnAsStream",
    });
    const blocked = blockedUrlPatterns(suite.blockedPatterns);
    if (blocked.length)
      await send(target, "Network.setBlockedURLs", { urls: blocked });
    const loaded = event(target, "Page.loadEventFired", suite.requestTimeoutMs);
    await chrome.tabs.update(tab.id, { url });
    await loaded;
    const interactions = await actions(tab.id, item.actions, failures, lang);
    // Late errors (deferred scripts, lazy requests) need a moment after load.
    await sleep(1_000);
    const found = monitor.snapshot();
    const data = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (
        selector?: string,
        seoChecks: string[] = [],
        rules = {
          titleMinLength: 10,
          titleMaxLength: 60,
          descriptionMinLength: 70,
          descriptionMaxLength: 160,
        },
        textChecks: {
          id: string;
          name: string;
          source: "css" | "xpath" | "regex";
          query: string;
          attribute?: string;
          minLength?: number;
          maxLength?: number;
        }[] = [],
      ) => {
        const text = document.body?.innerText ?? "";
        const seo: Record<string, boolean> = {};
        const title = document.title.trim();
        const description =
          document
            .querySelector('meta[name="description"]')
            ?.getAttribute("content")
            ?.trim() ?? "";
        const canonical =
          document
            .querySelector('link[rel~="canonical"]')
            ?.getAttribute("href")
            ?.trim() ?? "";
        const normalize = (value: string, base = location.href) => {
          try {
            const url = new URL(value, base);
            url.hash = "";
            return url.href;
          } catch {
            return "";
          }
        };
        const alternateLinks = Array.from(
          document.querySelectorAll('link[rel~="alternate"][hreflang]'),
        )
          .map((link) => ({
            hreflang: link.getAttribute("hreflang")?.trim() ?? "",
            href: normalize(link.getAttribute("href") ?? ""),
          }))
          .filter((link) => link.hreflang && link.href);
        const robots = Array.from(
          document.querySelectorAll(
            'meta[name="robots"], meta[name="googlebot"]',
          ),
        )
          .map((meta) => meta.getAttribute("content")?.toLowerCase() ?? "")
          .join(",");
        const fetchText = async (path: string) => {
          try {
            const response = await fetch(new URL(path, location.origin));
            return response.ok ? await response.text() : "";
          } catch {
            return "";
          }
        };
        for (const check of seoChecks) {
          seo[check] =
            check === "title"
              ? Boolean(title)
              : check === "metaDescription"
                ? Boolean(description)
                : check === "canonical"
                  ? Boolean(canonical)
                  : check === "hreflang"
                    ? alternateLinks.length > 0
                    : check === "robots"
                      ? Boolean(robots)
                      : check === "htmlLang"
                        ? Boolean(document.documentElement.lang.trim())
                        : check === "h1"
                          ? document.querySelectorAll("h1").length === 1 &&
                            Boolean(
                              document.querySelector("h1")?.textContent?.trim(),
                            )
                          : check === "indexable"
                            ? !/\b(noindex|nofollow|none)\b/.test(robots)
                            : check === "canonicalSelf"
                              ? Boolean(canonical) &&
                                normalize(canonical) ===
                                  normalize(location.href)
                              : check === "hreflangXDefault"
                                ? alternateLinks.some(
                                    (link) =>
                                      link.hreflang.toLowerCase() ===
                                      "x-default",
                                  )
                                : check === "titleLength"
                                  ? title.length >= rules.titleMinLength &&
                                    title.length <= rules.titleMaxLength
                                  : check === "metaDescriptionLength"
                                    ? description.length >=
                                        rules.descriptionMinLength &&
                                      description.length <=
                                        rules.descriptionMaxLength
                                    : check === "robotsTxt"
                                      ? /user-agent\s*:/i.test(
                                          await fetchText("/robots.txt"),
                                        )
                                      : check === "sitemapXml"
                                        ? /<(urlset|sitemapindex)\b/i.test(
                                            await fetchText("/sitemap.xml"),
                                          )
                                        : false;
        }
        const textCheckResults = textChecks.map((check) => {
          try {
            let value: string | undefined;
            if (check.source === "regex") {
              const match = new RegExp(check.query).exec(
                document.documentElement.outerHTML,
              );
              value = match?.[1] ?? match?.[0];
            } else {
              const node =
                check.source === "css"
                  ? document.querySelector(check.query)
                  : (document.evaluate(
                      check.query,
                      document,
                      null,
                      XPathResult.FIRST_ORDERED_NODE_TYPE,
                      null,
                    ).singleNodeValue as Element | null);
              value = check.attribute
                ? (node?.getAttribute(check.attribute) ?? undefined)
                : (node?.textContent ?? undefined);
            }
            const extracted = value?.trim();
            return {
              id: check.id,
              name: check.name,
              found: Boolean(extracted),
              length: extracted?.length ?? 0,
              minLength: check.minLength,
              maxLength: check.maxLength,
            };
          } catch (error) {
            return {
              id: check.id,
              name: check.name,
              found: false,
              length: 0,
              minLength: check.minLength,
              maxLength: check.maxLength,
              error: String(error),
            };
          }
        });
        return {
          text,
          seo,
          robots,
          textCheckResults,
          alternateLinks,
          sourceLanguage: document.documentElement.lang.trim(),
          selectorFound: selector
            ? Boolean(document.querySelector(selector))
            : true,
          framework:
            document.querySelector("#__next") ||
            (window as any).__NEXT_DATA__ ||
            (window as any).next
              ? "nextjs"
              : document.querySelector("#root,[data-reactroot]") ||
                  Object.keys(window).some((key) => key.startsWith("__REACT"))
                ? "react"
                : "unknown",
        };
      },
      // executeScript rejects undefined arguments.
      args: [
        item.expectedSelector ?? "",
        item.seoChecks ?? [],
        suite.seoRules ?? {
          titleMinLength: 10,
          titleMaxLength: 60,
          descriptionMinLength: 70,
          descriptionMaxLength: 160,
        },
        item.textChecks ?? [],
      ],
    });
    failures.push(
      ...statusFailures(found.main, item.expectedStatus, item.expectedLocation, suite.baseUrl, lang),
      ...errorFailures(found, item, lang),
    );
    if (item.expectedText && !data[0]?.result?.text.includes(item.expectedText))
      failures.push(tr(lang, { en: `Text not found: ${item.expectedText}`, pl: `Nie znaleziono tekstu: ${item.expectedText}`, de: `Text nicht gefunden: ${item.expectedText}`, fr: `Texte introuvable : ${item.expectedText}`, es: `Texto no encontrado: ${item.expectedText}`, pt: `Texto não encontrado: ${item.expectedText}`, ja: `テキストが見つかりません: ${item.expectedText}`, it: `Testo non trovato: ${item.expectedText}`, tr: `Metin bulunamadı: ${item.expectedText}` }));
    if (item.expectedSelector && !data[0]?.result?.selectorFound)
      failures.push(tr(lang, { en: `Selector not found: ${item.expectedSelector}`, pl: `Nie znaleziono selektora: ${item.expectedSelector}`, de: `Selektor nicht gefunden: ${item.expectedSelector}`, fr: `Sélecteur introuvable : ${item.expectedSelector}`, es: `Selector no encontrado: ${item.expectedSelector}`, pt: `Seletor não encontrado: ${item.expectedSelector}`, ja: `セレクターが見つかりません: ${item.expectedSelector}`, it: `Selettore non trovato: ${item.expectedSelector}`, tr: `Seçici bulunamadı: ${item.expectedSelector}` }));
    const page = data[0]?.result;
    if (item.seoChecks?.includes("hreflangReciprocal") && page)
      page.seo.hreflangReciprocal = await hreflangsAreReciprocal(
        page.alternateLinks ?? [],
        url,
        page.sourceLanguage ?? "",
      );
    for (const result of page?.textCheckResults ?? []) {
      const label = result.name || result.id;
      const prefix = tr(lang, { en: `Text check ${label}`, pl: `Test tekstu ${label}`, de: `Textprüfung ${label}`, fr: `Contrôle de texte ${label}`, es: `Comprobación de texto ${label}`, pt: `Verificação de texto ${label}`, ja: `テキストチェック ${label}`, it: `Controllo testo ${label}`, tr: `Metin denetimi ${label}` });
      if (result.error || !result.found)
        failures.push(
          `${prefix}: ${tr(lang, { en: "no value found", pl: "nie znaleziono wartości", de: "kein Wert gefunden", fr: "aucune valeur trouvée", es: "no se encontró ningún valor", pt: "nenhum valor encontrado", ja: "値が見つかりません", it: "nessun valore trovato", tr: "değer bulunamadı" })}${result.error ? ` (${result.error})` : ""}.`,
        );
      else if (
        result.minLength !== undefined &&
        result.length < result.minLength
      )
        failures.push(
          `${prefix}: ${counted(result.length, "character", lang)}, ${tr(lang, { en: "minimum is", pl: "minimum to", de: "Minimum ist", fr: "le minimum est", es: "el mínimo es", pt: "o mínimo é", ja: "最小値は", it: "il minimo è", tr: "en az" })} ${result.minLength}.`,
        );
      else if (
        result.maxLength !== undefined &&
        result.length > result.maxLength
      )
        failures.push(
          `${prefix}: ${counted(result.length, "character", lang)}, ${tr(lang, { en: "maximum is", pl: "maksimum to", de: "Maximum ist", fr: "le maximum est", es: "el máximo es", pt: "o máximo é", ja: "最大値は", it: "il massimo è", tr: "en fazla" })} ${result.maxLength}.`,
        );
    }
    const headerDirectives = item.seoChecks?.includes("indexable") ? xRobotsTagDirectives(found.main.headers) : [];
    if (headerDirectives.length) failures.push(indexingFailure(headerDirectives.join(","), "header", lang));
    for (const check of item.seoChecks ?? []) {
      if (data[0]?.result?.seo?.[check]) continue;
      if (check !== "indexable") failures.push(seoFailure(check, lang));
      else if (!headerDirectives.length) failures.push(indexingFailure(data[0]?.result?.robots ?? "", "meta", lang));
    }
    const artifacts: Artifact[] = [];
    if (failures.length) {
      artifacts.push({
        kind: "har",
        filename: "smoke-network.json",
        mimeType: "application/json",
        content: JSON.stringify(monitor.records, null, 2),
      });
      const output = await trace(target, suite.requestTimeoutMs);
      if (output) artifacts.push(output);
      const shot = (await send(target, "Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
      })) as { data?: string };
      if (shot.data)
        artifacts.push({
          kind: "screenshot",
          filename: "smoke-failure.png",
          mimeType: "image/png",
          content: shot.data,
        });
    } else await trace(target, suite.requestTimeoutMs);
    return {
      id: crypto.randomUUID(),
      caseId: item.id,
      caseName: item.name,
      url,
      status: failures.length ? "failed" : "passed",
      durationMs: performance.now() - started,
      actualStatus: found.main.status,
      redirect: found.main.location
        ? { status: found.main.firstStatus!, location: found.main.location }
        : undefined,
      jsErrors: found.jsErrors,
      consoleErrors: found.consoleErrors,
      failedRequests: found.failedRequests,
      framework: data[0]?.result?.framework as SmokeCheckResult["framework"],
      interactions: interactions.length ? interactions : undefined,
      failures,
      artifacts: artifacts.length ? artifacts : undefined,
    };
  } catch (error) {
    return {
      id: crypto.randomUUID(),
      caseId: item.id,
      caseName: item.name,
      url,
      status: "failed",
      durationMs: performance.now() - started,
      failures: [String(error).includes("Timeout: ") ? `${tr(lang, { en: "Timeout", pl: "Przekroczono limit czasu", de: "Zeitüberschreitung", fr: "Délai dépassé", es: "Tiempo agotado", pt: "Tempo esgotado", ja: "タイムアウト", it: "Tempo scaduto", tr: "Zaman aşımı" })}: ${String(error).split("Timeout: ")[1]}` : String(error)],
    };
  } finally {
    chrome.debugger.onEvent.removeListener(listener);
    await chrome.debugger.detach(target).catch(() => undefined);
    await chrome.tabs.remove(tab.id).catch(() => undefined);
  }
}
