import { tr, type Language } from './i18n';
import pdfFontUrl from '../../assets/fonts/MPLUS1p-Regular.ttf?url';
import { reportFailure, reportSuccess } from './review-prompt';
import type { Artifact, Series } from './types';
import { strToU8, zipSync } from 'fflate';
import { pageResults, measurementContextKey, isPartialSeries, seriesMetricsVersion } from './statistics';

export const historyMetrics = ['totalMs', 'ttfbMs', 'domContentLoadedMs', 'loadMs', 'fcpMs', 'lcpMs', 'cls', 'inpMs', 'transferBytes', 'status'] as const;
export type HistoryMetric = typeof historyMetrics[number];
const esc = (value: unknown) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const csv = (rows: string[][]) => rows.map(row => row.map(value => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n');

/** Exports aggregate values from persistent history, respecting the metric selection. */
export function historyCsv(series: Series[], metrics: HistoryMetric[]): string {
  return csv(historyRows(series, metrics).map(row => row.map(String)));
}

function historyRows(series: Series[], metrics: HistoryMetric[]): (string | number)[][] {
  return [['createdAt', 'label', 'kind', 'profile', 'url', 'engine', 'configuration', 'successfulRuns', 'expectedRuns', 'metricsVersion', ...metrics], ...series.flatMap(item => pageResults(item).map(page => [item.createdAt, item.label, item.kind, item.profileName, page.url, item.profileSnapshot.engine ?? '', JSON.stringify(item.profileSnapshot), page.successful, page.expected, seriesMetricsVersion(item), ...metrics.map(metric => page.summary?.[metric] ?? '')]))];
}

export async function historyXlsx(series: Series[], metrics: HistoryMetric[]): Promise<ArrayBuffer> {
  const rows = historyRows(series, metrics);
  const column = (index: number) => {
    let value = index + 1; let name = '';
    while (value) { const remainder = (value - 1) % 26; name = String.fromCharCode(65 + remainder) + name; value = Math.floor((value - 1) / 26); }
    return name;
  };
  const cell = (value: string | number, index: number, row: number) => {
    const ref = `${column(index)}${row + 1}`;
    return typeof value === 'number' && Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(value)}</t></is></c>`;
  };
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => cell(value, columnIndex, rowIndex)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="History" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  };
  return zipSync(files, { level: 6 }).buffer as ArrayBuffer;
}

type ChartMode = 'comparison' | 'trend';
const orderedHistory = (series: Series[]) => series.flatMap(item => pageResults(item).map(page => ({ ...item, label: `${page.url} · ${item.label}`, runs: page.runs, summary: page.summary }))).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
const chartMode = (series: Series[]): ChartMode => series.length <= 2 || new Set(series.map(item => JSON.stringify([measurementContextKey(item), item.runs[0]?.url]))).size > 1 ? 'comparison' : 'trend';
const chartLabel = (item: Series, index: number) => `${item.label || `#${index + 1}`}`;
const numericValues = (series: Series[], metric: HistoryMetric) => series.flatMap((item, index) => typeof item.summary?.[metric] === 'number' ? [{ item, index, value: item.summary[metric] as number }] : []);

/** The built-in PDF fonts lack Polish, Turkish and Japanese letters, so a bundled font is embedded. */
const loadPdfFont = () => fetch(pdfFontUrl).then(response => {
  if (!response.ok) throw new Error(`PDF font: HTTP ${response.status}`);
  return response.arrayBuffer();
});
const base64 = (data: ArrayBuffer) => {
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/** Compact local PDF. A comparison uses bars; 3+ historical series use a chronological trend. */
export async function historyPdf(series: Series[], metrics: HistoryMetric[], loadFont = loadPdfFont): Promise<ArrayBuffer> {
  const ordered = orderedHistory(series); const mode = chartMode(ordered); const { jsPDF } = await import('jspdf'); const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  pdf.addFileToVFS('MPLUS1p.ttf', base64(await loadFont())); pdf.addFont('MPLUS1p.ttf', 'MPLUS1p', 'normal'); pdf.setFont('MPLUS1p');
  pdf.setFontSize(16); pdf.text('Deploy Quality Lab — history', 40, 42); pdf.setFontSize(9); pdf.text(`Generated locally · ${ordered.length} series · ${mode === 'comparison' ? 'comparison bars' : 'chronological trend'}`, 40, 58);
  let y = 84;
  for (const metric of metrics) {
    const values = numericValues(ordered, metric); if (!values.length) continue;
    const x = 48; const width = 490; const height = 82; if (y + height + 42 > 760) { pdf.addPage(); y = 42; }
    const max = Math.max(...values.map(item => item.value), 1); pdf.setFontSize(11); pdf.text(metric, 40, y); y += 12; pdf.setDrawColor(203, 213, 225); pdf.line(x, y + height, x + width, y + height);
    if (mode === 'comparison') {
      const slot = width / values.length; const barWidth = Math.min(110, slot * 0.58); pdf.setFillColor(25, 118, 210);
      values.forEach(({ item, index, value }) => { const barHeight = value / max * height; const barX = x + index * slot + (slot - barWidth) / 2; pdf.setFillColor(25, 118, 210); pdf.rect(barX, y + height - barHeight, barWidth, barHeight, 'F'); pdf.setFontSize(8); pdf.setTextColor(52, 73, 94); pdf.text(String(Math.round(value)), barX + barWidth / 2, y + height - barHeight - 4, { align: 'center' }); pdf.text(chartLabel(item, index), barX + barWidth / 2, y + height + 12, { align: 'center', maxWidth: slot - 4 }); });
    } else {
      pdf.setDrawColor(25, 118, 210); pdf.setLineWidth(1.5); values.forEach(({ item, index, value }, pointIndex) => { const px = values.length === 1 ? x + width / 2 : x + pointIndex * width / (values.length - 1); const py = y + height - value / max * height; if (pointIndex) { const previous = values[pointIndex - 1]; const previousX = x + (pointIndex - 1) * width / (values.length - 1); const previousY = y + height - previous.value / max * height; pdf.line(previousX, previousY, px, py); } pdf.setFillColor(25, 118, 210); pdf.circle(px, py, 2, 'F'); pdf.setFontSize(7); pdf.setTextColor(52, 73, 94); pdf.text(chartLabel(item, index), px, y + height + 12, { align: 'center', maxWidth: 58 }); });
    }
    pdf.setTextColor(0, 0, 0); y += height + 32;
  }
  return pdf.output('arraybuffer') as ArrayBuffer;
}

/** Portable HTML charts: bars compare one/two series, lines show a larger historical trend. */
export function historyChartsHtml(series: Series[], metrics: HistoryMetric[], title = 'Deploy Quality Lab'): string {
  const ordered = orderedHistory(series); const mode = chartMode(ordered); const charts = metrics.map(metric => {
    const values = numericValues(ordered, metric); if (!values.length) return `<section><h2>${esc(metric)}</h2><p>No data.</p></section>`;
    const max = Math.max(...values.map(item => item.value), 1); const width = 720; const height = 220; const base = 188;
    const labels = values.map(({ item, index }, pointIndex) => `<text x="${mode === 'comparison' ? (pointIndex + .5) * width / values.length : values.length === 1 ? width / 2 : pointIndex * width / (values.length - 1)}" y="211" text-anchor="middle">${esc(chartLabel(item, index))}</text>`).join('');
    const shape = mode === 'comparison' ? values.map(({ value }, index) => { const slot = width / values.length; const barWidth = Math.min(150, slot * .58); const barHeight = value / max * 164; const barX = index * slot + (slot - barWidth) / 2; return `<rect x="${barX.toFixed(1)}" y="${(base - barHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="3" fill="#1976d2"/><text x="${(barX + barWidth / 2).toFixed(1)}" y="${(base - barHeight - 6).toFixed(1)}" text-anchor="middle">${Math.round(value)}</text>`; }).join('') : `<polyline points="${values.map(({ value }, index) => `${values.length === 1 ? width / 2 : index * width / (values.length - 1)},${(base - value / max * 164).toFixed(1)}`).join(' ')}" fill="none" stroke="#1976d2" stroke-width="3"/>${values.map(({ value }, index) => `<circle cx="${values.length === 1 ? width / 2 : index * width / (values.length - 1)}" cy="${(base - value / max * 164).toFixed(1)}" r="3" fill="#1976d2"/>`).join('')}`;
    return `<section><h2>${esc(metric)}</h2><p>${mode === 'comparison' ? 'Comparison' : 'Chronological trend'} · max: ${max}</p><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(metric)} ${mode}"><line x1="0" y1="188" x2="${width}" y2="188" stroke="#cbd5e1"/>${shape}${labels}</svg></section>`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:15px system-ui;margin:32px;color:#18212f}section{margin:28px 0;padding:16px;border:1px solid #d8dee9;border-radius:8px}svg{width:100%;height:auto}text{font-size:10px;fill:#475569}</style><h1>${esc(title)}</h1><p>Series: ${ordered.length}. Generated locally.</p>${charts}`;
}

export function seriesCsv(series: Series): string {
  const rows = [['run', 'url', 'totalMs', 'ttfbMs', 'fcpMs', 'lcpMs', 'cls', 'status', 'error']];
  for (const run of series.runs) rows.push([String(run.index), run.url, String(run.metrics?.totalMs ?? ''), String(run.metrics?.ttfbMs ?? ''), String(run.metrics?.fcpMs ?? ''), String(run.metrics?.lcpMs ?? ''), String(run.metrics?.cls ?? ''), String(run.metrics?.status ?? ''), run.error ?? '']);
  return csv(rows);
}

export function reportHtml(series: Series, reference?: Series, lang: Language = 'en'): string {
  // Escape every imported/user-controlled field before it reaches markup.
  const safe = { label: esc(series.label), profileName: esc(series.profileName), createdAt: esc(series.createdAt), failures: series.thresholdFailures.map(esc) };
  const partial = isPartialSeries(series);
  const rows = pageResults(series).map(page => `<tr><th colspan="3">${esc(page.url)} · ${page.successful}/${page.expected}</th></tr>${Object.entries(page.summary ?? {}).map(([key, value]) => `<tr><th>${esc(key)}</th><td>${value}</td><td>${reference ? pageResults(reference).find(before => before.url === page.url)?.summary?.[key as keyof NonNullable<Series['summary']>] ?? '—' : '—'}</td></tr>`).join('')}`).join('');
  const groups = new Map<string, typeof series.runs>();
  for (const run of series.runs.filter(run => run.metrics)) groups.set(run.url, [...(groups.get(run.url) ?? []), run]);
  const byUrl = [...groups].map(([url, runs]) => `<tr><th>${esc(url)}</th><td>${runs.length}</td><td>${runs.map(run => Math.round(run.metrics!.totalMs)).join(', ')}</td></tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>Deploy Speed Tester – ${safe.label}</title><style>body{font:15px system-ui;margin:32px;color:#18212f}table{border-collapse:collapse;margin:16px 0}th,td{padding:8px 12px;border:1px solid #d8dee9;text-align:left}.bad{color:#b42318}pre{background:#f4f6f8;padding:12px;overflow:auto}</style><h1>${safe.profileName}: ${safe.label}</h1><p>${safe.createdAt}</p><p class="${safe.failures.length || partial ? 'bad' : ''}">${safe.failures.length ? safe.failures.join('; ') : partial ? tr(lang, { en: 'Partial or failed series.', pl: 'Seria częściowa lub nieudana.', de: 'Unvollständige oder fehlgeschlagene Serie.', fr: 'Série partielle ou en échec.', es: 'Serie parcial o fallida.', pt: "Série parcial ou com falha.", ja: "一部のみ、または失敗したシリーズです。", it: "Serie parziale o fallita.", tr: "Kısmi veya başarısız seri." }) : tr(lang, { en: 'All thresholds met.', pl: 'Wszystkie progi spełnione.', de: 'Alle Grenzwerte eingehalten.', fr: 'Tous les seuils sont respectés.', es: 'Se cumplen todos los umbrales.', pt: "Todos os limites foram atendidos.", ja: "すべてのしきい値を満たしています。", it: "Tutte le soglie rispettate.", tr: "Tüm eşikler karşılandı." })}</p><table><thead><tr><th>${tr(lang, { en: 'Metric', pl: 'Metryka', de: 'Metrik', fr: 'Métrique', es: 'Métrica', pt: "Métrica", ja: "指標", it: "Metrica", tr: "Metrik" })}</th><th>${tr(lang, { en: 'Series', pl: 'Seria', de: 'Serie', fr: 'Série', es: 'Serie', pt: "Série", ja: "シリーズ", it: "Serie", tr: "Seri" })}</th><th>${tr(lang, { en: 'Reference', pl: 'Referencja', de: 'Referenz', fr: 'Référence', es: 'Referencia', pt: "Referência", ja: "基準", it: "Riferimento", tr: "Referans" })}</th></tr></thead><tbody>${rows}</tbody></table><h2>${tr(lang, { en: 'Runs by URL', pl: 'Runy według URL', de: 'Läufe nach URL', fr: 'Exécutions par URL', es: 'Ejecuciones por URL', pt: "Execuções por URL", ja: "URL 別の実行", it: "Esecuzioni per URL", tr: "URL’ye göre çalıştırmalar" })}</h2><table><thead><tr><th>URL</th><th>${tr(lang, { en: 'Successful runs', pl: 'Udane runy', de: 'Erfolgreiche Läufe', fr: 'Exécutions réussies', es: 'Ejecuciones correctas', pt: "Execuções bem-sucedidas", ja: "成功した実行", it: "Esecuzioni riuscite", tr: "Başarılı çalıştırmalar" })}</th><th>Total time (ms)</th></tr></thead><tbody>${byUrl}</tbody></table><p>${tr(lang, { en: 'Metrics version', pl: 'Wersja metryk', de: 'Metrikversion', fr: 'Version des métriques', es: 'Versión de métricas', pt: "Versão das métricas", ja: "指標バージョン", it: "Versione delle metriche", tr: "Metrik sürümü" })}: ${seriesMetricsVersion(series)}</p><h2>${tr(lang, { en: 'Series configuration', pl: 'Konfiguracja serii', de: 'Serienkonfiguration', fr: 'Configuration de la série', es: 'Configuración de la serie', pt: "Configuração da série", ja: "シリーズ設定", it: "Configurazione della serie", tr: "Seri yapılandırması" })}</h2><pre>${esc(JSON.stringify(series.profileSnapshot, null, 2))}</pre>`;
}

/** Sukces dopiero po zapisaniu pliku — start pobierania nie oznacza, że użytkownik go nie anuluje. */
function watchDownload(id: number): void {
  const listener = (delta: chrome.downloads.DownloadDelta) => {
    const state = delta.id === id ? delta.state?.current : undefined;
    if (state !== 'complete' && state !== 'interrupted') return;
    chrome.downloads.onChanged.removeListener(listener);
    if (state === 'complete') reportSuccess();
    else if (delta.error?.current !== 'USER_CANCELED') reportFailure();
  };
  chrome.downloads.onChanged.addListener(listener);
}

export function download(content: BlobPart, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  chrome.downloads.download({ url, filename, saveAs: true }, id => {
    const error = chrome.runtime.lastError?.message;
    if (id === undefined) {
      if (!/cancel/i.test(error ?? '')) reportFailure();
    } else watchDownload(id);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
}

/** Artifacts of one URL (or the first match): measured median run first, then the diagnostic run. */
export function artifactByKind(series: Series, kind: Artifact['kind'], url?: string): Artifact | undefined {
  const matches = (item: { url: string }) => url === undefined || item.url === url;
  return [...series.runs.filter(matches), ...(series.diagnostics ?? []).filter(matches)]
    .flatMap(item => item.artifacts ?? []).find(artifact => artifact.kind === kind);
}
