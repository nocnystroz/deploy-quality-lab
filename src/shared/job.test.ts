import { describe, expect, it } from "vitest";
import { buildSteps } from "./job";
import { newProfile } from "./defaults";

describe("series step order", () => {
  it("interleaves URLs in rounds for warm-ups, measurements and traces", () => {
    const profile = { ...newProfile(), urls: ["A", "B", "A"], runs: 2, warmupRuns: 1 };
    const steps = buildSteps({ type: "series", profile, kind: "before", label: "", lang: "en" });
    expect(steps.map(step => (step.kind === "smoke" ? "" : `${step.kind[0]}${step.url}${step.index}`))).toEqual(
      ["wA-1", "wB-1", "mA1", "mB1", "mA2", "mB2", "dA0", "dB0"]);
  });
});
