import type { Language } from "./i18n";
import type { Aggregate, Engine, Metrics, Series, TestRun, Thresholds } from './types';
import { comparisonTone, metricSamples, noiseTolerance } from './metric-quality';
import { tr } from "./i18n";

export function percentile(values: number[], p: number): number | undefined {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index), upper = Math.ceil(index);
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

export function aggregateValue(values: number[], aggregate: Aggregate): number | undefined {
  return percentile(values, aggregate === 'p50' || aggregate === 'median' ? .5 : aggregate === 'p75' ? .75 : .9);
}

/**
 * v2 (Chrome only): total from navigation timing, transfer from CDP, CLS session
 * windows, no tracing during measured runs. HTTP fetch measurements are unchanged.
 */
export function metricsVersionFor(engine: Engine): number {
  return engine === 'browser' ? 2 : 1;
}

export const seriesMetricsVersion = (series: Pick<Series, 'metricsVersion'>): number => series.metricsVersion ?? 1;

/** A status is a category, so it is never interpolated: any HTTP error wins, otherwise the most frequent code. */
export function aggregateStatus(values: number[]): number | undefined {
  const errors = values.filter(value => value >= 400);
  const pool = errors.length ? errors : values;
  const counts = new Map<number, number>();
  for (const value of pool) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
}

export function summarize(runs: TestRun[], aggregate: Aggregate): Metrics | undefined {
  if (new Set(runs.map(run => run.url)).size > 1) return undefined;
  const metrics = runs.flatMap(run => run.metrics && !run.error ? [run.metrics] : []);
  if (!metrics.length) return undefined;
  const fields: (keyof Metrics)[] = ['totalMs', 'ttfbMs', 'domContentLoadedMs', 'loadMs', 'fcpMs', 'lcpMs', 'cls', 'inpMs', 'transferBytes', 'status'];
  const result: Partial<Metrics> = {};
  for (const field of fields) {
    const values = metrics.map(m => m[field]).filter((v): v is number => typeof v === 'number');
    const value = field === 'status' ? aggregateStatus(values) : aggregateValue(values, aggregate);
    if (value !== undefined) result[field] = Math.round(value * 100) / 100;
  }
  return result as Metrics;
}

/** Recompute legacy series too: a mixed-URL summary is never a page metric. */
export function pageResults(series: Series) {
  const urls = [...new Set([...(series.profileSnapshot.urls ?? []), ...series.runs.map(run => run.url)])];
  return urls.map(url => {
    const runs = series.runs.filter(run => run.url === url);
    const successful = runs.filter(run => run.metrics && !run.error).length;
    return { url, runs, successful, expected: series.profileSnapshot.runs ?? runs.length, summary: summarize(runs, series.aggregate) };
  });
}

export function isPartialSeries(series: Series): boolean {
  const pages = pageResults(series);
  return !pages.length || pages.some(page => page.successful < page.expected || !page.successful);
}

/** Identity and edit timestamps do not describe measurement conditions. */
export function measurementContextKey(series: Series): string {
  const p = series.profileSnapshot;
  return JSON.stringify([
    seriesMetricsVersion(series), p.engine, series.aggregate === 'p50' ? 'median' : series.aggregate,
    p.runs, p.disableCache, p.userAgent ?? '', p.blockedPatterns ?? [], p.actions ?? [],
    [p.network?.downloadKbps ?? 0, p.network?.uploadKbps ?? 0, p.network?.latencyMs ?? 0],
    p.cpuSlowdown ?? 1,
    [p.viewport?.width ?? 1366, p.viewport?.height ?? 768, p.viewport?.deviceScaleFactor ?? 1, p.viewport?.mobile ?? false],
    p.warmupRuns ?? 0, p.runIntervalMs ?? 1500, p.requestTimeoutMs ?? 30000,
  ]);
}

export function sameComparisonContext(left: Series, right: Series): boolean {
  const urls = (series: Series) => JSON.stringify([...(series.profileSnapshot.urls ?? [])].sort());
  return urls(left) === urls(right) && measurementContextKey(left) === measurementContextKey(right);
}

export function medianRun(runs: TestRun[]): TestRun | undefined {
  const valid = runs.filter(r => r.metrics).sort((a, b) => a.metrics!.totalMs - b.metrics!.totalMs);
  return valid[Math.floor(valid.length / 2)];
}

export function thresholdFailures(summary: Metrics | undefined, thresholds: Thresholds, reference?: Pick<Series, 'summary' | 'runs'>, lang: Language = 'en', runs: TestRun[] = []): string[] {
  if (!summary) return [tr(lang, { en: 'No successful measurements.', pl: 'Brak udanych pomiarów.', de: 'Keine erfolgreichen Messungen.', fr: 'Aucune mesure réussie.', es: 'No hay mediciones correctas.', pt: "Nenhuma medição bem-sucedida.", ja: "成功した測定がありません。", it: "Nessuna misurazione riuscita.", tr: "Başarılı ölçüm yok." })];
  const failures: string[] = [];
  const checks: [keyof Thresholds, keyof Metrics, string][] = [['totalMs', 'totalMs', tr(lang, { en: 'Total time', pl: 'Całkowity czas', de: 'Gesamtzeit', fr: 'Temps total', es: 'Tiempo total', pt: "Tempo total", ja: "合計時間", it: "Tempo totale", tr: "Toplam süre" })], ['ttfbMs', 'ttfbMs', 'TTFB'], ['lcpMs', 'lcpMs', 'LCP']];
  for (const [limitKey, metricKey, label] of checks) {
    const limit = thresholds[limitKey]; const value = summary[metricKey];
    if (typeof limit === 'number' && typeof value === 'number' && value > limit) failures.push(`${label}: ${value} ms > ${tr(lang, { en: 'limit', pl: 'próg', de: 'Grenzwert', fr: 'limite', es: 'límite', pt: "limite", ja: "上限", it: "limite", tr: "sınır" })} ${limit} ms`);
  }
  if (thresholds.regressionPercent !== undefined && reference?.summary?.totalMs) {
    // Both conditions must hold: over the percentage limit and outside the noise band used for table colours.
    const before = reference.summary.totalMs;
    const regression = ((summary.totalMs - before) / before) * 100;
    const tolerance = noiseTolerance('totalMs', metricSamples(reference.runs, 'totalMs'), metricSamples(runs, 'totalMs'), before);
    if (regression > thresholds.regressionPercent && comparisonTone(summary.totalMs, before, tolerance) === 'worse')
      failures.push(`${tr(lang, { en: 'Regression', pl: 'Regresja', de: 'Regression', fr: 'Régression', es: 'Regresión', pt: "Regressão", ja: "性能低下", it: "Regressione", tr: "Gerileme" })}: +${regression.toFixed(1)}% > ${tr(lang, { en: 'limit', pl: 'próg', de: 'Grenzwert', fr: 'limite', es: 'límite', pt: "limite", ja: "上限", it: "limite", tr: "sınır" })} +${thresholds.regressionPercent}%, ${tr(lang, { en: 'above noise', pl: 'powyżej szumu', de: 'über dem Rauschen', fr: 'au-dessus du bruit', es: 'por encima del ruido', pt: "acima do ruído", ja: "誤差超え", it: "oltre il rumore", tr: "gürültünün üzerinde" })} ±${Math.round(tolerance)} ms`);
  }
  return failures;
}
