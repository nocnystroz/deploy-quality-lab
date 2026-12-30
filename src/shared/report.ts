import type { Language } from "./i18n";
import type { Metrics, Series, SmokeRun } from "./types";
import { comparisonTone, metricSamples, noiseTolerance } from "./metric-quality";
import { pageResults, sameComparisonContext, seriesMetricsVersion } from "./statistics";
import { combinedVerdict, verdictLabel } from "./verdict";
import { diffLines, diffSmokeRuns } from "./smoke-diff";
import { tr } from "./i18n";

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
  const baseline = reference && sameComparisonContext(reference, series) ? reference : undefined;
  const verdict = combinedVerdict(series, reference, smokeRun, lang);
  const lines = [
    `## ${md(series.profileName)} — ${md(series.label)}`,
    "",
    `**${tr(lang, { en: "Verdict", pl: "Werdykt", de: "Ergebnis", fr: "Verdict", es: "Veredicto" })}: ${verdictLabel[lang][verdict.status]}**`,
    ...verdict.reasons.map(reason => `- ${md(reason)}`),
  ];
  for (const page of pageResults(series)) {
    const before = baseline ? pageResults(baseline).find(candidate => candidate.url === page.url) : undefined;
    lines.push("", `### ${md(page.url)}`, "",
      `${tr(lang, { en: "Successful attempts (before / after)", pl: "Udane próby (przed / po)", de: "Erfolgreiche Versuche (vorher / nachher)", fr: "Essais réussis (avant / après)", es: "Intentos correctos (antes / después)" })}: ${before ? `${before.successful}/${before.expected}` : "—"} · ${page.successful}/${page.expected}`, "",
      tr(lang, { en: "| Metric | Before | After | Difference |", pl: "| Wskaźnik | Przed | Po | Różnica |", de: "| Metrik | Vorher | Nachher | Differenz |", fr: "| Métrique | Avant | Après | Différence |", es: "| Métrica | Antes | Después | Diferencia |" }), "|---|---:|---:|---:|");
    for (const [key, label] of metrics) {
      const now = page.summary?.[key];
      const then = before?.summary?.[key];
      if (now === undefined && then === undefined) continue;
      const noise = before && comparisonTone(now, then, noiseTolerance(key, metricSamples(before.runs, key), metricSamples(page.runs, key), then)) === "unchanged" && now !== then;
      lines.push(`| ${label} | ${format(key, then)} | ${format(key, now)} | ${delta(key, now, then)}${noise ? (tr(lang, { en: " (noise)", pl: " (szum)", de: " (Rauschen)", fr: " (bruit)", es: " (ruido)" })) : ""} |`);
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
  const off = tr(lang, { en: "none", pl: "brak", de: "keine", fr: "aucun", es: "ninguno" });
  const conditions: [string, string][] = [
    [tr(lang, { en: "After", pl: "Po", de: "Nachher", fr: "Après", es: "Después" }), series.createdAt],
    [tr(lang, { en: "Before", pl: "Przed", de: "Vorher", fr: "Avant", es: "Antes" }), baseline ? `${baseline.label} · ${baseline.createdAt}` : off],
    [tr(lang, { en: "Engine", pl: "Silnik", de: "Engine", fr: "Moteur", es: "Motor" }), p.engine === "browser" ? "Chrome / CWV" : "HTTP fetch"],
    [tr(lang, { en: "Runs / aggregate / warm-ups / interval", pl: "Runy / agregacja / warm-up / interwał", de: "Läufe / Aggregation / Warm-ups / Intervall", fr: "Exécutions / agrégation / préchauffages / intervalle", es: "Ejecuciones / agregación / calentamientos / intervalo" }), `${p.runs} / ${series.aggregate.toUpperCase()} / ${p.warmupRuns ?? 0} / ${p.runIntervalMs ?? 1500} ms`],
    ["Cache", p.disableCache ? (tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivada" })) : (tr(lang, { en: "enabled", pl: "włączony", de: "aktiviert", fr: "activé", es: "activada" }))],
  ];
  // The HTTP fetch engine ignores browser emulation, so listing it would mislead.
  if (p.engine === "browser")
    conditions.push(
      ["Viewport", p.viewport ? `${p.viewport.width}×${p.viewport.height} @${p.viewport.deviceScaleFactor}${p.viewport.mobile ? " mobile" : ""}` : "—"],
      ["CPU", `×${p.cpuSlowdown ?? 1}`],
      [tr(lang, { en: "Network (down / up / latency)", pl: "Sieć (down / up / latency)", de: "Netzwerk (Down / Up / Latenz)", fr: "Réseau (descendant / montant / latence)", es: "Red (bajada / subida / latencia)" }), `${network?.downloadKbps || "∞"} / ${network?.uploadKbps || "∞"} kbps / ${network?.latencyMs ?? 0} ms`],
      ["User-Agent", p.userAgent || (tr(lang, { en: "default", pl: "domyślny", de: "Standard", fr: "par défaut", es: "predeterminado" }))],
      [tr(lang, { en: "Blocked", pl: "Blokady", de: "Blockiert", fr: "Bloqués", es: "Bloqueados" }), p.blockedPatterns.join(", ") || off],
      [tr(lang, { en: "Interactions", pl: "Interakcje", de: "Interaktionen", fr: "Interactions", es: "Interacciones" }), p.actions.map(action => (action.type === "click" ? `click ${action.selector}` : action.type === "wait" ? `wait ${action.durationMs} ms` : `scroll ${action.x},${action.y}`)).join("; ") || off],
    );
  conditions.push([tr(lang, { en: "Metrics version", pl: "Wersja metryk", de: "Metrikversion", fr: "Version des métriques", es: "Versión de métricas" }), String(seriesMetricsVersion(series))]);
  lines.push("", `### ${tr(lang, { en: "Conditions", pl: "Warunki", de: "Bedingungen", fr: "Conditions", es: "Condiciones" })}`, "", ...conditions.map(([name, value]) => `- ${name}: ${md(value)}`));
  return `${lines.join("\n")}\n`;
}
