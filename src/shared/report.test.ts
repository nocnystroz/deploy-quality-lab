import { describe, expect, it } from "vitest";
import { ticketReport } from "./report";
import { newProfile } from "./defaults";
import type { Series } from "./types";

const profile = { ...newProfile(), urls: ["https://a.test/x|y"], runs: 1 };
const series = (kind: Series["kind"], totalMs: number): Series => ({
  id: kind, kind, label: "@team | <b>", createdAt: "2026-01-01", profileId: profile.id, profileName: "p", profileSnapshot: profile, aggregate: "p50", thresholdFailures: [], metricsVersion: 2,
  runs: [{ id: kind, url: profile.urls[0], index: 1, startedAt: "", durationMs: totalMs, metrics: { totalMs } }],
});

describe("ticket report", () => {
  it("contains verdict, deltas and conditions with page text escaped", () => {
    const report = ticketReport({ series: series("after", 1500), reference: series("before", 1000), lang: "en" });
    expect(report).toContain("**Verdict: WARNING**");
    expect(report).toContain("| Total | 1000 ms | 1500 ms | +500 ms (+50.0%) |");
    expect(report).toContain("- Viewport: 1366×768 @1");
    expect(report).toContain("x\\|y");
    expect(report).not.toContain("@team");
    expect(report).not.toContain("<b>");
  });
});
