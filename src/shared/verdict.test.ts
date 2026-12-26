import { describe, expect, it } from "vitest";
import { changeVerdict, combinedVerdict } from "./verdict";
import { buildOutcome, buildSteps, findReference, type Job, type StepResult } from "./job";
import { newProfile } from "./defaults";
import { newSmokeSuite } from "./smoke";
import type { Series, SmokeCheckResult, TestRun } from "./types";

const profile = { ...newProfile(), engine: "fetch" as const, urls: ["https://a.test/"], runs: 5 };
const series = (id: string, kind: Series["kind"], totalMs: number, createdAt: string): Series => ({
  id, kind, createdAt, label: id, profileId: profile.id, profileName: "p", profileSnapshot: profile, aggregate: "p50", thresholdFailures: [], metricsVersion: 1,
  runs: [1, 2, 3, 4, 5].map(index => ({ id: `${id}${index}`, url: profile.urls[0], index, startedAt: "", durationMs: totalMs, metrics: { totalMs } })),
});

describe("before → deploy → after", () => {
  const history = [series("old", "before", 100, "2026-01-01"), series("new", "before", 100, "2026-02-01")];

  it("takes the newest compatible before series unless one is chosen", () => {
    expect(findReference(history, profile)?.id).toBe("new");
    expect(findReference(history, profile, "old")?.id).toBe("old");
    expect(findReference(history, { ...profile, cpuSlowdown: 4 })).toBeUndefined();
  });

  it("links the smoke run and merges both into one verdict", () => {
    const suite = newSmokeSuite();
    const job: Job = { id: "j", sessionId: "s", createdAt: "", seriesId: "after", smokeRunId: "run", request: { type: "series", profile, kind: "after", label: "a", suite, lang: "en" } };
    const results: StepResult[] = buildSteps(job.request).map(step =>
      step.kind === "smoke"
        ? ({ id: "c", caseId: suite.cases[0].id, caseName: "Home", url: suite.baseUrl, status: "failed", durationMs: 1, failures: ["x"] } satisfies SmokeCheckResult)
        : ({ id: `r${step.index}`, url: step.url, index: step.index, startedAt: "", durationMs: 100, metrics: { totalMs: 100 } } satisfies TestRun));
    const outcome = buildOutcome(job, results, { stopped: false, interrupted: false }, history);
    expect(outcome.series).toMatchObject({ referenceSeriesId: "new", smokeRunId: "run" });
    expect(outcome.smokeRun?.trigger).toBe("flow");
    expect(combinedVerdict(outcome.series!, history[1], outcome.smokeRun, "en").status).toBe("fail");
    expect(combinedVerdict(outcome.series!, history[1], undefined, "en").status).toBe("incomplete");
  });

  it("warns on a regression beyond noise even without thresholds", () => {
    expect(combinedVerdict(series("a", "after", 300, ""), history[1], undefined, "en").status).toBe("warn");
    expect(combinedVerdict(series("a", "after", 101, ""), history[1], undefined, "en").status).toBe("pass");
    expect(combinedVerdict(series("a", "after", 101, ""), undefined, undefined, "en").status).toBe("incomplete");
  });
});

describe("change headline", () => {
  const base = series("base", "before", 100, "2026-01-01");

  it("separates regression, noise and improvement", () => {
    expect(changeVerdict(series("a", "after", 300, ""), base)).toMatchObject({ change: "regression", tone: "fail" });
    expect(changeVerdict(series("a", "after", 101, ""), base)).toMatchObject({ change: "unchanged", tone: "neutral" });
    expect(changeVerdict(series("a", "after", 50, ""), base)).toMatchObject({ change: "improvement", tone: "pass" });
  });

  it("never shows success without a reference or for a partial series", () => {
    expect(changeVerdict(series("a", "after", 50, ""), undefined)).toMatchObject({ change: "no-reference", tone: "warn" });
    const partial = series("a", "after", 50, "");
    partial.runs = partial.runs.slice(0, 3);
    expect(changeVerdict(partial, base)).toMatchObject({ change: "partial", tone: "warn" });
    expect(changeVerdict(series("a", "after", 50, ""), { ...base, runs: base.runs.slice(0, 3) })).toMatchObject({ change: "partial" });
  });

  it("does not fail +12% over a 10% limit when runs scatter widely", () => {
    const spread = (id: string, kind: Series["kind"], values: number[]) => {
      const item = series(id, kind, 0, "2026-01-01");
      item.profileSnapshot = { ...profile, thresholds: { regressionPercent: 10 } };
      item.runs = item.runs.map((run, i) => ({ ...run, metrics: { totalMs: values[i] } }));
      return item;
    };
    const before = spread("b", "before", [600, 800, 1000, 1200, 1400]);
    const after = spread("a", "after", [720, 920, 1120, 1320, 1520]);
    expect(changeVerdict(after, before)).toMatchObject({ change: "unchanged", exceeded: 0 });
    expect(combinedVerdict(after, before, undefined, "pl").status).toBe("pass");
  });

  it("counts exceeded thresholds and turns them red", () => {
    const after = series("a", "after", 101, "");
    after.profileSnapshot = { ...profile, thresholds: { totalMs: 90 } };
    expect(changeVerdict(after, base)).toMatchObject({ change: "unchanged", tone: "fail", exceeded: 1 });
  });
});
