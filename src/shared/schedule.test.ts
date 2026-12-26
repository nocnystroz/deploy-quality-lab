import { describe, expect, it } from "vitest";
import { expiredScheduledRuns, planAlarms } from "./schedule";
import { diffSmokeRuns, previousRun } from "./smoke-diff";
import { newSmokeSuite } from "./smoke";
import type { SmokeRun } from "./types";

describe("smoke schedule", () => {
  it("is off by default and only touches alarms that changed", () => {
    const suite = newSmokeSuite();
    expect(planAlarms([suite], [])).toEqual({ create: [], clear: [] });
    const on = { ...suite, schedule: { periodMinutes: 60 } };
    const name = `smoke:${suite.id}`;
    expect(planAlarms([on], []).create).toEqual([[name, 60]]);
    expect(planAlarms([on], [{ name, periodInMinutes: 60 }, { name: "job-watchdog", periodInMinutes: 1 }])).toEqual({ create: [], clear: [] });
    expect(planAlarms([suite], [{ name, periodInMinutes: 60 }]).clear).toEqual([name]);
  });

  const run = (id: string, createdAt: string, cases: Record<string, string[]>, trigger: SmokeRun["trigger"] = "schedule") =>
    ({ id, createdAt, trigger, suiteId: "s", results: Object.entries(cases).map(([caseId, failures]) => ({ caseId, caseName: caseId, failures, status: failures.length ? "failed" : "passed" })) }) as unknown as SmokeRun;

  it("diffs a run against the previous one", () => {
    const old = run("1", "2026-01-01", { a: [], b: ["x"], c: ["took 10 ms"], d: ["y"] });
    const now = run("2", "2026-01-02", { a: ["boom"], b: [], c: ["took 12 ms"], d: ["z"], e: ["new"] });
    expect(previousRun([now, old], now)?.id).toBe("1");
    expect(diffSmokeRuns(old, now)).toMatchObject({ newFailures: ["a", "e"], fixed: ["b"], stillFailing: ["c"], changed: ["d"] });
  });

  it("prunes only old scheduled runs", () => {
    const runs = Array.from({ length: 32 }, (_, i) => run(String(i), `2026-01-${String(i + 1).padStart(2, "0")}`, {}));
    runs.push(run("manual", "2025-01-01", {}, "manual"));
    expect(expiredScheduledRuns(runs, "s").map(item => item.id)).toEqual(["1", "0"]);
  });
});
