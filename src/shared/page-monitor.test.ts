import { describe, expect, it } from "vitest";
import { createPageMonitor, errorFailures, statusFailures, xRobotsTagBlocks } from "./page-monitor";

const sent = (id: string, url: string, extra: object = {}) => ({ requestId: id, loaderId: id, frameId: "main", type: "Document", timestamp: 1, request: { url, method: "GET" }, ...extra });

describe("page monitor", () => {
  it("keeps the redirect hop separate from the final response", () => {
    const monitor = createPageMonitor("main");
    monitor.handle("Network.requestWillBeSent", sent("1", "https://a.test/old"));
    monitor.handle("Network.requestWillBeSent", sent("1", "https://a.test/new", { redirectResponse: { status: 301 } }));
    monitor.handle("Network.responseReceived", { requestId: "1", response: { status: 200, headers: { "X-Robots-Tag": "noindex" } } });
    const { main } = monitor.snapshot();
    expect(main).toMatchObject({ firstStatus: 301, location: "https://a.test/new", status: 200 });
    expect(monitor.records.map(record => record.status)).toEqual([301, 200]);
    expect(statusFailures(main, 301, "/new", "https://a.test")).toEqual([]);
    expect(statusFailures(main, 302, undefined, "https://a.test")).toHaveLength(1);
    expect(statusFailures(main, 301, "/other", "https://a.test")).toHaveLength(1);
    expect(statusFailures(main, 200, undefined, "https://a.test")).toEqual([]);
    expect(xRobotsTagBlocks(main.headers)).toBe(true);
  });

  it("collects script, console and subresource errors but not intentional blocks", () => {
    const monitor = createPageMonitor("main");
    monitor.handle("Network.requestWillBeSent", sent("1", "https://a.test/"));
    monitor.handle("Network.responseReceived", { requestId: "1", response: { status: 404 } });
    for (const [id, url] of [["2", "https://a.test/a.js"], ["3", "https://a.test/blocked"], ["4", "https://a.test/dns"]])
      monitor.handle("Network.requestWillBeSent", sent(id, url, { type: "Script", loaderId: "1" }));
    monitor.handle("Network.responseReceived", { requestId: "2", response: { status: 500, url: "https://a.test/a.js" } });
    monitor.handle("Network.loadingFailed", { requestId: "3", errorText: "net::ERR_BLOCKED_BY_CLIENT", blockedReason: "inspector" });
    monitor.handle("Network.loadingFailed", { requestId: "4", errorText: "net::ERR_NAME_NOT_RESOLVED" });
    monitor.handle("Runtime.exceptionThrown", { exceptionDetails: { text: "Uncaught", exception: { description: "TypeError: x\n at y" } } });
    monitor.handle("Runtime.consoleAPICalled", { type: "error", args: [{ value: "boom" }] });
    monitor.handle("Runtime.consoleAPICalled", { type: "log", args: [{ value: "fine" }] });
    monitor.handle("Log.entryAdded", { entry: { level: "error", source: "network", text: "404" } });
    const found = monitor.snapshot();
    expect(found.jsErrors).toEqual(["TypeError: x"]);
    expect(found.consoleErrors).toEqual(["boom"]);
    expect(found.failedRequests).toEqual(["500 https://a.test/a.js", "net::ERR_NAME_NOT_RESOLVED https://a.test/dns"]);
    expect(errorFailures(found, {})).toHaveLength(4);
    expect(errorFailures(found, { ignoreFailedRequests: true, ignoreConsoleErrors: true })).toEqual(["JS error: TypeError: x"]);
  });

  it("reads X-Robots-Tag scopes", () => {
    const blocks = (value: string) => xRobotsTagBlocks({ "x-robots-tag": value });
    expect(blocks("googlebot: noindex")).toBe(true);
    expect(blocks("otherbot: noindex")).toBe(false);
    expect(blocks("otherbot: noindex\nnone")).toBe(true);
    expect(blocks("max-snippet: 10, max-image-preview: large")).toBe(false);
    expect(blocks("unavailable_after: 25 Jun 2030, nofollow")).toBe(true);
  });
});
