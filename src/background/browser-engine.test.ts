import { afterEach, describe, expect, it, vi } from "vitest";
import { runBrowser, vitalsProbeSource } from "./browser-engine";

describe("vitalsProbeSource", () => {
  it("uses first-input as an INP fallback and observes event entries at 16 ms", () => {
    const observers: {
      callback: (list: { getEntries: () => unknown[] }) => void;
      options?: Record<string, unknown>;
    }[] = [];
    class FakePerformanceObserver {
      static supportedEntryTypes = ["event", "first-input"];
      constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
        observers.push({ callback });
      }
      observe(options: Record<string, unknown>) {
        observers.at(-1)!.options = options;
      }
    }
    const page: Record<string, any> = {};
    new Function("window", "PerformanceObserver", vitalsProbeSource())(
      page,
      FakePerformanceObserver,
    );
    const firstInput = observers.find(
      ({ options }) => options?.type === "first-input",
    )!;
    const events = observers.find(({ options }) => options?.type === "event")!;
    firstInput.callback({
      getEntries: () => [
        { duration: 8, startTime: 5, name: "pointerdown", interactionId: 0 },
      ],
    });
    events.callback({
      getEntries: () => [
        { duration: 120, startTime: 5, name: "click", interactionId: 7 },
      ],
    });
    expect(page.__deploySpeedVitals.inp).toBe(120);
    expect(events.options).toMatchObject({
      buffered: true,
      durationThreshold: 16,
    });
  });
});

describe("CLS session windows", () => {
  it("reports the largest window, not the sum of all shifts", () => {
    const callbacks: Record<string, (list: { getEntries: () => unknown[] }) => void> = {};
    class Observer {
      static supportedEntryTypes = [];
      constructor(private callback: (list: { getEntries: () => unknown[] }) => void) {}
      observe(options: { type: string }) {
        callbacks[options.type] = this.callback;
      }
    }
    const page: Record<string, any> = {};
    new Function("window", "PerformanceObserver", vitalsProbeSource())(page, Observer);
    const shift = (startTime: number, value: number, hadRecentInput = false) => ({ startTime, value, hadRecentInput });
    callbacks["layout-shift"]({
      getEntries: () => [
        shift(100, 0.1), shift(900, 0.1), // one window: 0.2
        shift(3000, 0.05), // gap >= 1 s
        shift(3100, 1, true), // ignored after input
      ],
    });
    expect(page.__deploySpeedVitals.cls).toBeCloseTo(0.2);
    // Shifts every 900 ms: the window is capped at 5 s (6 shifts).
    callbacks["layout-shift"]({
      getEntries: () => Array.from({ length: 10 }, (_, i) => shift(10_000 + i * 900, 0.1)),
    });
    expect(page.__deploySpeedVitals.cls).toBeCloseTo(0.6);
  });
});

describe("runBrowser", () => {
  afterEach(() => vi.unstubAllGlobals());

  function fakeChrome() {
    const listeners = new Set<(source: object, method: string, params: any) => void>();
    const emit = (method: string, params: any) =>
      [...listeners].forEach((listener) => listener({ tabId: 1 }, method, params));
    const commands: string[] = [];
    const navigate = () => {
      const base = { requestId: "L", loaderId: "L", type: "Document", frameId: "main" };
      emit("Network.requestWillBeSent", { ...base, timestamp: 1, request: { url: "https://a.test/", method: "GET" } });
      emit("Network.requestWillBeSent", { ...base, timestamp: 2, request: { url: "https://a.test/new", method: "GET" }, redirectResponse: { status: 301, encodedDataLength: 100 } });
      emit("Network.responseReceived", { requestId: "L", response: { status: 200 } });
      emit("Network.loadingFinished", { requestId: "L", timestamp: 3, encodedDataLength: 900 });
      emit("Network.requestWillBeSent", { requestId: "S", timestamp: 3, request: { url: "https://a.test/stream", method: "GET" } });
      emit("Network.responseReceived", { requestId: "S", response: { status: 200, encodedDataLength: 50 } });
      emit("Network.dataReceived", { requestId: "S", encodedDataLength: 25 });
      emit("Page.loadEventFired", {});
    };
    vi.stubGlobal("chrome", {
      tabs: {
        create: async () => ({ id: 1 }),
        update: async () => navigate(),
        remove: async () => undefined,
      },
      debugger: {
        attach: async () => undefined,
        detach: async () => undefined,
        onEvent: {
          addListener: (listener: any) => listeners.add(listener),
          removeListener: (listener: any) => listeners.delete(listener),
        },
        sendCommand: async (_target: object, method: string) => {
          commands.push(method);
          if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main" } } };
          if (method === "Tracing.end") queueMicrotask(() => emit("Tracing.tracingComplete", { stream: "s" }));
          if (method === "IO.read") return { data: "{}", eof: true };
          return {};
        },
      },
      scripting: {
        executeScript: async ({ func }: { func: () => unknown }) => [
          {
            result: String(func).includes("navigation")
              ? { responseStart: 40, domContentLoadedEventEnd: 200, loadEventEnd: 300, duration: 300.4 }
              : { fcp: 120, vitals: { cls: 0 } },
          },
        ],
      },
    });
    return commands;
  }
  const profile = { actions: [], blockedPatterns: [], disableCache: true, requestTimeoutMs: 1000 } as any;

  it("measures from navigation timing and CDP without tracing", async () => {
    const commands = fakeChrome();
    const run = await runBrowser(profile, "https://a.test", 1);
    expect(run.error).toBeUndefined();
    expect(run.metrics).toMatchObject({ totalMs: 300, ttfbMs: 40, status: 200, transferBytes: 1075 });
    expect(commands).not.toContain("Tracing.start");
    expect(run.artifacts?.map((artifact) => artifact.kind)).toEqual(["har"]);
  });

  it("records a trace only in a diagnostic run", async () => {
    const commands = fakeChrome();
    const run = await runBrowser(profile, "https://a.test", 0, { trace: true });
    expect(commands).toContain("Tracing.start");
    expect(run.artifacts?.map((artifact) => artifact.kind)).toEqual(["har", "trace"]);
  });
});
