import type { Language } from "../sidepanel/i18n";
import type { Metrics, Series, SmokeRun } from "./types";
import { comparisonTone, metricSamples, noiseTolerance } from "./metric-quality";
import { isPartialSeries, pageResults, sameComparisonContext, thresholdFailures } from "./statistics";

export type VerdictStatus = "pass" | "warn" | "fail" | "incomplete";
export interface Verdict {
  status: VerdictStatus;
  reasons: string[];
}

export const verdictLabel: Record<Language, Record<VerdictStatus, string>> = {
  pl: { pass: "OK", warn: "UWAGA", fail: "BŁĄD", incomplete: "NIEPEŁNY" },
  en: { pass: "PASS", warn: "WARNING", fail: "FAIL", incomplete: "INCOMPLETE" },
};

const watched: [keyof Metrics, string][] = [["totalMs", "Total"], ["ttfbMs", "TTFB"], ["lcpMs", "LCP"]];

type Page = ReturnType<typeof pageResults>[number];

/** Change of one metric beyond the noise band of both series. */
function metricTone(key: keyof Metrics, before: Page, after: Page) {
  const then = before.summary?.[key];
  return comparisonTone(after.summary?.[key], then, noiseTolerance(key, metricSamples(before.runs, key), metricSamples(after.runs, key), then));
}

export type Change = "regression" | "unchanged" | "improvement" | "partial" | "no-reference" | "incomparable";
export interface ChangeVerdict {
  change: Change;
  /** Visual weight; only a complete, referenced comparison can be "pass". */
  tone: "pass" | "neutral" | "warn" | "fail";
  exceeded: number;
  smokeFailed: boolean;
}

export const changeLabel: Record<Language, Record<Change, string>> = {
  pl: { regression: "Regresja", unchanged: "Bez zmian", improvement: "Poprawa", partial: "Seria częściowa", "no-reference": "Brak referencji", incomparable: "Nieporównywalne" },
  en: { regression: "Regression", unchanged: "No change", improvement: "Improvement", partial: "Partial series", "no-reference": "No reference", incomparable: "Not comparable" },
};

/** Headline above a result table; built on the same noise and threshold rules as combinedVerdict. */
export function changeVerdict(series: Series, reference: Series | undefined, smokeRun?: SmokeRun): ChangeVerdict {
  const baseline = reference && sameComparisonContext(reference, series) ? reference : undefined;
  let exceeded = 0;
  let worse = false;
  let better = false;
  let unmatched = false;
  for (const page of pageResults(series)) {
    const before = baseline ? pageResults(baseline).find(candidate => candidate.url === page.url) : undefined;
    if (baseline && !before?.summary) unmatched = true;
    if (!page.summary) continue;
    const { thresholds } = series.profileSnapshot;
    exceeded += thresholdFailures(page.summary, thresholds, before, "pl", page.runs).length;
    if (!before) continue;
    for (const [key] of watched) {
      const tone = metricTone(key, before, page);
      if (tone === "worse") worse = true;
      if (tone === "better") better = true;
    }
  }
  const smokeFailed = Boolean(smokeRun?.results.some(result => result.status === "failed"));
  const smokeIncomplete = smokeRun ? smokeRun.status === "stopped" : Boolean(series.smokeExpected);
  const partial = isPartialSeries(series) || Boolean(baseline && (unmatched || isPartialSeries(baseline))) || smokeIncomplete;
  const change: Change = worse ? "regression"
    : partial ? "partial"
    : !reference ? "no-reference"
    : !baseline ? "incomparable"
    : better ? "improvement" : "unchanged";
  const tone = worse || exceeded || smokeFailed ? "fail"
    : change === "partial" || change === "incomparable" || (change === "no-reference" && series.kind === "after") ? "warn"
    : change === "improvement" ? "pass" : "neutral";
  return { change, tone, exceeded, smokeFailed };
}

/** One result for the whole check: thresholds, regressions beyond noise and the linked smoke run. */
export function combinedVerdict(series: Series, reference: Series | undefined, smokeRun: SmokeRun | undefined, lang: Language): Verdict {
  const pl = lang === "pl";
  const baseline = reference && sameComparisonContext(reference, series) ? reference : undefined;
  const fail: string[] = [];
  const incomplete: string[] = [];
  const warn: string[] = [];
  for (const page of pageResults(series)) {
    const before = baseline ? pageResults(baseline).find(candidate => candidate.url === page.url) : undefined;
    if (page.summary)
      fail.push(...thresholdFailures(page.summary, series.profileSnapshot.thresholds, before, lang, page.runs).map(text => `${page.url}: ${text}`));
    for (const [key, label] of watched) {
      const now = page.summary?.[key];
      const then = before?.summary?.[key];
      if (before && metricTone(key, before, page) === "worse")
        warn.push(`${page.url}: ${label} +${Math.round(now! - then!)} ms`);
    }
  }
  if (isPartialSeries(series)) incomplete.push(pl ? "Seria częściowa lub nieudana." : "Partial or failed series.");
  if (baseline && isPartialSeries(baseline)) incomplete.push(pl ? "Seria „przed” jest częściowa." : "The “before” series is partial.");
  if (series.kind === "after" && !baseline) incomplete.push(pl ? "Brak zgodnej serii „przed”." : "No compatible “before” series.");
  if (smokeRun) {
    const failed = smokeRun.results.filter(result => result.status === "failed");
    if (failed.length) fail.push(`Smoke ${pl ? "„" : "“"}${smokeRun.suiteName}”: ${failed.map(result => result.caseName).join(", ")}`);
    if (smokeRun.status === "stopped") incomplete.push(pl ? "Smoke zatrzymany przed końcem." : "Smoke run stopped early.");
  } else if (series.smokeExpected) incomplete.push(pl ? "Brak wyniku smoke." : "Smoke result is missing.");
  const status = fail.length ? "fail" : incomplete.length ? "incomplete" : warn.length ? "warn" : "pass";
  return { status, reasons: [...fail, ...incomplete, ...warn] };
}
