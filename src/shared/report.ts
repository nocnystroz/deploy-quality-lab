import type { Language } from "../sidepanel/i18n";
import type { Metrics, Series, SmokeRun } from "./types";
import { comparisonTone, metricSamples, noiseTolerance } from "./metric-quality";
import { pageResults, sameComparisonContext, seriesMetricsVersion } from "./statistics";
import { combinedVerdict, verdictLabel } from "./verdict";
import { diffLines, diffSmokeRuns } from "./smoke-diff";

const metrics: [keyof Metrics, string][] = [["totalMs", "Total"], ["ttfbMs", "TTFB"], ["fcpMs", "FCP"], ["lcpMs", "LCP"], ["cls", "CLS"], ["inpMs", "INP"], ["transferBytes", "Transfer"]];

/** User and page text must not break tables, add links or mention people in a ticket. */
export const md = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").replace(/[\\`*_\[\]<>|]/g, "\\$&").replace(/@(?=[a-z])/gi, "@\u200b");

function format(key: keyof Metrics, value?: number): string {
  if (typeof value !== "number") return "—";
  if (key === "cls") return value.toFixed(3);
  if (key === "transferBytes") return `${Math.round(value / 1024)} KB`;
  return `${Math.round(value)} ms`;
}

function delta(key: keyof Metrics, now?: number, then?: number): string {
  if (typeof now !== "number" || typeof then !== "number") return "—";
  const sign = now > then ? "+" : now < then ? "−" : "";
  const relative = then === 0 ? "" : ` (${sign}${Math.abs(((now - then) / then) * 100).toFixed(1)}%)`;
  return `${sign}${format(key, Math.abs(now - then))}${relative}`;
}

export interface ReportInput {
  series: Series;
  reference?: Series;
  smokeRun?: SmokeRun;
  previousSmokeRun?: SmokeRun;
  lang: Language;
}

/** Markdown summary for a ticket: verdict, deltas and measurement conditions. */
export function ticketReport({ series, reference, smokeRun, previousSmokeRun, lang }: ReportInput): string {
  const pl = lang === "pl";
  const baseline = reference && sameComparisonContext(reference, series) ? reference : undefined;
  const verdict = combinedVerdict(series, reference, smokeRun, lang);
  const lines = [
    `## ${md(series.profileName)} — ${md(series.label)}`,
    "",
    `**${pl ? "Werdykt" : "Verdict"}: ${verdictLabel[lang][verdict.status]}**`,
    ...verdict.reasons.map(reason => `- ${md(reason)}`),
  ];
  for (const page of pageResults(series)) {
    const before = baseline ? pageResults(baseline).find(candidate => candidate.url === page.url) : undefined;
    lines.push("", `### ${md(page.url)}`, "",
      `${pl ? "Udane próby (przed / po)" : "Successful attempts (before / after)"}: ${before ? `${before.successful}/${before.expected}` : "—"} · ${page.successful}/${page.expected}`, "",
      pl ? "| Wskaźnik | Przed | Po | Różnica |" : "| Metric | Before | After | Difference |", "|---|---:|---:|---:|");
    for (const [key, label] of metrics) {
      const now = page.summary?.[key];
      const then = before?.summary?.[key];
      if (now === undefined && then === undefined) continue;
      const noise = before && comparisonTone(now, then, noiseTolerance(key, metricSamples(before.runs, key), metricSamples(page.runs, key), then)) === "unchanged" && now !== then;
      lines.push(`| ${label} | ${format(key, then)} | ${format(key, now)} | ${delta(key, now, then)}${noise ? (pl ? " (szum)" : " (noise)") : ""} |`);
    }
  }
  if (smokeRun) {
    const passed = smokeRun.results.filter(result => result.status === "passed").length;
    lines.push("", `### Smoke: ${md(smokeRun.suiteName)} — ${passed}/${smokeRun.suiteSnapshot.cases.length}`, "");
    for (const result of smokeRun.results)
      for (const failure of result.failures) lines.push(`- ${md(result.caseName)}: ${md(failure)}`);
    if (previousSmokeRun) lines.push("", ...diffLines(diffSmokeRuns(previousSmokeRun, smokeRun), lang).map(line => `- ${md(line)}`));
  }
  const p = series.profileSnapshot;
  const network = p.network;
  const off = pl ? "brak" : "none";
  const conditions: [string, string][] = [
    [pl ? "Po" : "After", series.createdAt],
    [pl ? "Przed" : "Before", baseline ? `${baseline.label} · ${baseline.createdAt}` : off],
    [pl ? "Silnik" : "Engine", p.engine === "browser" ? "Chrome / CWV" : "HTTP fetch"],
    [pl ? "Runy / agregacja / warm-up / interwał" : "Runs / aggregate / warm-ups / interval", `${p.runs} / ${series.aggregate.toUpperCase()} / ${p.warmupRuns ?? 0} / ${p.runIntervalMs ?? 1500} ms`],
    ["Cache", p.disableCache ? (pl ? "wyłączony" : "disabled") : (pl ? "włączony" : "enabled")],
  ];
  // The HTTP fetch engine ignores browser emulation, so listing it would mislead.
  if (p.engine === "browser")
    conditions.push(
      ["Viewport", p.viewport ? `${p.viewport.width}×${p.viewport.height} @${p.viewport.deviceScaleFactor}${p.viewport.mobile ? " mobile" : ""}` : "—"],
      ["CPU", `×${p.cpuSlowdown ?? 1}`],
      [pl ? "Sieć (down / up / latency)" : "Network (down / up / latency)", `${network?.downloadKbps || "∞"} / ${network?.uploadKbps || "∞"} kbps / ${network?.latencyMs ?? 0} ms`],
      ["User-Agent", p.userAgent || (pl ? "domyślny" : "default")],
      [pl ? "Blokady" : "Blocked", p.blockedPatterns.join(", ") || off],
      [pl ? "Interakcje" : "Interactions", p.actions.map(action => (action.type === "click" ? `click ${action.selector}` : action.type === "wait" ? `wait ${action.durationMs} ms` : `scroll ${action.x},${action.y}`)).join("; ") || off],
    );
  conditions.push([pl ? "Wersja metryk" : "Metrics version", String(seriesMetricsVersion(series))]);
  lines.push("", `### ${pl ? "Warunki" : "Conditions"}`, "", ...conditions.map(([name, value]) => `- ${name}: ${md(value)}`));
  return `${lines.join("\n")}\n`;
}
