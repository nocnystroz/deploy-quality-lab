import { describe, expect, it } from "vitest";
import { contextDifferences } from "./context-diff";
import { sameComparisonContext } from "./statistics";
import { newProfile } from "./defaults";
import type { Series } from "./types";

const series = (change = {}): Series => ({
  id: "s", kind: "before", createdAt: "", label: "s", profileId: "p", profileName: "p", aggregate: "p50", thresholdFailures: [], runs: [],
  profileSnapshot: { ...newProfile(), urls: ["https://a.test/"], runs: 3, ...change },
});

describe("contextDifferences", () => {
  it("is empty exactly when the series are comparable", () => {
    expect(contextDifferences(series(), series(), "pl")).toEqual([]);
    expect(sameComparisonContext(series(), series())).toBe(true);
  });

  it("names every differing condition", () => {
    const other = series({ runs: 5, cpuSlowdown: 4 });
    expect(sameComparisonContext(series(), other)).toBe(false);
    expect(contextDifferences(series(), other, "pl")).toEqual(["runy: 3 vs 5", "CPU: ×1 vs ×4"]);
  });
});
