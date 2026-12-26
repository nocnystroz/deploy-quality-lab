import type { Metrics, TestRun } from "./types";
import { percentile } from "./statistics";

export type QualityRating = "good" | "needs-improvement" | "poor";
export type ComparisonTone = "better" | "worse" | "unchanged";

type RatedMetric = "ttfbMs" | "fcpMs" | "lcpMs" | "cls" | "inpMs";

/** Google-recommended thresholds. TTFB and FCP are supporting metrics, not CWV. */
export const qualityThresholds: Record<RatedMetric, readonly [number, number]> =
  {
    ttfbMs: [800, 1800],
    fcpMs: [1800, 3000],
    lcpMs: [2500, 4000],
    cls: [0.1, 0.25],
    inpMs: [200, 500],
  };

export function qualityRating(
  metric: keyof Metrics,
  value?: number,
): QualityRating | undefined {
  if (typeof value !== "number" || !(metric in qualityThresholds))
    return undefined;
  const [good, poor] = qualityThresholds[metric as RatedMetric];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

/** Smallest absolute change worth colouring, per metric. */
const noiseFloor: Record<string, number> = { cls: 0.01, transferBytes: 1024 };
const DEFAULT_NOISE_FLOOR_MS = 10;

function interquartileRange(values: number[]): number {
  return (percentile(values, 0.75) ?? 0) - (percentile(values, 0.25) ?? 0);
}

/**
 * Heuristic noise band (not a significance test): half of the wider interquartile
 * range of both series, never below the metric floor. With fewer than 5 samples
 * the spread is unreliable, so at least 5% of the baseline is required.
 */
export function noiseTolerance(
  metric: string,
  before: number[],
  after: number[],
  baseline = 0,
): number {
  const spread = Math.max(interquartileRange(before), interquartileRange(after)) / 2;
  const fewSamples = Math.min(before.length, after.length) < 5;
  return Math.max(
    noiseFloor[metric] ?? DEFAULT_NOISE_FLOOR_MS,
    spread,
    fewSamples ? Math.abs(baseline) * 0.05 : 0,
  );
}

/** Values of one metric from the successful runs. */
export function metricSamples(runs: TestRun[], key: keyof Metrics): number[] {
  return runs.flatMap(run => (!run.error && typeof run.metrics?.[key] === "number" ? [run.metrics[key]!] : []));
}

/** Every compared metric in this UI is lower-is-better. */
export function comparisonTone(
  current?: number,
  baseline?: number,
  tolerance = 0,
): ComparisonTone | undefined {
  if (typeof current !== "number" || typeof baseline !== "number")
    return undefined;
  if (Math.abs(current - baseline) <= tolerance) return "unchanged";
  return current < baseline ? "better" : "worse";
}
