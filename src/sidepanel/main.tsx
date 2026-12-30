/// <reference types="vite/client" />
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { otherExtensions } from "../shared/other-extensions";
import { bugReportUrl, contactUrl } from "../shared/feedback-link";
import { db } from "../shared/db";
import { newProfile } from "../shared/defaults";
import {
  artifactByKind,
  download,
  historyChartsHtml,
  historyCsv,
  historyMetrics,
  historyPdf,
  historyXlsx,
  reportHtml,
  seriesCsv,
  type HistoryMetric,
} from "../shared/export";
import { pageResults, isPartialSeries, sameComparisonContext, seriesMetricsVersion, metricsVersionFor } from "../shared/statistics";
import { compatibleBaselines } from "../shared/job";
import { changeLabel, changeVerdict, combinedVerdict, verdictLabel } from "../shared/verdict";
import { contextDifferences } from "../shared/context-diff";
import { estimateMs } from "../shared/job";
import { ConfirmButton, FieldError, formatDuration, JobProgress, notifyDbChanged, removeWithUndo, toast, Toasts, useDbChanged } from "./feedback";
import { ticketReport } from "../shared/report";
import { previousRun } from "../shared/smoke-diff";
import { jobError, startJob, stopJob, useJob } from "./use-job";
import { comparisonTone, noiseTolerance, qualityRating } from "../shared/metric-quality";
import { profileErrors } from "../shared/validation";
import type {
  Action,
  Engine,
  Series,
  SeriesKind,
  SmokeRun,
  SmokeSuite,
  TestProfile,
  TestRun,
  Metrics,
} from "../shared/types";
import logoOnDark from "../../assets/ion301-logo-dark-bg.svg";
import logoOnLight from "../../assets/ion301-logo-light-bg.svg";
import { copy, type Language } from "./i18n";
import { RateLink, ReviewBar } from "./review-prompt";
import { reportFailure, reportSuccess } from "../shared/review-prompt";
import { SmokePanelV2 } from "./smoke-panel-v2";
import { Waterfall } from "./waterfall";
import { counted } from "../shared/plural";
import "./style.css";
import "./comparison.css";
import "./seo.css";
import { detectLanguage, languages, preferredLanguage, tr } from "../shared/i18n";

function parseLines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

const defaultNetwork = { downloadKbps: 0, uploadKbps: 0, latencyMs: 0 };
const defaultViewport = {
  width: 1366,
  height: 768,
  deviceScaleFactor: 1,
  mobile: false,
};

/** Makes legacy/imported profiles show and execute the documented baseline. */
function completeProfile(profile: TestProfile): TestProfile {
  return {
    ...profile,
    cpuSlowdown: profile.cpuSlowdown ?? 1,
    network: {
      downloadKbps:
        profile.network?.downloadKbps ?? defaultNetwork.downloadKbps,
      uploadKbps: profile.network?.uploadKbps ?? defaultNetwork.uploadKbps,
      latencyMs: profile.network?.latencyMs ?? defaultNetwork.latencyMs,
    },
    viewport: {
      width: profile.viewport?.width ?? defaultViewport.width,
      height: profile.viewport?.height ?? defaultViewport.height,
      deviceScaleFactor:
        profile.viewport?.deviceScaleFactor ??
        defaultViewport.deviceScaleFactor,
      mobile: profile.viewport?.mobile ?? defaultViewport.mobile,
    },
    warmupRuns: profile.warmupRuns ?? 0,
    runIntervalMs: profile.runIntervalMs ?? 1500,
    requestTimeoutMs: profile.requestTimeoutMs ?? 30_000,
  };
}

function format(ms?: number): string {
  return typeof ms === "number" ? `${Math.round(ms)} ms` : "—";
}
function dateKey(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function formatSeriesDate(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(tr(language, { en: "en-GB", pl: "pl-PL", de: "de-DE", fr: "fr-FR", es: "es-ES", pt: "pt-BR", ja: "ja-JP", it: "it-IT", tr: "tr-TR" }), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}
function seriesUrls(item: Series): string[] {
  return [...new Set(item.runs.map((run) => run.url).filter(Boolean))];
}
function historyValue(item: Series, metric: HistoryMetric): number | undefined {
  const value = pageResults(item).length === 1 ? pageResults(item)[0].summary?.[metric] : undefined;
  return typeof value === "number" ? value : undefined;
}
function formatHistoryValue(metric: HistoryMetric, value: number): string {
  if (metric === "cls") return value.toFixed(3);
  if (metric === "transferBytes") return `${Math.round(value / 1024)} KB`;
  if (metric === "status") return String(value);
  return format(value);
}
function metricsVersionWarning(language: Language): string {
  return tr(language, { en: "These series use different metric versions (total, transfer and CLS are now measured differently), so they are not comparable. Run a new “before” series.", pl: "Serie zmierzono różnymi wersjami metryk (Total, transfer i CLS liczone są teraz inaczej), więc nie są porównywalne. Wykonaj nową serię „przed”.", de: "Diese Serien nutzen verschiedene Metrikversionen (Total, Transfer und CLS werden jetzt anders gemessen) und sind daher nicht vergleichbar. Starte eine neue „Vorher“-Serie.", fr: "Ces séries utilisent des versions de métriques différentes (total, transfert et CLS sont désormais mesurés autrement) et ne sont donc pas comparables. Lancez une nouvelle série « avant ».", es: "Estas series usan versiones de métricas distintas (total, transferencia y CLS ahora se miden de otra forma), así que no son comparables. Ejecuta una nueva serie «antes».", pt: "Essas séries usam versões diferentes das métricas (total, transferência e CLS agora são medidos de outra forma), portanto não são comparáveis. Execute uma nova série “antes”.", ja: "これらのシリーズは指標バージョンが異なるため（合計、転送量、CLS の測定方法が変わりました）比較できません。新しい「変更前」シリーズを実行してください。", it: "Queste serie usano versioni diverse delle metriche (totale, trasferimento e CLS sono ora misurati diversamente) e non sono confrontabili. Esegui una nuova serie “prima”.", tr: "Bu seriler farklı metrik sürümleri kullanıyor (toplam, aktarım ve CLS artık farklı ölçülüyor), bu yüzden karşılaştırılamaz. Yeni bir “önce” serisi çalıştırın." });
}
function ContextWarning({ left, right, language }: { left: Series; right: Series; language: Language }) {
  return (
    <div className="comparison-warning">
      <p>
        {seriesMetricsVersion(left) !== seriesMetricsVersion(right)
          ? metricsVersionWarning(language)
          : tr(language, { en: "These series are not comparable. Differences (before vs after):", pl: "Serie są nieporównywalne. Różnią się (przed vs po):", de: "Diese Serien sind nicht vergleichbar. Unterschiede (vorher vs. nachher):", fr: "Ces séries ne sont pas comparables. Différences (avant vs après) :", es: "Estas series no son comparables. Diferencias (antes vs después):", pt: "Essas séries não são comparáveis. Diferenças (antes vs depois):", ja: "これらのシリーズは比較できません。相違点（前 vs 後）:", it: "Queste serie non sono confrontabili. Differenze (prima vs dopo):", tr: "Bu seriler karşılaştırılamaz. Farklar (önce / sonra):" })}
      </p>
      <ul>
        {contextDifferences(left, right, language).map((difference) => (
          <li key={difference}>{difference}</li>
        ))}
      </ul>
    </div>
  );
}
function VerdictBanner({ series, reference, smokeRun, language, children }: {
  series: Series;
  reference?: Series;
  smokeRun?: SmokeRun;
  language: Language;
  children?: React.ReactNode;
}) {
  const verdict = changeVerdict(series, reference, smokeRun);
  return (
    <div className={`verdict-result verdict-${verdict.tone}`}>
      <div className="verdict-headline">
        <strong>{changeLabel[language][verdict.change]}</strong>
        <span>
          {tr(language, { en: "Thresholds exceeded", pl: "Przekroczone progi", de: "Überschrittene Grenzwerte", fr: "Seuils dépassés", es: "Umbrales superados", pt: "Limites excedidos", ja: "超過したしきい値", it: "Soglie superate", tr: "Aşılan eşikler" })}: {verdict.exceeded}
          {verdict.smokeFailed ? (tr(language, { en: " · smoke failed", pl: " · błąd smoke", de: " · Smoke fehlgeschlagen", fr: " · échec smoke", es: " · fallo smoke", pt: " · falha no smoke", ja: " · スモーク失敗", it: " · smoke fallito", tr: " · smoke başarısız" })) : ""}
        </span>
      </div>
      {children}
    </div>
  );
}
type ComparedMetric = keyof Metrics | "postTtfbMs";
const comparedMetrics: { key: ComparedMetric; label: string }[] = [
  { key: "totalMs", label: "Total" },
  { key: "ttfbMs", label: "TTFB" },
  { key: "postTtfbMs", label: "Total − TTFB" },
  { key: "domContentLoadedMs", label: "DOMContentLoaded" },
  { key: "loadMs", label: "Load" },
  { key: "fcpMs", label: "FCP" },
  { key: "lcpMs", label: "LCP" },
  { key: "cls", label: "CLS" },
  { key: "inpMs", label: "INP" },
];
function metricValue(
  summary: Metrics | undefined,
  key: ComparedMetric,
): number | undefined {
  if (!summary) return undefined;
  if (key === "postTtfbMs")
    return typeof summary.totalMs === "number" &&
      typeof summary.ttfbMs === "number"
      ? summary.totalMs - summary.ttfbMs
      : undefined;
  return summary[key];
}
function formatMetric(key: ComparedMetric, value?: number): string {
  if (key === "cls") return typeof value === "number" ? value.toFixed(3) : "—";
  return format(value);
}
function formatDifference(
  key: ComparedMetric,
  current?: number,
  baseline?: number,
): string {
  if (typeof current !== "number" || typeof baseline !== "number") return "—";
  const difference = current - baseline;
  const sign = difference > 0 ? "+" : "";
  const absolute =
    key === "cls"
      ? `${sign}${difference.toFixed(3)}`
      : `${sign}${Math.round(difference)} ms`;
  const relative =
    baseline === 0
      ? ""
      : ` (${sign}${((difference / baseline) * 100).toFixed(1)}%)`;
  return `${absolute}${relative}`;
}
function qualityClass(metric: keyof Metrics, value?: number): string {
  const rating = qualityRating(metric, value);
  return rating ? `quality-${rating}` : "";
}
function placeTooltip(icon: HTMLElement) {
  const rect = icon.getBoundingClientRect();
  const width = Math.min(280, window.innerWidth - 28);
  const showAbove = rect.top >= 140;
  const left = Math.max(
    14,
    Math.min(rect.left, window.innerWidth - width - 14),
  );
  icon.style.setProperty("--tooltip-x", `${left}px`);
  icon.style.setProperty(
    "--tooltip-y",
    `${showAbove ? rect.top - 8 : rect.bottom + 8}px`,
  );
  icon.style.setProperty(
    "--tooltip-transform",
    showAbove ? "translateY(-100%)" : "none",
  );
  icon.style.setProperty("--tooltip-width", `${width}px`);
}
function HelpIcon({ hint }: { hint: string }) {
  return (
    <span
      className="field-help"
      data-tooltip={hint}
      aria-label={hint}
      tabIndex={0}
      onMouseEnter={(event) => placeTooltip(event.currentTarget)}
      onFocus={(event) => placeTooltip(event.currentTarget)}
    >
      ?
    </span>
  );
}
const metricNames: Record<HistoryMetric, string> = {
  totalMs: "Total",
  ttfbMs: "TTFB",
  domContentLoadedMs: "DOMContentLoaded",
  loadMs: "Load",
  fcpMs: "FCP",
  lcpMs: "LCP",
  cls: "CLS",
  inpMs: "INP",
  transferBytes: "Transfer",
  status: "HTTP status",
};
const hintTexts: Record<Language, Record<string, string>> = {
  en: {
    "Profile name": "Local name used when saving and comparing series, e.g. “Pre-prod · home · desktop”. It is not sent outside the browser.",
    "URLs": "One complete http:// or https:// address per line, e.g. https://test.example.com/offers. Every address receives the configured number of runs.",
    "Engine": "Chrome / CWV fully renders the page and captures CWV and HAR. HTTP request (fetch) measures only the HTTP response, without JS or CWV. Run Lighthouse manually from Chrome DevTools → Lighthouse.",
    "Runs": "Measured attempts after warm-ups; default 21. More attempts reduce the effect of single outliers but make the test longer.",
    "Aggregate": "Reported value for a whole series. P50 and median are equivalent (the middle result); P75 means 75% of runs were this fast or faster; P90 means 90%. Higher percentiles expose the slower tail.",
    "Disable cache": "Forces each run to fetch resources without Chrome cache. Enable for comparable deploy checks; disable only when testing a repeat visitor.",
    "Custom User-Agent": "Full header value, e.g. Mozilla/5.0 (...). Empty uses default Chrome. It can select a mobile variant or server-side A/B test.",
    "Blocked URL patterns": "One pattern per line, e.g. *://www.googletagmanager.com/* or analytics.example.com. Block only scenario-irrelevant resources; blocking fonts or APIs distorts results.",
    "Interactions": "INP requires a click, tap, or keyboard interaction. Add at least one click; wait and scroll steps do not create INP. Chrome / CWV briefly foregrounds its test tab because Chrome does not report CWV for a background document. Actions run in every attempt (warm-ups + measurements + 1 diagnostic run per URL); do not use steps with a lasting effect (form submission, purchase).",
    "Interval between runs (ms)": "Pause after each run in milliseconds; default 1500. Allowed value is ≥ 0; e.g. 3000 reduces rate-limit and temporary-load risk.",
    "Test timeout (ms)": "Maximum duration of one load/request in ms; minimum 1000, default 30000. For example, use 60000 for a slow test instance.",
    "Warm-up runs": "Unmeasured attempts before the series; range 0–10. For example, 2 can stabilize a cold start, but does not affect median/Pxx.",
    "Viewport width": "Width in CSS pixels; minimum 100. Default: 1366. Example mobile width: 390. Set together with height and DPR.",
    "Viewport height": "Height in CSS pixels; minimum 100. Default: 768. Example mobile height: 844.",
    "DPR scale": "Device Pixel Ratio, no unit. Default: 1 for a regular desktop; use 2 for Retina/most phones and 3 for dense mobile screens.",
    "Mobile mode": "Enables Chrome mobile-device emulation. Default: disabled. Pair with a viewport such as 390×844 and DPR 2 or 3.",
    "CPU ×": "Chrome CPU slowdown multiplier (not a percentage). Default 1 means no slowdown; 4 runs JavaScript about 4× slower. Whole numbers from 1.",
    "Download kbps": "Download limit in kilobits per second. 0 means no limit (default); e.g. 1600 kbps ≈ 1.6 Mb/s. Chrome test only.",
    "Upload kbps": "Upload limit in kilobits per second. 0 means no limit (default). Chrome test only.",
    "Latency ms": "Artificial network delay in milliseconds, default 0. E.g. 150 ms simulates a slower connection. Chrome test only.",
    "CPU / network throttling (optional)": "Optional end-user-condition simulation. CPU is a multiplier, not a percent; network limits use kbps and latency uses ms.",
    "Thresholds (ms)": "Quality limits: time values are ms and regression is %. An empty value disables a threshold; exceeding it fails the series.",
    "Total": "Maximum total time in ms (in Chrome: navigation until the load event, without interactions); e.g. 3000 alerts above 3 s.",
    "TTFB": "Maximum time to first byte in ms; e.g. 800 alerts above 0.8 s.",
    "LCP": "Maximum Largest Contentful Paint in ms; 2500 matches the recommended 2.5 s threshold.",
    "Regression %": "Maximum permitted Total regression versus baseline, in percent; e.g. 10 alerts when it becomes more than 10% slower and the difference in ms also exceeds run-to-run noise.",
    "Series to retain": "Number of newest series retained locally; range 1–1000. For example, 50 limits IndexedDB and artifact size.",
    "CSS selector": 'CSS selector for the clicked element, e.g. button#cookie-accept or [data-testid="close-modal"]. It must point to the actual interactive element.',
    "Timeout ms": "Time to wait for the element in ms; e.g. 3000. A value of 0 makes one immediate attempt.",
    "Scroll X": "Target horizontal scroll position in px; usually 0.",
    "Scroll Y": "Target vertical scroll position in px; e.g. 500 scrolls 500 px from the top.",
  },
  pl: {
    "Profile name": "Dowolna nazwa lokalna, np. „Pre-prod · home · desktop”. Nie jest wysyłana poza przeglądarkę.",
    "URLs": "Pełny adres z http:// lub https://, jeden w linii; np. https://test.example.com/oferta. Każdy adres otrzyma wskazaną liczbę runów.",
    "Engine": "Chrome / CWV wykonuje pełne renderowanie, zbiera CWV i HAR; HTTP request (fetch) mierzy tylko odpowiedź HTTP, bez JS/CWV. Lighthouse uruchom ręcznie w Chrome DevTools → Lighthouse.",
    "Runs": "Liczba mierzonych prób po warm-upach; domyślnie 21. Więcej prób zmniejsza wpływ pojedynczych odchyleń, ale wydłuża test.",
    "Aggregate": "Wartość raportowana dla całej serii. P50 i mediana są równoważne (środkowy wynik); P75 oznacza, że 75% runów było szybszych lub równych; P90 analogicznie 90%. Wyższe percentyle lepiej pokazują ogon wolniejszych wyników.",
    "Disable cache": "Każdy run pobiera zasoby od nowa, bez cache Chrome. Włącz dla porównywalności deployów; wyłącz tylko gdy testujesz powtarzalną wizytę użytkownika.",
    "Custom User-Agent": "Pełny tekst nagłówka, np. Mozilla/5.0 (...). Pusty = domyślny Chrome. Zmiana może przełączyć wariant mobilny lub A/B test po stronie serwera.",
    "Blocked URL patterns": "Jeden wzorzec w linii, np. *://www.googletagmanager.com/* lub analytics.example.com. Blokuj tylko elementy nieistotne dla scenariusza — blokada fontów/API fałszuje wynik.",
    "Interactions": "INP może powstać tylko po kliknięciu, tapnięciu lub interakcji klawiaturą. Dodaj co najmniej jedno kliknięcie; kroki wait i scroll nie tworzą INP. Test Chrome / CWV na chwilę otworzy kartę testową na pierwszym planie, ponieważ Chrome nie raportuje CWV dla dokumentu w tle. Akcje wykonują się w każdej próbie (rozgrzewki + pomiary + 1 run diagnostyczny na URL); nie używaj kroków z trwałym skutkiem (wysyłka formularza, zakup).",
    "Interval between runs (ms)": "Przerwa w milisekundach po każdym runie; domyślnie 1500. Dozwolone ≥ 0; np. 3000 zmniejsza ryzyko rate-limitów i chwilowego przeciążenia.",
    "Test timeout (ms)": "Maksymalny czas pojedynczego ładowania/requestu w ms; minimum 1000, domyślnie 30000. Np. 60000 dla wolnej instancji testowej.",
    "Warm-up runs": "Niemierzone próby przed serią; zakres 0–10. Np. 2 pozwala ustabilizować cold start, ale nie trafia do mediany/Pxx.",
    "Viewport width": "Szerokość w pikselach CSS; minimum 100, domyślnie 1366. Przykład mobile: 390. Ustawiaj razem z wysokością i DPR.",
    "Viewport height": "Wysokość w pikselach CSS; minimum 100, domyślnie 768. Przykład mobile: 844.",
    "DPR scale": "Device Pixel Ratio, bez jednostki; domyślnie 1 dla zwykłego desktopu. Użyj 2 dla Retina/większości telefonów albo 3 dla gęstych ekranów mobilnych.",
    "Mobile mode": "Włącza emulację urządzenia mobilnego w Chrome; domyślnie wyłączony. Używaj razem z viewportem np. 390×844 oraz DPR 2 lub 3.",
    "CPU ×": "Mnożnik spowolnienia CPU Chrome (nie procent): domyślnie 1, czyli bez spowolnienia; 2 to około 2× wolniejsze wykonywanie JS, 4 około 4× wolniejsze. Dozwolone są wartości całkowite od 1; nie zmienia CPU komputera.",
    "Download kbps": "Limit pobierania w kilobitach na sekundę (kb/s), nie kilobajtach. 0 oznacza brak limitu (domyślnie); np. 1600 kbps ≈ 1,6 Mb/s. Dotyczy tylko testu w Chrome.",
    "Upload kbps": "Limit wysyłania w kilobitach na sekundę (kb/s), nie kilobajtach. 0 oznacza brak limitu (domyślnie). Dotyczy tylko testu w Chrome.",
    "Latency ms": "Sztucznie dodane opóźnienie sieci w milisekundach przed transferem danych; 0 ms jest wartością domyślną. Np. 150 ms symuluje wolniejsze połączenie. Dotyczy tylko testu w Chrome.",
    "CPU / network throttling (optional)": "Domyślna emulacja desktopowa: CPU ×1, download/upload bez limitu (0 kbps) i 0 ms opóźnienia. Zmień wartości wyłącznie, gdy świadomie porównujesz warunki użytkownika.",
    "Thresholds (ms)": "Limity jakości: wartości czasu są w ms, regresja w %. Puste pole wyłącza dany próg; przekroczenie oznacza serię jako nieudaną.",
    "Total": "Maksymalny czas całkowity w ms (w Chrome: czas nawigacji do końca zdarzenia load, bez interakcji); np. 3000 oznacza alert powyżej 3 s.",
    "TTFB": "Maksymalny czas do pierwszego bajtu w ms; np. 800 oznacza alert powyżej 0,8 s.",
    "LCP": "Maksymalny Largest Contentful Paint w ms; np. 2500 odpowiada zalecanemu progowi 2,5 s.",
    "Regression %": "Maksymalna dopuszczalna zmiana Total względem baseline w procentach; np. 10 oznacza alert przy pogorszeniu większym niż 10%, o ile różnica w ms przekracza też szum pomiaru.",
    "Series to retain": "Liczba najnowszych serii zachowanych lokalnie; zakres 1–1000. Np. 50 ogranicza rozmiar IndexedDB i artefaktów.",
    "CSS selector": 'Selektor CSS elementu do kliknięcia, np. button#cookie-accept lub [data-testid="close-modal"]. Musi wskazywać dokładnie element interaktywny.',
    "Timeout ms": "Czas oczekiwania na pojawienie się elementu w ms; np. 3000. Wartość 0 oznacza tylko jedną natychmiastową próbę.",
    "Scroll X": "Docelowa pozioma pozycja scrolla w px; zwykle 0.",
    "Scroll Y": "Docelowa pionowa pozycja scrolla w px; np. 500 przewija stronę o 500 px od góry.",
  },
  de: {
    "Profile name": "Lokaler Name zum Speichern und Vergleichen von Serien, z. B. „Pre-Prod · Start · Desktop“. Er verlässt den Browser nicht.",
    "URLs": "Eine vollständige http://- oder https://-Adresse pro Zeile. Jede Adresse erhält die eingestellte Anzahl Läufe.",
    "Engine": "Chrome / CWV rendert die Seite vollständig und erfasst CWV und HAR. HTTP request (fetch) misst nur die HTTP-Antwort, ohne JS und CWV. Lighthouse startest du manuell in den Chrome DevTools.",
    "Runs": "Gemessene Versuche nach den Aufwärmläufen; Standard 21. Mehr Versuche dämpfen Ausreißer, verlängern aber den Test.",
    "Aggregate": "Berichteter Wert der Serie. P50 und Median sind identisch; P75 heißt, 75 % der Läufe waren so schnell oder schneller; P90 entsprechend 90 %. Höhere Perzentile zeigen die langsamen Ausreißer.",
    "Disable cache": "Jeder Lauf lädt Ressourcen ohne Chrome-Cache. Für vergleichbare Deploy-Prüfungen aktivieren; nur für Wiederholungsbesucher deaktivieren.",
    "Custom User-Agent": "Vollständiger Header-Wert, z. B. Mozilla/5.0 (...). Leer = Chrome-Standard. Kann eine mobile Variante oder einen serverseitigen A/B-Test auswählen.",
    "Blocked URL patterns": "Ein Muster pro Zeile, z. B. *://www.googletagmanager.com/*. Blockiere nur Unwichtiges; blockierte Schriften oder APIs verfälschen das Ergebnis.",
    "Interactions": "INP entsteht nur durch Klick, Tipp oder Tastatureingabe. Füge mindestens einen Klick hinzu; wait und scroll erzeugen kein INP. Der Test-Tab kommt kurz in den Vordergrund. Aktionen laufen bei jedem Versuch; nutze keine Schritte mit bleibender Wirkung (Formular senden, Kauf).",
    "Interval between runs (ms)": "Pause nach jedem Lauf in Millisekunden; Standard 1500. Erlaubt ≥ 0; z. B. 3000 verringert das Risiko von Rate-Limits.",
    "Test timeout (ms)": "Maximale Dauer eines Ladevorgangs oder Requests in ms; mindestens 1000, Standard 30000.",
    "Warm-up runs": "Nicht gemessene Versuche vor der Serie; 0–10. Sie stabilisieren den Kaltstart und zählen nicht zum Median oder Perzentil.",
    "Viewport width": "Breite in CSS-Pixeln; mindestens 100, Standard 1366. Mobil z. B. 390. Zusammen mit Höhe und DPR setzen.",
    "Viewport height": "Höhe in CSS-Pixeln; mindestens 100, Standard 768. Mobil z. B. 844.",
    "DPR scale": "Device Pixel Ratio ohne Einheit. Standard 1 für Desktop; 2 für Retina und die meisten Telefone, 3 für sehr dichte Displays.",
    "Mobile mode": "Aktiviert die mobile Geräteemulation von Chrome. Standard: aus. Mit Viewport 390×844 und DPR 2 oder 3 verwenden.",
    "CPU ×": "CPU-Verlangsamung in Chrome als Faktor (kein Prozentwert). 1 = keine Verlangsamung; 4 = etwa 4× langsameres JavaScript. Ganze Zahlen ab 1.",
    "Download kbps": "Download-Limit in Kilobit pro Sekunde. 0 = unbegrenzt (Standard); 1600 kbps ≈ 1,6 Mbit/s. Nur beim Chrome-Test.",
    "Upload kbps": "Upload-Limit in Kilobit pro Sekunde. 0 = unbegrenzt (Standard). Nur beim Chrome-Test.",
    "Latency ms": "Künstliche Netzwerklatenz in Millisekunden, Standard 0. 150 ms simulieren eine langsamere Verbindung. Nur beim Chrome-Test.",
    "CPU / network throttling (optional)": "Optionale Simulation der Nutzerbedingungen. CPU ist ein Faktor; Netzwerklimits in kbps, Latenz in ms.",
    "Thresholds (ms)": "Qualitätsgrenzen: Zeiten in ms, Regression in %. Ein leeres Feld deaktiviert die Grenze; Überschreitung lässt die Serie scheitern.",
    "Total": "Maximale Gesamtzeit in ms (in Chrome: Navigation bis zum load-Ereignis, ohne Interaktionen); 3000 warnt ab 3 s.",
    "TTFB": "Maximale Zeit bis zum ersten Byte in ms; 800 warnt ab 0,8 s.",
    "LCP": "Maximaler Largest Contentful Paint in ms; 2500 entspricht den empfohlenen 2,5 s.",
    "Regression %": "Maximal zulässige Verschlechterung von Total gegenüber der Baseline in %. Warnt nur, wenn die Differenz in ms auch das Messrauschen übersteigt.",
    "Series to retain": "Anzahl der lokal behaltenen neuesten Serien, 1–1000. Begrenzt die Größe von IndexedDB und Artefakten.",
    "CSS selector": "CSS-Selektor des anzuklickenden Elements, z. B. button#cookie-accept. Er muss auf das interaktive Element zeigen.",
    "Timeout ms": "Wartezeit auf das Element in ms, z. B. 3000. Bei 0 erfolgt genau ein sofortiger Versuch.",
    "Scroll X": "Horizontale Zielposition des Scrolls in px; meist 0.",
    "Scroll Y": "Vertikale Zielposition in px; 500 scrollt 500 px von oben.",
  },
  fr: {
    "Profile name": "Nom local pour enregistrer et comparer les séries, p. ex. « Pré-prod · accueil · bureau ». Il ne quitte pas le navigateur.",
    "URLs": "Une adresse http:// ou https:// complète par ligne. Chaque adresse reçoit le nombre d’exécutions configuré.",
    "Engine": "Chrome / CWV effectue le rendu complet et collecte CWV et HAR. HTTP request (fetch) mesure seulement la réponse HTTP, sans JS ni CWV. Lancez Lighthouse à la main dans les DevTools.",
    "Runs": "Essais mesurés après le préchauffage ; 21 par défaut. Plus d’essais atténuent les valeurs isolées mais allongent le test.",
    "Aggregate": "Valeur rapportée pour la série. P50 et médiane sont équivalents ; P75 : 75 % des exécutions étaient aussi rapides ou plus ; P90 : 90 %. Les percentiles élevés montrent la traîne lente.",
    "Disable cache": "Chaque exécution charge les ressources sans le cache Chrome. Activez pour comparer des déploiements ; désactivez pour tester une visite répétée.",
    "Custom User-Agent": "Valeur complète de l’en-tête, p. ex. Mozilla/5.0 (...). Vide = Chrome par défaut. Peut sélectionner une variante mobile ou un test A/B serveur.",
    "Blocked URL patterns": "Un motif par ligne, p. ex. *://www.googletagmanager.com/*. Ne bloquez que l’accessoire ; bloquer des polices ou des API fausse le résultat.",
    "Interactions": "L’INP exige un clic, un toucher ou une saisie clavier. Ajoutez au moins un clic ; wait et scroll n’en créent pas. L’onglet de test passe brièvement au premier plan. Les actions s’exécutent à chaque essai : évitez les étapes à effet durable (envoi de formulaire, achat).",
    "Interval between runs (ms)": "Pause après chaque exécution en millisecondes ; 1500 par défaut. Valeur ≥ 0 ; 3000 réduit le risque de limitation de débit.",
    "Test timeout (ms)": "Durée maximale d’un chargement ou d’une requête en ms ; minimum 1000, 30000 par défaut.",
    "Warm-up runs": "Essais non mesurés avant la série, de 0 à 10. Ils stabilisent le démarrage à froid sans compter dans la médiane ou le percentile.",
    "Viewport width": "Largeur en pixels CSS ; minimum 100, 1366 par défaut. Mobile : p. ex. 390. À régler avec la hauteur et le DPR.",
    "Viewport height": "Hauteur en pixels CSS ; minimum 100, 768 par défaut. Mobile : p. ex. 844.",
    "DPR scale": "Device Pixel Ratio, sans unité. 1 pour un bureau ; 2 pour Retina et la plupart des téléphones, 3 pour les écrans très denses.",
    "Mobile mode": "Active l’émulation mobile de Chrome. Désactivée par défaut. À utiliser avec un viewport 390×844 et DPR 2 ou 3.",
    "CPU ×": "Facteur de ralentissement du CPU dans Chrome (pas un pourcentage). 1 = aucun ; 4 = JavaScript environ 4× plus lent. Entiers à partir de 1.",
    "Download kbps": "Limite de téléchargement en kilobits par seconde. 0 = illimité (par défaut) ; 1600 kbps ≈ 1,6 Mbit/s. Test Chrome uniquement.",
    "Upload kbps": "Limite d’envoi en kilobits par seconde. 0 = illimité (par défaut). Test Chrome uniquement.",
    "Latency ms": "Latence réseau artificielle en millisecondes, 0 par défaut. 150 ms simule une connexion plus lente. Test Chrome uniquement.",
    "CPU / network throttling (optional)": "Simulation facultative des conditions de l’utilisateur. Le CPU est un facteur ; réseau en kbps, latence en ms.",
    "Thresholds (ms)": "Seuils de qualité : durées en ms, régression en %. Champ vide : seuil désactivé ; un dépassement fait échouer la série.",
    "Total": "Durée totale maximale en ms (dans Chrome : navigation jusqu’à l’événement load, sans interactions) ; 3000 alerte au-delà de 3 s.",
    "TTFB": "Délai maximal jusqu’au premier octet en ms ; 800 alerte au-delà de 0,8 s.",
    "LCP": "Largest Contentful Paint maximal en ms ; 2500 correspond au seuil recommandé de 2,5 s.",
    "Regression %": "Dégradation maximale de Total par rapport à la référence, en %. Alerte seulement si l’écart en ms dépasse aussi le bruit de mesure.",
    "Series to retain": "Nombre de séries récentes conservées localement, de 1 à 1000. Limite la taille d’IndexedDB et des artefacts.",
    "CSS selector": "Sélecteur CSS de l’élément à cliquer, p. ex. button#cookie-accept. Il doit viser l’élément interactif.",
    "Timeout ms": "Attente de l’élément en ms, p. ex. 3000. La valeur 0 fait une seule tentative immédiate.",
    "Scroll X": "Position horizontale de défilement visée en px ; généralement 0.",
    "Scroll Y": "Position verticale visée en px ; 500 fait défiler de 500 px depuis le haut.",
  },
  es: {
    "Profile name": "Nombre local para guardar y comparar series, p. ej. «Preproducción · inicio · escritorio». No sale del navegador.",
    "URLs": "Una dirección http:// o https:// completa por línea. Cada dirección recibe el número de ejecuciones configurado.",
    "Engine": "Chrome / CWV renderiza la página completa y recoge CWV y HAR. HTTP request (fetch) mide solo la respuesta HTTP, sin JS ni CWV. Ejecuta Lighthouse a mano en las DevTools.",
    "Runs": "Intentos medidos tras el calentamiento; 21 por defecto. Más intentos reducen el efecto de los valores atípicos pero alargan la prueba.",
    "Aggregate": "Valor que se informa de la serie. P50 y mediana son equivalentes; P75 significa que el 75 % fue igual de rápido o más; P90, el 90 %. Los percentiles altos muestran la cola lenta.",
    "Disable cache": "Cada ejecución descarga los recursos sin la caché de Chrome. Actívalo para comparar despliegues; desactívalo para probar visitas repetidas.",
    "Custom User-Agent": "Valor completo de la cabecera, p. ej. Mozilla/5.0 (...). Vacío = Chrome predeterminado. Puede activar una variante móvil o un test A/B del servidor.",
    "Blocked URL patterns": "Un patrón por línea, p. ej. *://www.googletagmanager.com/*. Bloquea solo lo irrelevante; bloquear fuentes o API distorsiona el resultado.",
    "Interactions": "INP requiere un clic, toque o tecla. Añade al menos un clic; wait y scroll no generan INP. La pestaña de prueba pasa brevemente al primer plano. Las acciones se ejecutan en cada intento: evita pasos con efecto duradero (enviar formularios, comprar).",
    "Interval between runs (ms)": "Pausa tras cada ejecución en milisegundos; 1500 por defecto. Valor ≥ 0; 3000 reduce el riesgo de límites de peticiones.",
    "Test timeout (ms)": "Duración máxima de una carga o solicitud en ms; mínimo 1000, 30000 por defecto.",
    "Warm-up runs": "Intentos sin medir antes de la serie, de 0 a 10. Estabilizan el arranque en frío y no cuentan en la mediana ni el percentil.",
    "Viewport width": "Ancho en píxeles CSS; mínimo 100, 1366 por defecto. Móvil: p. ej. 390. Ajústalo junto con el alto y el DPR.",
    "Viewport height": "Alto en píxeles CSS; mínimo 100, 768 por defecto. Móvil: p. ej. 844.",
    "DPR scale": "Device Pixel Ratio, sin unidad. 1 para escritorio; 2 para Retina y la mayoría de móviles, 3 para pantallas muy densas.",
    "Mobile mode": "Activa la emulación de móvil de Chrome. Desactivado por defecto. Úsalo con viewport 390×844 y DPR 2 o 3.",
    "CPU ×": "Factor de ralentización de CPU en Chrome (no es un porcentaje). 1 = sin ralentizar; 4 = JavaScript unas 4× más lento. Enteros desde 1.",
    "Download kbps": "Límite de descarga en kilobits por segundo. 0 = sin límite (por defecto); 1600 kbps ≈ 1,6 Mb/s. Solo en la prueba de Chrome.",
    "Upload kbps": "Límite de subida en kilobits por segundo. 0 = sin límite (por defecto). Solo en la prueba de Chrome.",
    "Latency ms": "Latencia de red artificial en milisegundos, 0 por defecto. 150 ms simula una conexión más lenta. Solo en la prueba de Chrome.",
    "CPU / network throttling (optional)": "Simulación opcional de las condiciones del usuario. La CPU es un factor; red en kbps y latencia en ms.",
    "Thresholds (ms)": "Límites de calidad: tiempos en ms y regresión en %. Vacío desactiva el umbral; superarlo hace fallar la serie.",
    "Total": "Tiempo total máximo en ms (en Chrome: navegación hasta el evento load, sin interacciones); 3000 avisa por encima de 3 s.",
    "TTFB": "Tiempo máximo hasta el primer byte en ms; 800 avisa por encima de 0,8 s.",
    "LCP": "Largest Contentful Paint máximo en ms; 2500 es el umbral recomendado de 2,5 s.",
    "Regression %": "Empeoramiento máximo de Total frente a la referencia, en %. Solo avisa si la diferencia en ms supera además el ruido de medición.",
    "Series to retain": "Número de series recientes que se conservan localmente, de 1 a 1000. Limita el tamaño de IndexedDB y de los artefactos.",
    "CSS selector": "Selector CSS del elemento en el que hacer clic, p. ej. button#cookie-accept. Debe apuntar al elemento interactivo.",
    "Timeout ms": "Espera del elemento en ms, p. ej. 3000. Con 0 se hace un único intento inmediato.",
    "Scroll X": "Posición horizontal de desplazamiento en px; normalmente 0.",
    "Scroll Y": "Posición vertical de destino en px; 500 desplaza 500 px desde arriba.",
  },
  pt: { "Profile name": "Nome local usado para salvar e comparar séries, p. ex. “Pré-produção · início · desktop”. Não é enviado para fora do navegador.", "URLs": "Um endereço http:// ou https:// completo por linha. Cada endereço recebe o número de execuções configurado.", "Engine": "Chrome / CWV renderiza a página inteira e coleta CWV e HAR. HTTP request (fetch) mede apenas a resposta HTTP, sem JS nem CWV. Execute o Lighthouse manualmente no DevTools.", "Runs": "Tentativas medidas após o aquecimento; padrão 21. Mais tentativas reduzem o efeito de valores isolados, mas alongam o teste.", "Aggregate": "Valor informado para a série. P50 e mediana são equivalentes; P75 significa que 75% foram tão rápidas ou mais; P90, 90%. Percentis altos mostram a cauda lenta.", "Disable cache": "Cada execução baixa os recursos sem o cache do Chrome. Ative para comparar deploys; desative apenas para testar visitas repetidas.", "Custom User-Agent": "Valor completo do cabeçalho, p. ex. Mozilla/5.0 (...). Vazio = Chrome padrão. Pode acionar uma variante móvel ou teste A/B no servidor.", "Blocked URL patterns": "Um padrão por linha, p. ex. *://www.googletagmanager.com/*. Bloqueie só o irrelevante; bloquear fontes ou APIs distorce o resultado.", "Interactions": "O INP exige clique, toque ou teclado. Adicione ao menos um clique; wait e scroll não geram INP. A aba de teste vem brevemente para o primeiro plano. As ações rodam em toda tentativa: evite passos com efeito permanente (enviar formulário, comprar).", "Interval between runs (ms)": "Pausa após cada execução em milissegundos; padrão 1500. Valor ≥ 0; 3000 reduz o risco de limite de requisições.", "Test timeout (ms)": "Duração máxima de um carregamento ou requisição em ms; mínimo 1000, padrão 30000.", "Warm-up runs": "Tentativas não medidas antes da série, de 0 a 10. Estabilizam a partida a frio e não entram na mediana ou no percentil.", "Viewport width": "Largura em pixels CSS; mínimo 100, padrão 1366. Móvel: p. ex. 390. Ajuste junto com a altura e o DPR.", "Viewport height": "Altura em pixels CSS; mínimo 100, padrão 768. Móvel: p. ex. 844.", "DPR scale": "Device Pixel Ratio, sem unidade. 1 para desktop; 2 para Retina e a maioria dos celulares, 3 para telas muito densas.", "Mobile mode": "Ativa a emulação móvel do Chrome. Desativado por padrão. Use com viewport 390×844 e DPR 2 ou 3.", "CPU ×": "Multiplicador de lentidão da CPU no Chrome (não é porcentagem). 1 = sem redução; 4 = JavaScript cerca de 4× mais lento. Inteiros a partir de 1.", "Download kbps": "Limite de download em kilobits por segundo. 0 = sem limite (padrão); 1600 kbps ≈ 1,6 Mb/s. Somente no teste do Chrome.", "Upload kbps": "Limite de upload em kilobits por segundo. 0 = sem limite (padrão). Somente no teste do Chrome.", "Latency ms": "Latência de rede artificial em milissegundos, padrão 0. 150 ms simula uma conexão mais lenta. Somente no teste do Chrome.", "CPU / network throttling (optional)": "Simulação opcional das condições do usuário. CPU é um multiplicador; rede em kbps e latência em ms.", "Thresholds (ms)": "Limites de qualidade: tempos em ms e regressão em %. Vazio desativa o limite; ultrapassar faz a série falhar.", "Total": "Tempo total máximo em ms (no Chrome: navegação até o evento load, sem interações); 3000 alerta acima de 3 s.", "TTFB": "Tempo máximo até o primeiro byte em ms; 800 alerta acima de 0,8 s.", "LCP": "Largest Contentful Paint máximo em ms; 2500 é o limite recomendado de 2,5 s.", "Regression %": "Piora máxima de Total em relação à referência, em %. Só alerta se a diferença em ms também superar o ruído de medição.", "Series to retain": "Número de séries recentes mantidas localmente, de 1 a 1000. Limita o tamanho do IndexedDB e dos artefatos.", "CSS selector": "Seletor CSS do elemento a clicar, p. ex. button#cookie-accept. Deve apontar para o elemento interativo.", "Timeout ms": "Espera pelo elemento em ms, p. ex. 3000. Com 0 é feita uma única tentativa imediata.", "Scroll X": "Posição horizontal de rolagem em px; normalmente 0.", "Scroll Y": "Posição vertical de destino em px; 500 rola 500 px a partir do topo." },
  ja: { "Profile name": "シリーズの保存と比較に使うローカル名（例:「ステージング · トップ · デスクトップ」）。ブラウザー外には送信されません。", "URLs": "1 行に 1 つ、http:// または https:// から始まる完全なアドレス。各アドレスが指定回数実行されます。", "Engine": "Chrome / CWV はページを完全に描画し、CWV と HAR を取得します。HTTP request (fetch) は HTTP 応答のみを測定し、JS と CWV はありません。Lighthouse は DevTools から手動で実行してください。", "Runs": "ウォームアップ後に測定する回数（既定 21）。多いほど外れ値の影響は減りますが、時間がかかります。", "Aggregate": "シリーズ全体の代表値。P50 は中央値と同じです。P75 は 75% の実行がその値以下、P90 は 90% です。高いパーセンタイルほど遅い側が分かります。", "Disable cache": "毎回 Chrome のキャッシュを使わずに読み込みます。デプロイの比較では有効にし、再訪問を調べる場合のみ無効にしてください。", "Custom User-Agent": "ヘッダーの完全な値（例: Mozilla/5.0 (...)）。空欄は Chrome の既定値。モバイル版やサーバー側の A/B テストが切り替わることがあります。", "Blocked URL patterns": "1 行に 1 パターン（例: *://www.googletagmanager.com/*）。無関係なものだけをブロックしてください。フォントや API を止めると結果が歪みます。", "Interactions": "INP にはクリック、タップ、キー操作が必要です。クリックを 1 つ以上追加してください（wait と scroll では発生しません）。テストタブは一時的に前面に出ます。操作は毎回実行されるため、送信や購入など影響が残る手順は避けてください。", "Interval between runs (ms)": "各実行後の待機時間（ミリ秒、既定 1500）。0 以上。3000 にするとレート制限の危険が減ります。", "Test timeout (ms)": "1 回の読み込みまたはリクエストの最長時間 (ms)。最小 1000、既定 30000。", "Warm-up runs": "シリーズ前の測定しない実行（0〜10）。コールドスタートを安定させ、中央値やパーセンタイルには含まれません。", "Viewport width": "CSS ピクセル単位の幅。最小 100、既定 1366。モバイル例: 390。高さと DPR と合わせて設定します。", "Viewport height": "CSS ピクセル単位の高さ。最小 100、既定 768。モバイル例: 844。", "DPR scale": "Device Pixel Ratio（単位なし）。デスクトップは 1、Retina や多くのスマートフォンは 2、高密度画面は 3。", "Mobile mode": "Chrome のモバイル端末エミュレーションを有効にします。既定は無効。390×844、DPR 2 または 3 と併用します。", "CPU ×": "Chrome の CPU 減速倍率（％ではありません）。1 は減速なし、4 で JavaScript が約 4 倍遅くなります。1 以上の整数。", "Download kbps": "下り速度の上限（kbps）。0 は無制限（既定）。1600 kbps ≈ 1.6 Mb/s。Chrome テストのみ。", "Upload kbps": "上り速度の上限（kbps）。0 は無制限（既定）。Chrome テストのみ。", "Latency ms": "人工的なネットワーク遅延（ミリ秒、既定 0）。150 ms で遅い回線を再現します。Chrome テストのみ。", "CPU / network throttling (optional)": "利用者環境の任意シミュレーション。CPU は倍率、回線は kbps、遅延は ms です。", "Thresholds (ms)": "品質の上限。時間は ms、性能低下は %。空欄は無効。超えるとシリーズは不合格になります。", "Total": "合計時間の上限 (ms)（Chrome では操作を除く load イベントまで）。3000 なら 3 秒超で警告します。", "TTFB": "最初の 1 バイトまでの上限 (ms)。800 なら 0.8 秒超で警告します。", "LCP": "Largest Contentful Paint の上限 (ms)。2500 は推奨値の 2.5 秒です。", "Regression %": "基準に対する Total の悪化の許容値 (%)。ms の差が測定誤差も超える場合にのみ警告します。", "Series to retain": "ローカルに保持する最新シリーズ数（1〜1000）。IndexedDB と保存ファイルの容量を抑えます。", "CSS selector": "クリックする要素の CSS セレクター（例: button#cookie-accept）。操作可能な要素そのものを指定してください。", "Timeout ms": "要素が現れるまでの待機時間 (ms)。例: 3000。0 は即時に 1 回だけ試します。", "Scroll X": "横スクロールの目標位置 (px)。通常は 0。", "Scroll Y": "縦スクロールの目標位置 (px)。500 は上から 500 px 移動します。" },
  it: { "Profile name": "Nome locale per salvare e confrontare le serie, es. “Pre-produzione · home · desktop”. Non viene inviato fuori dal browser.", "URLs": "Un indirizzo http:// o https:// completo per riga. Ogni indirizzo riceve il numero di esecuzioni impostato.", "Engine": "Chrome / CWV esegue il rendering completo e raccoglie CWV e HAR. HTTP request (fetch) misura solo la risposta HTTP, senza JS né CWV. Avvia Lighthouse a mano dai DevTools.", "Runs": "Tentativi misurati dopo il riscaldamento; predefinito 21. Più tentativi riducono l’effetto dei valori anomali ma allungano il test.", "Aggregate": "Valore riportato per la serie. P50 e mediana coincidono; P75 significa che il 75% è stato altrettanto veloce o più; P90 il 90%. I percentili alti mostrano la coda lenta.", "Disable cache": "Ogni esecuzione scarica le risorse senza la cache di Chrome. Attivalo per confrontare i deploy; disattivalo solo per testare visite ripetute.", "Custom User-Agent": "Valore completo dell’intestazione, es. Mozilla/5.0 (...). Vuoto = Chrome predefinito. Può attivare una variante mobile o un test A/B lato server.", "Blocked URL patterns": "Un pattern per riga, es. *://www.googletagmanager.com/*. Blocca solo ciò che è irrilevante; bloccare font o API falsa il risultato.", "Interactions": "INP richiede clic, tocco o tastiera. Aggiungi almeno un clic; wait e scroll non generano INP. La scheda di test passa brevemente in primo piano. Le azioni girano a ogni tentativo: evita passi con effetti permanenti (invio moduli, acquisti).", "Interval between runs (ms)": "Pausa dopo ogni esecuzione in millisecondi; predefinito 1500. Valore ≥ 0; 3000 riduce il rischio di limiti di richieste.", "Test timeout (ms)": "Durata massima di un caricamento o di una richiesta in ms; minimo 1000, predefinito 30000.", "Warm-up runs": "Tentativi non misurati prima della serie, da 0 a 10. Stabilizzano l’avvio a freddo e non entrano in mediana o percentile.", "Viewport width": "Larghezza in pixel CSS; minimo 100, predefinito 1366. Mobile: es. 390. Impostala insieme ad altezza e DPR.", "Viewport height": "Altezza in pixel CSS; minimo 100, predefinito 768. Mobile: es. 844.", "DPR scale": "Device Pixel Ratio, senza unità. 1 per desktop; 2 per Retina e la maggior parte dei telefoni, 3 per schermi molto densi.", "Mobile mode": "Attiva l’emulazione mobile di Chrome. Disattivata per impostazione predefinita. Usala con viewport 390×844 e DPR 2 o 3.", "CPU ×": "Fattore di rallentamento della CPU in Chrome (non una percentuale). 1 = nessuno; 4 = JavaScript circa 4× più lento. Interi da 1.", "Download kbps": "Limite di download in kilobit al secondo. 0 = nessun limite (predefinito); 1600 kbps ≈ 1,6 Mb/s. Solo test Chrome.", "Upload kbps": "Limite di upload in kilobit al secondo. 0 = nessun limite (predefinito). Solo test Chrome.", "Latency ms": "Latenza di rete artificiale in millisecondi, predefinita 0. 150 ms simula una connessione più lenta. Solo test Chrome.", "CPU / network throttling (optional)": "Simulazione facoltativa delle condizioni dell’utente. La CPU è un fattore; rete in kbps, latenza in ms.", "Thresholds (ms)": "Soglie di qualità: tempi in ms, regressione in %. Campo vuoto: soglia disattivata; superarla fa fallire la serie.", "Total": "Tempo totale massimo in ms (in Chrome: navigazione fino all’evento load, senza interazioni); 3000 avvisa oltre 3 s.", "TTFB": "Tempo massimo al primo byte in ms; 800 avvisa oltre 0,8 s.", "LCP": "Largest Contentful Paint massimo in ms; 2500 è la soglia consigliata di 2,5 s.", "Regression %": "Peggioramento massimo di Total rispetto al riferimento, in %. Avvisa solo se la differenza in ms supera anche il rumore di misura.", "Series to retain": "Numero di serie recenti conservate in locale, da 1 a 1000. Limita le dimensioni di IndexedDB e degli artefatti.", "CSS selector": "Selettore CSS dell’elemento da cliccare, es. button#cookie-accept. Deve puntare all’elemento interattivo.", "Timeout ms": "Attesa dell’elemento in ms, es. 3000. Con 0 viene fatto un solo tentativo immediato.", "Scroll X": "Posizione di scorrimento orizzontale in px; di solito 0.", "Scroll Y": "Posizione verticale di destinazione in px; 500 scorre di 500 px dall’alto." },
  tr: { "Profile name": "Serileri kaydedip karşılaştırmak için yerel ad, örn. “Ön üretim · ana sayfa · masaüstü”. Tarayıcı dışına gönderilmez.", "URLs": "Her satıra bir tam http:// veya https:// adresi. Her adres ayarlanan sayıda çalıştırılır.", "Engine": "Chrome / CWV sayfayı tam olarak işler, CWV ve HAR toplar. HTTP request (fetch) yalnızca HTTP yanıtını ölçer, JS ve CWV yoktur. Lighthouse’u DevTools’tan elle çalıştırın.", "Runs": "Isınmadan sonra ölçülen deneme sayısı; varsayılan 21. Daha çok deneme aykırı değerlerin etkisini azaltır ama testi uzatır.", "Aggregate": "Seri için bildirilen değer. P50 ile medyan aynıdır; P75, çalıştırmaların %75’inin bu kadar veya daha hızlı olduğu anlamına gelir; P90 için %90. Yüksek yüzdelikler yavaş kuyruğu gösterir.", "Disable cache": "Her çalıştırma kaynakları Chrome önbelleği olmadan indirir. Dağıtımları karşılaştırmak için açın; yalnızca tekrar ziyaretleri test ederken kapatın.", "Custom User-Agent": "Başlığın tam değeri, örn. Mozilla/5.0 (...). Boşsa varsayılan Chrome. Mobil sürümü veya sunucu tarafı A/B testini tetikleyebilir.", "Blocked URL patterns": "Her satıra bir kalıp, örn. *://www.googletagmanager.com/*. Yalnızca ilgisiz kaynakları engelleyin; yazı tipi veya API engellemek sonucu bozar.", "Interactions": "INP için tıklama, dokunma veya klavye gerekir. En az bir tıklama ekleyin; wait ve scroll INP üretmez. Test sekmesi kısa süre öne gelir. Eylemler her denemede çalışır: kalıcı etkisi olan adımlardan kaçının (form gönderme, satın alma).", "Interval between runs (ms)": "Her çalıştırmadan sonra milisaniye cinsinden bekleme; varsayılan 1500. Değer ≥ 0; 3000 istek sınırı riskini azaltır.", "Test timeout (ms)": "Tek bir yükleme veya isteğin en uzun süresi (ms); en az 1000, varsayılan 30000.", "Warm-up runs": "Seriden önce ölçülmeyen denemeler, 0–10. Soğuk başlangıcı dengeler, medyana veya yüzdeliğe katılmaz.", "Viewport width": "CSS pikseli cinsinden genişlik; en az 100, varsayılan 1366. Mobil örneği: 390. Yükseklik ve DPR ile birlikte ayarlayın.", "Viewport height": "CSS pikseli cinsinden yükseklik; en az 100, varsayılan 768. Mobil örneği: 844.", "DPR scale": "Device Pixel Ratio, birimsiz. Masaüstü için 1; Retina ve çoğu telefon için 2, çok yoğun ekranlar için 3.", "Mobile mode": "Chrome mobil cihaz öykünmesini açar. Varsayılan: kapalı. 390×844 görünüm ve DPR 2 veya 3 ile kullanın.", "CPU ×": "Chrome CPU yavaşlatma çarpanı (yüzde değil). 1 = yavaşlatma yok; 4 = JavaScript yaklaşık 4× yavaş. 1’den başlayan tam sayılar.", "Download kbps": "Saniyede kilobit cinsinden indirme sınırı. 0 = sınırsız (varsayılan); 1600 kbps ≈ 1,6 Mb/s. Yalnızca Chrome testi.", "Upload kbps": "Saniyede kilobit cinsinden yükleme sınırı. 0 = sınırsız (varsayılan). Yalnızca Chrome testi.", "Latency ms": "Milisaniye cinsinden yapay ağ gecikmesi, varsayılan 0. 150 ms daha yavaş bir bağlantıyı taklit eder. Yalnızca Chrome testi.", "CPU / network throttling (optional)": "Kullanıcı koşullarının isteğe bağlı taklidi. CPU bir çarpandır; ağ kbps, gecikme ms cinsindendir.", "Thresholds (ms)": "Kalite sınırları: süreler ms, gerileme %. Boş alan eşiği kapatır; aşılması seriyi başarısız yapar.", "Total": "En uzun toplam süre (ms) (Chrome’da: etkileşimler hariç load olayına kadar gezinme); 3000 ise 3 sn üzerinde uyarır.", "TTFB": "İlk bayta kadar en uzun süre (ms); 800 ise 0,8 sn üzerinde uyarır.", "LCP": "En büyük Largest Contentful Paint (ms); 2500 önerilen 2,5 sn eşiğidir.", "Regression %": "Referansa göre Total için izin verilen en büyük kötüleşme (%). Yalnızca ms farkı ölçüm gürültüsünü de aşarsa uyarır.", "Series to retain": "Yerel olarak saklanan en yeni seri sayısı, 1–1000. IndexedDB ve dosya boyutunu sınırlar.", "CSS selector": "Tıklanacak öğenin CSS seçicisi, örn. button#cookie-accept. Etkileşimli öğeyi göstermelidir.", "Timeout ms": "Öğe için bekleme süresi (ms), örn. 3000. 0 tek bir anlık deneme yapar.", "Scroll X": "Yatay kaydırma hedefi (px); genellikle 0.", "Scroll Y": "Dikey kaydırma hedefi (px); 500 üstten 500 px kaydırır." },
};

/** Hints are looked up by the visible label, so key each language's texts by its own labels. */
function fieldHintsFor(lang: Language): Record<string, string> {
  return Object.fromEntries(Object.entries(hintTexts[lang]).map(([id, hint]) => {
    const key = (Object.keys(copy.en) as (keyof typeof copy.en)[]).find(name => copy.en[name] === id);
    return [key ? copy[lang][key] : id, hint];
  }));
}

function RunSpread({
  runs,
  title,
  failed,
}: {
  runs: TestRun[];
  title: string;
  failed: string;
}) {
  const measured = runs.filter(
    (run): run is TestRun & { metrics: NonNullable<TestRun["metrics"]> } =>
      typeof run.metrics?.totalMs === "number",
  );
  if (!measured.length) return null;
  const max = Math.max(...measured.map((run) => run.metrics.totalMs), 1);
  return (
    <div className="run-spread" aria-label={title}>
      <small>{title}</small>
      {runs.map((run) =>
        run.metrics ? (
          <div className="spread-row" key={run.id}>
            <span>#{run.index}</span>
            <i
              style={{
                width: `${Math.max(3, (run.metrics.totalMs / max) * 100)}%`,
              }}
            />
            <b>{format(run.metrics.totalMs)}</b>
          </div>
        ) : (
          <div className="spread-row failed-run" key={run.id}>
            <span>#{run.index}</span>
            <b>{failed}</b>
          </div>
        ),
      )}
    </div>
  );
}

function ComparisonTable({
  baseline,
  current,
  baselineRuns = [],
  currentRuns = [],
  language,
}: {
  baseline?: Metrics;
  current?: Metrics;
  baselineRuns?: TestRun[];
  currentRuns?: TestRun[];
  language: Language;
}) {
  const labels =
    tr(language, {
      en: ["Metric", "Before", "After", "Difference"],
      pl: ["Wskaźnik", "Przed", "Po", "Różnica"],
      de: ["Metrik", "Vorher", "Nachher", "Differenz"],
      fr: ["Métrique", "Avant", "Après", "Différence"],
      es: ["Métrica", "Antes", "Después", "Diferencia"],
  pt: ["Métrica", "Antes", "Depois", "Diferença"],
  ja: ["指標", "前", "後", "差"],
  it: ["Metrica", "Prima", "Dopo", "Differenza"],
  tr: ["Metrik", "Önce", "Sonra", "Fark"],
    });
  return (
    <div
      className="comparison-table"
      tabIndex={0}
      role="region"
      aria-label={
        tr(language, { en: "Result comparison", pl: "Porównanie wyników", de: "Ergebnisvergleich", fr: "Comparaison des résultats", es: "Comparación de resultados", pt: "Comparação de resultados", ja: "結果の比較", it: "Confronto dei risultati", tr: "Sonuç karşılaştırması" })
      }
    >
      <table>
        <thead>
          <tr>
            {labels.map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparedMetrics.map(({ key, label }) => {
            const before = metricValue(baseline, key);
            const after = metricValue(current, key);
            const samples = (runs: TestRun[]) =>
              runs.flatMap((run) => {
                const value = run.error ? undefined : metricValue(run.metrics, key);
                return typeof value === "number" ? [value] : [];
              });
            const tolerance = noiseTolerance(key, samples(baselineRuns), samples(currentRuns), before);
            const tone = comparisonTone(after, before, tolerance);
            const quality =
              key === "postTtfbMs" ? "" : qualityClass(key, after);
            return (
              <tr key={key}>
                <th>{label}</th>
                <td>{formatMetric(key, before)}</td>
                <td className={quality}>{formatMetric(key, after)}</td>
                <td
                  className={tone ? `comparison-${tone}` : ""}
                  title={
                    tone === "unchanged"
                      ? tr(language, { en: "Within measurement noise", pl: "W granicach szumu pomiaru", de: "Im Messrauschen", fr: "Dans le bruit de mesure", es: "Dentro del ruido de medición", pt: "Dentro do ruído de medição", ja: "測定誤差の範囲内", it: "Entro il rumore di misura", tr: "Ölçüm gürültüsü içinde" })
                      : undefined
                  }
                >
                  {formatDifference(key, after, before)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>
        {tr(language, { en: "Value colour: green — good, amber — needs improvement, red — poor (CWV thresholds). Difference colour: green — improvement, red — regression, none — within run-to-run noise.", pl: "Kolor wartości: zielony — dobry, bursztynowy — wymaga poprawy, czerwony — słaby (progi CWV). Kolor różnicy: zielony — poprawa, czerwony — regresja, bez koloru — w granicach rozrzutu runów.", de: "Wertfarbe: Grün – gut, Gelb – verbesserungsbedürftig, Rot – schlecht (CWV-Grenzwerte). Differenzfarbe: Grün – Verbesserung, Rot – Regression, ohne – innerhalb der Streuung zwischen Läufen.", fr: "Couleur des valeurs : vert — bon, ambre — à améliorer, rouge — médiocre (seuils CWV). Couleur des différences : vert — amélioration, rouge — régression, aucune — dans la variation entre exécutions.", es: "Color del valor: verde, bueno; ámbar, mejorable; rojo, deficiente (umbrales CWV). Color de la diferencia: verde, mejora; rojo, regresión; sin color, dentro de la variación entre ejecuciones.", pt: "Cor do valor: verde — bom, âmbar — precisa melhorar, vermelho — ruim (limites CWV). Cor da diferença: verde — melhoria, vermelho — regressão, sem cor — dentro da variação entre execuções.", ja: "値の色: 緑＝良好、黄＝改善が必要、赤＝不良（CWV のしきい値）。差の色: 緑＝改善、赤＝低下、無色＝実行ごとのばらつきの範囲内。", it: "Colore del valore: verde — buono, ambra — da migliorare, rosso — scarso (soglie CWV). Colore della differenza: verde — miglioramento, rosso — regressione, nessuno — entro la variazione tra esecuzioni.", tr: "Değer rengi: yeşil — iyi, kehribar — geliştirilmeli, kırmızı — zayıf (CWV eşikleri). Fark rengi: yeşil — iyileşme, kırmızı — gerileme, renksiz — çalıştırmalar arası sapma içinde." })}
      </small>
    </div>
  );
}

function App() {
  const [lang, setLang] = useState<Language>(() => detectLanguage(chrome.i18n.getUILanguage()));
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const t = copy[lang];
  const fieldHints = fieldHintsFor(lang);
  const changeLang = (value: Language) => {
    setLang(value);
    // Scheduled runs have no panel to ask.
    void chrome.storage.local.set({ language: value });
  };
  const [profiles, setProfiles] = useState<TestProfile[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [profile, setProfile] = useState<TestProfile>(() => newProfile(lang));
  const [tab, setTab] = useState<"profile" | "results" | "smoke">("profile");
  const [kind, setKind] = useState<SeriesKind>("before");
  const [label, setLabel] = useState("");
  const [debug, setDebug] = useState(false);
  const [debugLog, setDebugLog] = useState<
    { at: string; level: "info" | "error"; message: string }[]
  >([]);
  const [pickerStatus, setPickerStatus] = useState<"active" | "cancelled" | "">(
    "",
  );
  const [historyFilter, setHistoryFilter] = useState("");
  const [historyProfileId, setHistoryProfileId] = useState("all");
  const [historyKind, setHistoryKind] = useState<SeriesKind | "all">("all");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historySort, setHistorySort] = useState<"newest" | "oldest">("newest");
  const [trendMetric, setTrendMetric] = useState<HistoryMetric>("totalMs");
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);
  const [retentionInput, setRetentionInput] = useState("50");
  const [retentionError, setRetentionError] = useState("");
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [exportMetrics, setExportMetrics] = useState<HistoryMetric[]>([
    ...historyMetrics,
  ]);
  const [referenceId, setReferenceId] = useState("");
  const [suites, setSuites] = useState<SmokeSuite[]>([]);
  const [smokeRuns, setSmokeRuns] = useState<SmokeRun[]>([]);
  const [flowSuiteId, setFlowSuiteId] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const [runError, setRunError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [pickError, setPickError] = useState("");
  const [importError, setImportError] = useState("");
  const [checks, setChecks] = useState<{ selector: string; found: boolean }[]>([]);
  const baselines = useMemo(() => compatibleBaselines(series, profile), [series, profile]);
  const reload = async () => {
    setSuites(await db.smokeSuites.list());
    setSmokeRuns(await db.smokeRuns.list());
    setProfiles(
      (await db.profiles.list()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    );
    setSeries(
      (await db.series.list()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  };
  useDbChanged(() => reload());
  useEffect(() => {
    // Suites can be added in the Smoke tab, so refresh when coming back.
    void db.smokeSuites.list().then(setSuites);
  }, [tab]);
  useEffect(() => {
    void reload();
    void preferredLanguage().then(language => {
      setLang(language);
      setProfile(current => (current.urls.length ? current : { ...current, name: newProfile(language).name }));
    });
    chrome.storage.local
      .get({ retention: 50, deployQualityDisclaimerAccepted: false })
      .then((value) => {
        const savedRetention = Number(value.retention);
        setRetentionInput(
          Number.isInteger(savedRetention) && savedRetention >= 1 && savedRetention <= 1000
            ? String(savedRetention)
            : "50",
        );
        setDisclaimerAccepted(value.deployQualityDisclaimerAccepted);
      });
  }, []);
  useEffect(() => {
    const listener = (message: { type?: string; selector?: string }) => {
      if (message.type === "selector-picked" && message.selector) {
        setProfile((current) => ({
          ...current,
          actions: [
            ...current.actions,
            { type: "click", selector: message.selector!, timeoutMs: 3000 },
          ],
          updatedAt: new Date().toISOString(),
        }));
        setPickerStatus("");
      }
      if (message.type === "selector-picker-cancelled")
        setPickerStatus("cancelled");
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);
  useEffect(() => {
    const setup = (icon: HTMLSpanElement, hint: string) => {
      const place = () => placeTooltip(icon);
      icon.dataset.tooltip = hint;
      icon.setAttribute("aria-label", hint);
      icon.onmouseenter = place;
      icon.onfocus = place;
    };
    const decorate = () => {
      document.querySelectorAll("label").forEach((label) => {
        const control = label.querySelector(
          "input, textarea, select",
        ) as HTMLElement | null;
        const key = Array.from(label.childNodes)
          .filter(
            (node) =>
              !(
                node instanceof HTMLElement &&
                node.classList.contains("field-help")
              ),
          )
          .map((node) => node.textContent)
          .join("")
          .trim();
        if (control) {
          let icon = label.querySelector(
            ":scope > .field-help",
          ) as HTMLSpanElement | null;
          const hint =
            fieldHints[key] ?? icon?.dataset.tooltip ?? control.title ?? key;
          control.title = hint;
          if (!icon) {
            icon = document.createElement("span");
            icon.className = "field-help";
            icon.textContent = "?";
            icon.tabIndex = 0;
            label.append(icon);
          }
          setup(icon, hint);
        }
      });
      document.querySelectorAll("input[aria-label]").forEach((control) => {
        const key = control.getAttribute("aria-label") ?? "";
        const hint = fieldHints[key] ?? (control as HTMLElement).title ?? key;
        (control as HTMLElement).title = hint;
        let icon = control.nextElementSibling?.classList.contains("field-help")
          ? (control.nextElementSibling as HTMLSpanElement)
          : null;
        if (!icon) {
          icon = document.createElement("span");
          icon.className = "field-help inline-field-help";
          icon.textContent = "?";
          icon.tabIndex = 0;
          control.insertAdjacentElement("afterend", icon);
        }
        setup(icon, hint);
      });
    };
    decorate();
    const observer = new MutationObserver(decorate);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [tab, lang, disclaimerAccepted]);
  const patch = (change: Partial<TestProfile>) =>
    setProfile((current) => ({
      ...current,
      ...change,
      updatedAt: new Date().toISOString(),
    }));
  const job = useJob((message) => {
    const { log, finished } = message;
    if (debug && log)
      setDebugLog((current) => [
        ...current.slice(-79),
        { at: new Date().toLocaleTimeString(lang), ...log },
      ]);
    if (finished) {
      if (finished.error) toast(finished.error, { tone: "error" });
      if (finished.seriesId) setTab("results");
      void reload();
    }
  });
  const running = Boolean(job);
  const errors = submitted ? profileErrors(profile, lang) : {};
  const save = async () => {
    await db.profiles.put(profile);
    await reload();
    toast(tr(lang, { en: "Profile saved.", pl: "Profil zapisany.", de: "Profil gespeichert.", fr: "Profil enregistré.", es: "Perfil guardado.", pt: "Perfil salvo.", ja: "プロファイルを保存しました。", it: "Profilo salvato.", tr: "Profil kaydedildi." }));
  };
  const estimate = useMemo(() => {
    const measured = series.find((item) => item.profileId === profile.id && item.profileSnapshot.engine === profile.engine)
      ?.runs.filter((run) => run.metrics && !run.error);
    const average = measured?.length ? measured.reduce((sum, run) => sum + run.durationMs, 0) / measured.length : undefined;
    return estimateMs(
      { type: "series", profile, kind, label: "", lang, suite: kind === "custom" ? undefined : suites.find((item) => item.id === flowSuiteId) },
      undefined,
      average,
    );
  }, [series, profile, kind, lang, suites, flowSuiteId]);
  const chooseProfile = (item: TestProfile) => {
    setProfile(completeProfile(item));
    setTab("profile");
  };
  const run = async () => {
    setSubmitted(true);
    setRunError("");
    if (Object.keys(profileErrors(profile, lang)).length) {
      setRunError(tr(lang, { en: "Fix the fields marked above.", pl: "Popraw pola oznaczone powyżej.", de: "Korrigiere die oben markierten Felder.", fr: "Corrigez les champs signalés ci-dessus.", es: "Corrige los campos marcados arriba.", pt: "Corrija os campos marcados acima.", ja: "上で示された項目を修正してください。", it: "Correggi i campi evidenziati sopra.", tr: "Yukarıda işaretli alanları düzeltin." }));
      return;
    }
    const response = await startJob({
      type: "series",
      profile: { ...profile, debugMode: debug },
      kind,
      label: label || (kind === "before" ? t.before : kind === "after" ? t.after : "Test"),
      referenceId: referenceId || undefined,
      suite: kind === "custom" ? undefined : suites.find((item) => item.id === flowSuiteId),
      lang,
    });
    if (!response.ok) setRunError(jobError(response.error, lang));
  };
  const addAction = (action: Action) =>
    patch({ actions: [...profile.actions, action] });
  const pickElement = async () => {
    const response = (await chrome.runtime.sendMessage({
      type: "start-selector-picker",
    })) as { ok: boolean; error?: string };
    if (!response.ok) {
      setPickError(tr(lang, { en: "Could not start picking: no accessible web page tab.", pl: response.error ?? "", de: "Auswahl nicht möglich: kein zugänglicher Webseiten-Tab.", fr: "Impossible de lancer la sélection : aucun onglet web accessible.", es: "No se pudo iniciar la selección: no hay una pestaña web accesible.", pt: "Não foi possível iniciar a seleção: nenhuma aba de página acessível.", ja: "選択を開始できません。アクセスできるウェブページのタブがありません。", it: "Impossibile avviare la selezione: nessuna scheda web accessibile.", tr: "Seçim başlatılamadı: erişilebilir bir web sayfası sekmesi yok." }));
      return;
    }
    setPickError("");
    setPickerStatus("active");
  };
  const useCurrentUrl = async () => {
    const response = (await chrome.runtime.sendMessage({
      type: "use-current-url",
    })) as { ok: boolean; url?: string; error?: string };
    if (!response.ok || !response.url) {
      setUrlError(tr(lang, { en: "The current tab has no http:// or https:// address.", pl: response.error ?? "", de: "Der aktuelle Tab hat keine http://- oder https://-Adresse.", fr: "L’onglet actuel n’a pas d’adresse http:// ou https://.", es: "La pestaña actual no tiene una dirección http:// o https://.", pt: "A aba atual não tem um endereço http:// ou https://.", ja: "現在のタブに http:// または https:// のアドレスがありません。", it: "La scheda corrente non ha un indirizzo http:// o https://.", tr: "Geçerli sekmenin http:// veya https:// adresi yok." }));
      return;
    }
    setUrlError("");
    patch({
      urls: profile.urls.includes(response.url)
        ? profile.urls
        : [...profile.urls, response.url],
    });
  };
  const validateActions = async () => {
    const selectors = profile.actions
      .filter(
        (action): action is Extract<Action, { type: "click" }> =>
          action.type === "click",
      )
      .map((action) => action.selector);
    setChecks([]);
    setPickError("");
    if (!selectors.length) {
      setPickError(tr(lang, { en: "No selectors to validate — add a click step.", pl: "Brak selektorów do sprawdzenia — dodaj krok click.", de: "Keine Selektoren zu prüfen – füge einen Klickschritt hinzu.", fr: "Aucun sélecteur à vérifier — ajoutez une étape de clic.", es: "No hay selectores que validar: añade un paso de clic.", pt: "Não há seletores para validar — adicione um passo de clique.", ja: "確認するセレクターがありません。クリック手順を追加してください。", it: "Nessun selettore da verificare: aggiungi un passo di clic.", tr: "Doğrulanacak seçici yok — bir tıklama adımı ekleyin." }));
      return;
    }
    const result = (await chrome.runtime.sendMessage({
      type: "validate-actions",
      selectors,
    })) as {
      ok: boolean;
      error?: string;
      checks?: { selector: string; found: boolean }[];
    };
    if (result.ok) setChecks(result.checks ?? []);
    else setPickError(result.error ?? "Error");
  };
  const importProfile = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as TestProfile;
      const imported = completeProfile({
        ...newProfile(lang),
        ...parsed,
        id: crypto.randomUUID(),
        name: `${parsed.name} (import)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setProfile(imported);
      setImportError("");
    } catch {
      setImportError(tr(lang, { en: "Invalid profile JSON file.", pl: "Nieprawidłowy plik profilu JSON.", de: "Ungültige Profil-JSON-Datei.", fr: "Fichier JSON de profil non valide.", es: "Archivo JSON de perfil no válido.", pt: "Arquivo JSON de perfil inválido.", ja: "プロファイルの JSON ファイルが無効です。", it: "File JSON del profilo non valido.", tr: "Geçersiz profil JSON dosyası." }));
    }
  };
  const duplicateProfile = () => {
    const now = new Date().toISOString();
    setProfile({
      ...profile,
      id: crypto.randomUUID(),
      name: `${profile.name} (copy)`,
      createdAt: now,
      updatedAt: now,
    });
  };
  const deleteProfile = async (item: TestProfile) => {
    const blank = newProfile(lang);
    if (item.id === profile.id) setProfile(blank);
    await removeWithUndo(
      lang,
      tr(lang, { en: `Profile “${item.name}” deleted.`, pl: `Usunięto profil „${item.name}”.`, de: `Profil „${item.name}“ gelöscht.`, fr: `Profil « ${item.name} » supprimé.`, es: `Perfil «${item.name}» eliminado.`, pt: `Perfil “${item.name}” excluído.`, ja: `プロファイル「${item.name}」を削除しました。`, it: `Profilo “${item.name}” eliminato.`, tr: `“${item.name}” profili silindi.` }),
      () => db.profiles.delete(item.id),
      async () => {
        await db.profiles.put(item);
        setProfile((current) => (current.id === blank.id ? completeProfile(item) : current));
      },
    );
  };
  const invalidHistoryRange = Boolean(historyFrom && historyTo && historyFrom > historyTo);
  const visibleSeries = useMemo(
    () =>
      series
        .filter((item) => {
          const matchesText = `${item.label} ${item.profileName} ${item.kind} ${seriesUrls(item).join(" ")}`
            .toLocaleLowerCase()
            .includes(historyFilter.toLocaleLowerCase());
          const itemDate = dateKey(item.createdAt);
          return (
            matchesText &&
            (historyProfileId === "all" || item.profileId === historyProfileId) &&
            (historyKind === "all" || item.kind === historyKind) &&
            !invalidHistoryRange &&
            (!historyFrom || itemDate >= historyFrom) &&
            (!historyTo || itemDate <= historyTo)
          );
        })
        .sort((left, right) =>
          historySort === "newest"
            ? right.createdAt.localeCompare(left.createdAt)
            : left.createdAt.localeCompare(right.createdAt),
        ),
    [series, historyFilter, historyProfileId, historyKind, historyFrom, historyTo, historySort, invalidHistoryRange],
  );
  const historyProfiles = useMemo(
    () =>
      [...new Map(series.map((item) => [item.profileId, item.profileName])).entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((left, right) => left.name.localeCompare(right.name)),
    [series],
  );
  const selectedComparison = comparisonIds
    .map((id) => series.find((item) => item.id === id))
    .filter((item): item is Series => Boolean(item));
  const trendSeries = [...visibleSeries]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .filter((item) => typeof historyValue(item, trendMetric) === "number");
  const trendMax = Math.max(...trendSeries.map((item) => historyValue(item, trendMetric) ?? 0), 1);
  const toggleComparison = (id: string) => {
    setComparisonIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return current.length < 2 ? [...current, id] : [current[1], id];
    });
  };
  const clearHistoryFilters = () => {
    setHistoryFilter("");
    setHistoryProfileId("all");
    setHistoryKind("all");
    setHistoryFrom("");
    setHistoryTo("");
    setHistorySort("newest");
  };
  const retention = Number(retentionInput);
  const validRetention =
    Number.isInteger(retention) && retention >= 1 && retention <= 1000;
  const retentionRemovalCount = validRetention
    ? Math.max(0, series.length - retention)
    : 0;
  const applyRetention = async () => {
    if (!validRetention) {
      setRetentionError(
        tr(lang, { en: "Enter a whole number from 1 to 1000. No results were deleted.", pl: "Podaj pełną liczbę od 1 do 1000. Wyniki nie zostały usunięte.", de: "Gib eine ganze Zahl von 1 bis 1000 ein. Es wurden keine Ergebnisse gelöscht.", fr: "Saisissez un entier de 1 à 1000. Aucun résultat n’a été supprimé.", es: "Introduce un número entero entre 1 y 1000. No se eliminó ningún resultado.", pt: "Digite um número inteiro de 1 a 1000. Nenhum resultado foi excluído.", ja: "1〜1000 の整数を入力してください。結果は削除されていません。", it: "Inserisci un intero da 1 a 1000. Nessun risultato è stato eliminato.", tr: "1 ile 1000 arasında bir tam sayı girin. Hiçbir sonuç silinmedi." }),
      );
      return;
    }
    try {
      await chrome.storage.local.set({ retention });
      const removed = await db.series.prune(retention);
      setRetentionError("");
      toast(tr(lang, { en: `Retention applied. Series deleted: ${removed}.`, pl: `Retencja zastosowana. Usunięte serie: ${removed}.`, de: `Aufbewahrung angewendet. Gelöschte Serien: ${removed}.`, fr: `Rétention appliquée. Séries supprimées : ${removed}.`, es: `Retención aplicada. Series eliminadas: ${removed}.`, pt: `Retenção aplicada. Séries excluídas: ${removed}.`, ja: `保持数を適用しました。削除したシリーズ: ${removed}。`, it: `Conservazione applicata. Serie eliminate: ${removed}.`, tr: `Saklama sınırı uygulandı. Silinen seri sayısı: ${removed}.` }));
      await reload();
    } catch (error) {
      setRetentionError(
        tr(lang, { en: `Could not apply retention: ${String(error)}`, pl: `Nie udało się zastosować retencji: ${String(error)}`, de: `Aufbewahrung konnte nicht angewendet werden: ${String(error)}`, fr: `Impossible d’appliquer la rétention : ${String(error)}`, es: `No se pudo aplicar la retención: ${String(error)}`, pt: `Não foi possível aplicar a retenção: ${String(error)}`, ja: `保持数を適用できませんでした: ${String(error)}`, it: `Impossibile applicare la conservazione: ${String(error)}`, tr: `Saklama sınırı uygulanamadı: ${String(error)}` }),
      );
    }
  };
  const toggleExportMetric = (metric: HistoryMetric) =>
    setExportMetrics((current) =>
      current.includes(metric)
        ? current.filter((item) => item !== metric)
        : [...current, metric],
    );
  if (!disclaimerAccepted)
    return (
      <main className="disclaimer">
        <section>
          <select
            aria-label="Language"
            value={lang}
            onChange={(event) => changeLang(event.target.value as Language)}
          >
            {languages.map(code => <option key={code} value={code}>{code.toUpperCase()}</option>)}
          </select>
          <img src="/assets/icon-128.png" alt="" />
          <h1>Deploy Quality Lab</h1>
          <p>{t.disclaimerIntro}</p>
          <p>{t.disclaimerWarning}</p>
          <label className="check">
            <input
              type="checkbox"
              onChange={(event) => {
                if (event.target.checked) {
                  chrome.storage.local.set({
                    deployQualityDisclaimerAccepted: true,
                  });
                  setDisclaimerAccepted(true);
                }
              }}
            />
            {t.disclaimerAccept}
          </label>
        </section>
      </main>
    );
  return (
    <main>
      <header className="app-header">
        <a className="brand-link" href="https://ion301.com" target="_blank" rel="noopener noreferrer">
          <img src={logoOnDark} alt="ion301" />
        </a>
        <div className="app-title">
          <b>Deploy Quality Lab</b>
          <small>local performance & smoke tests</small>
        </div>
        <div className="header-actions">
          <button
            title={t.detached}
            onClick={() =>
              void chrome.runtime.sendMessage({ type: "open-detached-window" })
            }
          >
            ↗
          </button>
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => changeLang(e.target.value as Language)}
          >
            {languages.map(code => <option key={code} value={code}>{code.toUpperCase()}</option>)}
          </select>
        </div>
      </header>
      <div className="workspace">
        <nav>
          <small>{tr(lang, { en: "WORKSPACE", pl: "OBSZAR ROBOCZY", de: "ARBEITSBEREICH", fr: "ESPACE DE TRAVAIL", es: "ESPACIO DE TRABAJO", pt: "ÁREA DE TRABALHO", ja: "ワークスペース", it: "AREA DI LAVORO", tr: "ÇALIŞMA ALANI" })}</small>
          <button
            className={tab === "profile" ? "active" : ""}
            onClick={() => setTab("profile")}
          >
            ▣ {t.profiles}
          </button>
          <button
            className={tab === "results" ? "active" : ""}
            onClick={() => setTab("results")}
          >
            ▤ {t.results} <em>{series.length}</em>
          </button>
          <button
            className={tab === "smoke" ? "active" : ""}
            onClick={() => setTab("smoke")}
          >
            ⚡ Smoke
          </button>
        </nav>
        {tab === "smoke" ? (
          <SmokePanelV2 lang={lang} />
        ) : tab === "profile" ? (
          <section className="content">
            <div className="card">
            <label>
              {t.profileName}
              <HelpIcon hint={fieldHints[t.profileName]} />
              <input
                value={profile.name}
                aria-invalid={Boolean(errors.name)}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <FieldError message={errors.name} />
            <label>
              {t.url}
              <HelpIcon hint={fieldHints[t.url]} />
              <textarea
                value={profile.urls.join("\n")}
                onChange={(e) => patch({ urls: parseLines(e.target.value) })}
                placeholder="https://test.example.com"
                aria-invalid={Boolean(errors.urls)}
              />
            </label>
            <FieldError message={errors.urls} />
            <div className="url-actions">
              <button
                onClick={() => void useCurrentUrl()}
                title={
                  tr(lang, { en: "Add the active http(s) tab URL.", pl: "Dodaj adres aktywnej karty http(s).", de: "URL des aktiven http(s)-Tabs hinzufügen.", fr: "Ajouter l’URL de l’onglet http(s) actif.", es: "Añadir la URL de la pestaña http(s) activa.", pt: "Adicionar a URL da aba http(s) ativa.", ja: "アクティブな http(s) タブの URL を追加します。", it: "Aggiungi l’URL della scheda http(s) attiva.", tr: "Etkin http(s) sekmesinin URL’sini ekle." })
                }
              >
                ⌁ {tr(lang, { en: "Use current page", pl: "Użyj bieżącej strony", de: "Aktuelle Seite verwenden", fr: "Utiliser la page actuelle", es: "Usar la página actual", pt: "Usar página atual", ja: "現在のページを使う", it: "Usa la pagina corrente", tr: "Geçerli sayfayı kullan" })}
              </button>
            </div>
            <FieldError message={urlError} />
            <div className="grid">
              <label>
                {t.engine}
                <HelpIcon hint={fieldHints[t.engine]} />
                <select
                  value={profile.engine}
                  onChange={(e) => patch({ engine: e.target.value as Engine })}
                >
                  <option value="browser">Chrome / CWV</option>
                  <option value="fetch">HTTP request (fetch)</option>
                </select>
              </label>
              <label>
                {t.runs}
                <HelpIcon hint={fieldHints[t.runs]} />
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={profile.runs}
                  onChange={(e) =>
                    patch({ runs: Math.max(1, Number(e.target.value)) })
                  }
                  aria-invalid={Boolean(errors.runs)}
                />
              </label>
              <label>
                {t.aggregate}
                <HelpIcon hint={fieldHints[t.aggregate]} />
                <select
                  value={profile.aggregate}
                  onChange={(e) =>
                    patch({
                      aggregate: e.target.value as TestProfile["aggregate"],
                    })
                  }
                >
                  <option value="p50">P50</option>
                  <option value="median">Mediana</option>
                  <option value="p75">P75</option>
                  <option value="p90">P90</option>
                </select>
              </label>
            </div>
            <FieldError message={errors.runs} />
            <label className="check">
              {t.cache}
              <HelpIcon hint={fieldHints[t.cache]} />
              <input
                type="checkbox"
                checked={profile.disableCache}
                onChange={(e) => patch({ disableCache: e.target.checked })}
              />
            </label>
            </div>
            <fieldset>
              <legend>{t.throttling}</legend>
              <div className="grid">
                <label>
                  CPU ×<HelpIcon hint={fieldHints["CPU ×"]} />
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={profile.cpuSlowdown ?? 1}
                    onChange={(e) =>
                      patch({
                        cpuSlowdown: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </label>
                <label>
                  Download kbps
                  <HelpIcon hint={fieldHints["Download kbps"]} />
                  <input
                    type="number"
                    min="0"
                    value={profile.network?.downloadKbps ?? 0}
                    onChange={(e) =>
                      patch({
                        network: {
                          downloadKbps: Math.max(
                            0,
                            Number(e.target.value) || 0,
                          ),
                          uploadKbps: profile.network?.uploadKbps ?? 0,
                          latencyMs: profile.network?.latencyMs || 0,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.upload}
                  <HelpIcon hint={fieldHints[t.upload]} />
                  <input
                    type="number"
                    min="0"
                    value={profile.network?.uploadKbps ?? 0}
                    onChange={(e) =>
                      patch({
                        network: {
                          downloadKbps: profile.network?.downloadKbps ?? 0,
                          uploadKbps: Math.max(0, Number(e.target.value) || 0),
                          latencyMs: profile.network?.latencyMs || 0,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  Latency ms
                  <HelpIcon hint={fieldHints["Latency ms"]} />
                  <input
                    type="number"
                    min="0"
                    value={profile.network?.latencyMs ?? 0}
                    onChange={(e) =>
                      patch({
                        network: {
                          downloadKbps: profile.network?.downloadKbps ?? 0,
                          uploadKbps: profile.network?.uploadKbps ?? 0,
                          latencyMs: Number(e.target.value) || 0,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.warmups}
                  <HelpIcon hint={fieldHints[t.warmups]} />
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={profile.warmupRuns}
                    onChange={(e) =>
                      patch({ warmupRuns: Math.max(0, Number(e.target.value)) })
                    }
                  />
                </label>
                <label>
                  {t.viewportWidth}
                  <HelpIcon hint={fieldHints[t.viewportWidth]} />
                  <input
                    type="number"
                    min="100"
                    value={profile.viewport?.width ?? defaultViewport.width}
                    onChange={(e) =>
                      patch({
                        viewport: {
                          width:
                            Number(e.target.value) || defaultViewport.width,
                          height:
                            profile.viewport?.height || defaultViewport.height,
                          deviceScaleFactor:
                            profile.viewport?.deviceScaleFactor ||
                            defaultViewport.deviceScaleFactor,
                          mobile:
                            profile.viewport?.mobile || defaultViewport.mobile,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.viewportHeight}
                  <HelpIcon hint={fieldHints[t.viewportHeight]} />
                  <input
                    type="number"
                    min="100"
                    value={profile.viewport?.height ?? defaultViewport.height}
                    onChange={(e) =>
                      patch({
                        viewport: {
                          width:
                            profile.viewport?.width || defaultViewport.width,
                          height:
                            Number(e.target.value) || defaultViewport.height,
                          deviceScaleFactor:
                            profile.viewport?.deviceScaleFactor ||
                            defaultViewport.deviceScaleFactor,
                          mobile:
                            profile.viewport?.mobile || defaultViewport.mobile,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.dpr}
                  <HelpIcon hint={fieldHints[t.dpr]} />
                  <input
                    type="number"
                    min="1"
                    step="0.25"
                    value={
                      profile.viewport?.deviceScaleFactor ??
                      defaultViewport.deviceScaleFactor
                    }
                    onChange={(e) =>
                      patch({
                        viewport: {
                          width:
                            profile.viewport?.width || defaultViewport.width,
                          height:
                            profile.viewport?.height || defaultViewport.height,
                          deviceScaleFactor:
                            Number(e.target.value) ||
                            defaultViewport.deviceScaleFactor,
                          mobile:
                            profile.viewport?.mobile || defaultViewport.mobile,
                        },
                      })
                    }
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={profile.viewport?.mobile ?? false}
                    onChange={(e) =>
                      patch({
                        viewport: {
                          width:
                            profile.viewport?.width || defaultViewport.width,
                          height:
                            profile.viewport?.height || defaultViewport.height,
                          deviceScaleFactor:
                            profile.viewport?.deviceScaleFactor ||
                            defaultViewport.deviceScaleFactor,
                          mobile: e.target.checked,
                        },
                      })
                    }
                  />
                  {t.mobile}
                  <HelpIcon hint={fieldHints[t.mobile]} />
                </label>
                <label>
                  {t.interval}
                  <HelpIcon hint={fieldHints[t.interval]} />
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={profile.runIntervalMs ?? 1500}
                    onChange={(e) =>
                      patch({
                        runIntervalMs: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </label>
                <label>
                  {t.requestTimeout}
                  <HelpIcon hint={fieldHints[t.requestTimeout]} />
                  <input
                    type="number"
                    min="1000"
                    step="1000"
                    value={profile.requestTimeoutMs ?? 30000}
                    onChange={(e) =>
                      patch({
                        requestTimeoutMs: Math.max(
                          1000,
                          Number(e.target.value) || 1000,
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <FieldError message={errors.interval} />
              <FieldError message={errors.timeout} />
            </fieldset>
            <div className="card">
            <label>
              {t.ua}
              <HelpIcon hint={fieldHints[t.ua]} />
              <input
                value={profile.userAgent ?? ""}
                placeholder={
                  tr(lang, { en: "Default Chrome", pl: "Domyślny Chrome", de: "Chrome-Standard", fr: "Chrome par défaut", es: "Chrome predeterminado", pt: "Chrome padrão", ja: "Chrome の既定", it: "Chrome predefinito", tr: "Varsayılan Chrome" })
                }
                onChange={(e) =>
                  patch({ userAgent: e.target.value || undefined })
                }
              />
            </label>
            <label>
              {t.blocks}
              <HelpIcon hint={fieldHints[t.blocks]} />
              <textarea
                value={profile.blockedPatterns.join("\n")}
                onChange={(e) =>
                  patch({ blockedPatterns: parseLines(e.target.value) })
                }
                placeholder={
                  tr(lang, { en: "No blocks (default)", pl: "Brak blokad (domyślnie)", de: "Keine Blockierungen (Standard)", fr: "Aucun blocage (par défaut)", es: "Sin bloqueos (predeterminado)", pt: "Sem bloqueios (padrão)", ja: "ブロックなし（既定）", it: "Nessun blocco (predefinito)", tr: "Engel yok (varsayılan)" })
                }
              />
            </label>
            </div>
            <fieldset>
              <legend>{t.thresholds}</legend>
              <div className="grid">
                <label>
                  {t.metricTotal}
                  <HelpIcon hint={fieldHints[t.metricTotal]} />
                  <input
                    type="number"
                    value={profile.thresholds.totalMs ?? ""}
                    placeholder={tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivado", pt: "desativado", ja: "無効", it: "disattivata", tr: "kapalı" })}
                    onChange={(e) =>
                      patch({
                        thresholds: {
                          ...profile.thresholds,
                          totalMs: Number(e.target.value) || undefined,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.metricTtfb}
                  <HelpIcon hint={fieldHints[t.metricTtfb]} />
                  <input
                    type="number"
                    value={profile.thresholds.ttfbMs ?? ""}
                    placeholder={tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivado", pt: "desativado", ja: "無効", it: "disattivata", tr: "kapalı" })}
                    onChange={(e) =>
                      patch({
                        thresholds: {
                          ...profile.thresholds,
                          ttfbMs: Number(e.target.value) || undefined,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.metricLcp}
                  <HelpIcon hint={fieldHints[t.metricLcp]} />
                  <input
                    type="number"
                    value={profile.thresholds.lcpMs ?? ""}
                    placeholder={tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivado", pt: "desativado", ja: "無効", it: "disattivata", tr: "kapalı" })}
                    onChange={(e) =>
                      patch({
                        thresholds: {
                          ...profile.thresholds,
                          lcpMs: Number(e.target.value) || undefined,
                        },
                      })
                    }
                  />
                </label>
                <label>
                  {t.regression}
                  <HelpIcon hint={fieldHints[t.regression]} />
                  <input
                    type="number"
                    min="0"
                    value={profile.thresholds.regressionPercent ?? ""}
                    placeholder={tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivado", pt: "desativado", ja: "無効", it: "disattivata", tr: "kapalı" })}
                    onChange={(e) =>
                      patch({
                        thresholds: {
                          ...profile.thresholds,
                          regressionPercent:
                            Number(e.target.value) || undefined,
                        },
                      })
                    }
                  />
                </label>
              </div>
            </fieldset>
            <fieldset>
              <legend>
                {t.actions}
                <HelpIcon hint={fieldHints[t.actions]} />
              </legend>
              {profile.actions.map((action, index) => (
                <div className="action" key={index}>
                  {action.type === "click" ? (
                    <>
                      <span>click</span>
                      <input
                        aria-label={t.selector}
                        value={action.selector}
                        onChange={(e) =>
                          patch({
                            actions: profile.actions.map((item, i) =>
                              i === index
                                ? { ...action, selector: e.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={t.timeout}
                        type="number"
                        min="0"
                        value={action.timeoutMs}
                        onChange={(e) =>
                          patch({
                            actions: profile.actions.map((item, i) =>
                              i === index
                                ? {
                                    ...action,
                                    timeoutMs: Number(e.target.value) || 0,
                                  }
                                : item,
                            ),
                          })
                        }
                      />
                    </>
                  ) : action.type === "wait" ? (
                    <>
                      <span>wait</span>
                      <input
                        aria-label={t.timeout}
                        type="number"
                        value={action.durationMs}
                        onChange={(e) =>
                          patch({
                            actions: profile.actions.map((item, i) =>
                              i === index
                                ? {
                                    ...action,
                                    durationMs: Number(e.target.value) || 0,
                                  }
                                : item,
                            ),
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <span>scroll</span>
                      <input
                        aria-label={t.scrollX}
                        type="number"
                        value={action.x}
                        onChange={(e) =>
                          patch({
                            actions: profile.actions.map((item, i) =>
                              i === index
                                ? { ...action, x: Number(e.target.value) || 0 }
                                : item,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={t.scrollY}
                        type="number"
                        value={action.y}
                        onChange={(e) =>
                          patch({
                            actions: profile.actions.map((item, i) =>
                              i === index
                                ? { ...action, y: Number(e.target.value) || 0 }
                                : item,
                            ),
                          })
                        }
                      />
                    </>
                  )}
                  <button
                    onClick={() =>
                      patch({
                        actions: profile.actions.filter((_, i) => i !== index),
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="button-row">
                <button onClick={() => void pickElement()}>
                  {t.pickElement}
                </button>
                <button
                  onClick={() =>
                    addAction({
                      type: "click",
                      selector: "button#cookie-accept",
                      timeoutMs: 3000,
                    })
                  }
                >
                  + click
                </button>
                <button
                  onClick={() => addAction({ type: "wait", durationMs: 1000 })}
                >
                  + wait
                </button>
                <button
                  onClick={() => addAction({ type: "scroll", x: 0, y: 500 })}
                >
                  + scroll
                </button>
                <button onClick={() => void validateActions()}>
                  {t.validateActions}
                </button>
              </div>
              <FieldError message={errors.actions || pickError} />
              {checks.length > 0 && (
                <ul className="selector-checks" role="status">
                  {checks.map((check) => (
                    <li className={check.found ? "success" : "failure"} key={check.selector}>
                      {check.found ? "✓" : "×"} {check.selector}
                    </li>
                  ))}
                </ul>
              )}
              {pickerStatus && (
                <small>
                  {pickerStatus === "active"
                    ? t.pickerActive
                    : t.pickerCancelled}
                </small>
              )}
            </fieldset>
            <div className="button-row">
              <button className="secondary" onClick={save}>
                {t.save}
              </button>
              <button onClick={duplicateProfile}>{t.duplicate}</button>
              <button
                onClick={() =>
                  download(
                    JSON.stringify(profile, null, 2),
                    `${profile.name}.json`,
                    "application/json",
                  )
                }
              >
                {t.exportJson}
              </button>
              <button onClick={() => importRef.current?.click()}>
                {t.importJson}
              </button>
              <input
                ref={importRef}
                hidden
                type="file"
                accept="application/json"
                onChange={(e) => void importProfile(e.target.files?.[0])}
              />
            </div>
            <FieldError message={importError} />
            <div className="run-box">
              <label>
                {tr(lang, { en: "Series type", pl: "Rodzaj serii", de: "Serientyp", fr: "Type de série", es: "Tipo de serie", pt: "Tipo de série", ja: "シリーズの種類", it: "Tipo di serie", tr: "Seri türü" })}
                <select
                  title={tr(lang, { en: "“Before change” creates the reference; “After change” is compared with it.", pl: "„Przed zmianą” tworzy referencję; „Po zmianie” porównuje z nią wynik.", de: "„Vor der Änderung“ erstellt die Referenz; „Nach der Änderung“ wird damit verglichen.", fr: "« Avant » crée la référence ; « Après » lui est comparé.", es: "«Antes del cambio» crea la referencia; «Después del cambio» se compara con ella.", pt: "“Antes da mudança” cria a referência; “Depois da mudança” é comparada com ela.", ja: "「変更前」が基準になり、「変更後」はそれと比較されます。", it: "“Prima della modifica” crea il riferimento; “Dopo la modifica” viene confrontata con esso.", tr: "“Değişiklikten önce” referansı oluşturur; “Değişiklikten sonra” onunla karşılaştırılır." })}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as SeriesKind)}
                >
                  <option value="before">{t.before}</option>
                  <option value="after">{t.after}</option>
                  <option value="custom">{t.custom}</option>
                </select>
              </label>
              {kind === "after" && (
                <label>
                  {tr(lang, { en: "Compare with", pl: "Porównaj z", de: "Vergleichen mit", fr: "Comparer avec", es: "Comparar con", pt: "Comparar com", ja: "比較対象", it: "Confronta con", tr: "Şununla karşılaştır" })}
                  <select
                    title={tr(lang, { en: "A “before” series measured under the same conditions.", pl: "Seria „przed” o tym samym kontekście pomiaru.", de: "Eine unter gleichen Bedingungen gemessene „Vorher“-Serie.", fr: "Une série « avant » mesurée dans les mêmes conditions.", es: "Una serie «antes» medida en las mismas condiciones.", pt: "Uma série “antes” medida nas mesmas condições.", ja: "同じ条件で測定した「変更前」シリーズ。", it: "Una serie “prima” misurata nelle stesse condizioni.", tr: "Aynı koşullarda ölçülmüş bir “önce” serisi." })}
                    value={referenceId}
                    onChange={(e) => setReferenceId(e.target.value)}
                  >
                    <option value="">{t.latestBaseline}</option>
                    {baselines.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} · {new Date(s.createdAt).toLocaleString(lang)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "after" && (() => {
                const used = baselines.find((item) => !referenceId || item.id === referenceId);
                return (
                  <p className={used ? "run-note" : "run-note run-warning"}>
                    {used
                      ? `${tr(lang, { en: "Compared with", pl: "Porównanie z", de: "Verglichen mit", fr: "Comparé à", es: "Comparado con", pt: "Comparado com", ja: "比較先", it: "Confrontato con", tr: "Karşılaştırılan" })}: ${used.label} · ${formatSeriesDate(used.createdAt, lang)}`
                      : tr(lang, { en: "No compatible “before” series for this profile.", pl: "Brak zgodnej serii „przed” dla tego profilu.", de: "Keine passende „Vorher“-Serie für dieses Profil.", fr: "Aucune série « avant » compatible pour ce profil.", es: "No hay una serie «antes» compatible para este perfil.", pt: "Nenhuma série “antes” compatível para este perfil.", ja: "このプロファイルに対応する「変更前」シリーズがありません。", it: "Nessuna serie “prima” compatibile per questo profilo.", tr: "Bu profil için uyumlu “önce” serisi yok." })}
                  </p>
                );
              })()}
              {kind !== "custom" && (
                <label>
                  {tr(lang, { en: "Smoke after measuring", pl: "Smoke po pomiarze", de: "Smoke nach der Messung", fr: "Smoke après la mesure", es: "Smoke tras la medición", pt: "Smoke após a medição", ja: "測定後のスモークテスト", it: "Smoke dopo la misurazione", tr: "Ölçümden sonra smoke" })}
                  <select
                    title={tr(lang, { en: "Optional smoke suite run after the measurements; its result is part of the verdict.", pl: "Opcjonalny suite smoke uruchamiany po pomiarach; jego wynik wchodzi do werdyktu.", de: "Optionale Smoke-Suite nach den Messungen; ihr Ergebnis fließt in die Bewertung ein.", fr: "Suite smoke facultative lancée après les mesures ; son résultat compte dans le verdict.", es: "Suite smoke opcional tras las mediciones; su resultado forma parte del veredicto.", pt: "Suíte smoke opcional executada após as medições; o resultado entra no veredito.", ja: "測定後に実行する任意のスモークスイート。結果は判定に含まれます。", it: "Suite smoke facoltativa eseguita dopo le misure; il risultato rientra nell’esito.", tr: "Ölçümlerden sonra çalışan isteğe bağlı smoke paketi; sonucu genel sonuca katılır." })}
                    value={flowSuiteId}
                    onChange={(e) => setFlowSuiteId(e.target.value)}
                  >
                    <option value="">{tr(lang, { en: "No smoke tests", pl: "Bez smoke testów", de: "Keine Smoke-Tests", fr: "Aucun test smoke", es: "Sin pruebas smoke", pt: "Sem testes smoke", ja: "スモークテストなし", it: "Nessun test smoke", tr: "Smoke testi yok" })}</option>
                    {suites.map((item) => (
                      <option key={item.id} value={item.id}>Smoke: {item.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "custom" && (
                <label>
                  {t.label}
                  <input
                    title={tr(lang, { en: "Series name shown in history.", pl: "Nazwa serii widoczna w historii.", de: "Name der Serie im Verlauf.", fr: "Nom de la série affiché dans l’historique.", es: "Nombre de la serie en el historial.", pt: "Nome da série exibido no histórico.", ja: "履歴に表示されるシリーズ名。", it: "Nome della serie mostrato nella cronologia.", tr: "Geçmişte gösterilen seri adı." })}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </label>
              )}
              {job ? (
                <JobProgress job={job} lang={lang} />
              ) : (
                profile.urls.length > 0 && (
                  <p className="run-note">
                    {tr(lang, { en: "Estimated time: about", pl: "Szacowany czas: ok.", de: "Geschätzte Dauer: etwa", fr: "Durée estimée : environ", es: "Duración estimada: aprox.", pt: "Tempo estimado: cerca de", ja: "推定時間: 約", it: "Durata stimata: circa", tr: "Tahmini süre: yaklaşık" })} {formatDuration(estimate)}.
                    {profile.engine === "browser" && (
                      <span className="run-warning">
                        {" "}
                        {tr(lang, { en: "The test tab opens in the foreground and takes focus — do not switch tabs until the test ends.", pl: "Karta testowa otworzy się na pierwszym planie i będzie zabierać fokus — nie przełączaj kart do końca testu.", de: "Der Test-Tab öffnet sich im Vordergrund und übernimmt den Fokus – wechsle bis zum Testende nicht den Tab.", fr: "L’onglet de test s’ouvre au premier plan et prend le focus — ne changez pas d’onglet avant la fin du test.", es: "La pestaña de prueba se abre en primer plano y toma el foco: no cambies de pestaña hasta que termine.", pt: "A aba de teste abre em primeiro plano e assume o foco — não troque de aba até o teste terminar.", ja: "テストタブは前面で開いてフォーカスを取ります。終了までタブを切り替えないでください。", it: "La scheda di test si apre in primo piano e prende il focus: non cambiare scheda fino alla fine.", tr: "Test sekmesi ön planda açılır ve odağı alır — test bitene kadar sekme değiştirmeyin." })}
                      </span>
                    )}
                  </p>
                )
              )}
              <button
                className="primary"
                disabled={running || !profile.urls.length}
                onClick={run}
              >
                {running ? t.running : t.run}
              </button>
              {running && (
                <button
                  className="danger"
                  disabled={job?.stopRequested}
                  onClick={() => void stopJob()}
                >
                  {t.stop}
                </button>
              )}
              <FieldError message={runError} />
            </div>
            {profiles.length > 0 && (
              <details>
                <summary>{t.savedProfiles}</summary>
                {profiles.map((item) => (
                  <div
                    key={item.id}
                    style={{ display: "flex", alignItems: "center" }}
                  >
                    <button
                      className="profile-link"
                      onClick={() => chooseProfile(item)}
                    >
                      {item.name}
                    </button>
                    <button
                      aria-label={t.delete}
                      style={{
                        border: 0,
                        background: "none",
                        color: "#b42318",
                      }}
                      onClick={() => void deleteProfile(item)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </details>
            )}
          </section>
        ) : (
          <section className="content">
            <fieldset className="history-controls">
              <legend>{t.historyFilters}</legend>
              <label className="history-search">
                {t.filter}
                <HelpIcon hint={tr(lang, { en: "Searches the profile name, label, series type, and tested URLs. Works together with the remaining filters.", pl: "Przeszukuje nazwę profilu, etykietę, typ serii i testowane adresy URL. Działa razem z pozostałymi filtrami.", de: "Durchsucht Profilname, Bezeichnung, Serientyp und getestete URLs. Wirkt zusammen mit den übrigen Filtern.", fr: "Recherche dans le nom du profil, le libellé, le type de série et les URL testées. Se combine avec les autres filtres.", es: "Busca en el nombre del perfil, la etiqueta, el tipo de serie y las URL probadas. Se combina con los demás filtros.", pt: "Busca no nome do perfil, rótulo, tipo de série e URLs testadas. Funciona junto com os outros filtros.", ja: "プロファイル名、ラベル、シリーズの種類、テストした URL を検索します。他のフィルターと併用できます。", it: "Cerca in nome del profilo, etichetta, tipo di serie e URL testati. Funziona insieme agli altri filtri.", tr: "Profil adı, etiket, seri türü ve test edilen URL’lerde arar. Diğer filtrelerle birlikte çalışır." })} />
                <input
                  className="history-filter"
                  placeholder={t.filter}
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                />
              </label>
              <div className="history-filter-grid">
                <label>
                  {t.profiles}
                  <HelpIcon hint={tr(lang, { en: "Limits history to series saved for this profile, including profiles that were later deleted.", pl: "Zawęża historię do serii zapisanych dla wybranego profilu, także gdy sam profil został już usunięty.", de: "Beschränkt den Verlauf auf Serien dieses Profils, auch wenn das Profil später gelöscht wurde.", fr: "Limite l’historique aux séries de ce profil, y compris les profils supprimés depuis.", es: "Limita el historial a las series de este perfil, incluidos perfiles eliminados después.", pt: "Limita o histórico às séries deste perfil, inclusive de perfis excluídos depois.", ja: "このプロファイルのシリーズに絞り込みます（後で削除したプロファイルも含む）。", it: "Limita la cronologia alle serie di questo profilo, anche se eliminato in seguito.", tr: "Geçmişi bu profilin serileriyle sınırlar; sonradan silinen profiller dahil." })} />
                  <select
                    value={historyProfileId}
                    onChange={(e) => setHistoryProfileId(e.target.value)}
                  >
                    <option value="all">{t.allProfiles}</option>
                    {historyProfiles.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.results}
                  <HelpIcon hint={tr(lang, { en: "Filters the series marker: before change, after change, or custom label.", pl: "Filtruje oznaczenie serii: przed zmianą, po zmianie lub własna etykieta.", de: "Filtert nach Serienmarkierung: vor der Änderung, nach der Änderung oder eigene Bezeichnung.", fr: "Filtre selon le repère de la série : avant, après ou libellé personnalisé.", es: "Filtra por la marca de la serie: antes, después o etiqueta propia.", pt: "Filtra pela marca da série: antes, depois ou rótulo personalizado.", ja: "シリーズの区分（変更前、変更後、カスタムラベル）で絞り込みます。", it: "Filtra per contrassegno della serie: prima, dopo o etichetta personalizzata.", tr: "Seri işaretine göre filtreler: önce, sonra veya özel etiket." })} />
                  <select
                    value={historyKind}
                    onChange={(e) => setHistoryKind(e.target.value as SeriesKind | "all")}
                  >
                    <option value="all">{t.allKinds}</option>
                    <option value="before">{t.before}</option>
                    <option value="after">{t.after}</option>
                    <option value="custom">{t.custom}</option>
                  </select>
                </label>
                <label>
                  {t.fromDate}
                  <HelpIcon hint={tr(lang, { en: "Includes series run on this day or later, using the browser's local date.", pl: "Uwzględnia serie uruchomione tego dnia lub później, według lokalnej daty przeglądarki.", de: "Serien ab diesem Tag, nach dem lokalen Datum des Browsers.", fr: "Inclut les séries de ce jour ou ultérieures, selon la date locale du navigateur.", es: "Incluye las series de este día o posteriores, según la fecha local del navegador.", pt: "Inclui séries deste dia ou posteriores, pela data local do navegador.", ja: "ブラウザーの現地日付で、この日以降のシリーズを含めます。", it: "Include le serie di questo giorno o successive, secondo la data locale del browser.", tr: "Tarayıcının yerel tarihine göre bu gün ve sonrasındaki serileri içerir." })} />
                  <input type="date" value={historyFrom} max={historyTo || undefined} onChange={(e) => setHistoryFrom(e.target.value)} />
                </label>
                <label>
                  {t.toDate}
                  <HelpIcon hint={tr(lang, { en: "Includes series run on this day or earlier, using the browser's local date.", pl: "Uwzględnia serie uruchomione tego dnia lub wcześniej, według lokalnej daty przeglądarki.", de: "Serien bis zu diesem Tag, nach dem lokalen Datum des Browsers.", fr: "Inclut les séries de ce jour ou antérieures, selon la date locale du navigateur.", es: "Incluye las series de este día o anteriores, según la fecha local del navegador.", pt: "Inclui séries deste dia ou anteriores, pela data local do navegador.", ja: "ブラウザーの現地日付で、この日以前のシリーズを含めます。", it: "Include le serie di questo giorno o precedenti, secondo la data locale del browser.", tr: "Tarayıcının yerel tarihine göre bu gün ve öncesindeki serileri içerir." })} />
                  <input type="date" value={historyTo} min={historyFrom || undefined} onChange={(e) => setHistoryTo(e.target.value)} />
                </label>
                <label>
                  {t.sort}
                  <HelpIcon hint={tr(lang, { en: "Changes only the order of cards and the currently visible-series export.", pl: "Zmienia wyłącznie kolejność kart i eksportu aktualnie widocznych serii.", de: "Ändert nur die Reihenfolge der Karten und des Exports der sichtbaren Serien.", fr: "Modifie uniquement l’ordre des cartes et de l’export des séries visibles.", es: "Solo cambia el orden de las tarjetas y de la exportación de las series visibles.", pt: "Altera apenas a ordem dos cartões e da exportação das séries visíveis.", ja: "カードと表示中シリーズの書き出し順だけを変更します。", it: "Cambia solo l’ordine delle schede e dell’esportazione delle serie visibili.", tr: "Yalnızca kartların ve görünen serilerin dışa aktarma sırasını değiştirir." })} />
                  <select
                    value={historySort}
                    onChange={(e) => setHistorySort(e.target.value as "newest" | "oldest")}
                  >
                    <option value="newest">{t.newestFirst}</option>
                    <option value="oldest">{t.oldestFirst}</option>
                  </select>
                </label>
              </div>
              <div className="button-row">
                <button onClick={clearHistoryFilters}>{t.clearFilters}</button>
                <small>{t.visibleSeries}: {visibleSeries.length}/{series.length}</small>
              </div>
              {invalidHistoryRange && <p className="history-filter-error">{t.invalidDateRange}</p>}
            </fieldset>
            {trendSeries.length > 1 && (
              <section className="history-trend" aria-label={t.historyTrend}>
                {new Set(trendSeries.map(seriesMetricsVersion)).size > 1 && <p className="comparison-warning">{metricsVersionWarning(lang)}</p>}
                <div>
                  <strong>{t.historyTrend}</strong>
                  <label>
                    {t.trendMetric}
                    <HelpIcon hint={tr(lang, { en: "The chart shows the currently visible series over time. Bar height is relative to the largest visible value.", pl: "Wykres pokazuje kolejne, aktualnie widoczne serie w czasie. Wysokość słupka jest względna wobec największej widocznej wartości.", de: "Das Diagramm zeigt die sichtbaren Serien im Zeitverlauf. Die Balkenhöhe ist relativ zum größten sichtbaren Wert.", fr: "Le graphique montre les séries visibles dans le temps. La hauteur des barres est relative à la plus grande valeur visible.", es: "El gráfico muestra las series visibles a lo largo del tiempo. La altura de las barras es relativa al mayor valor visible.", pt: "O gráfico mostra as séries visíveis ao longo do tempo. A altura das barras é relativa ao maior valor visível.", ja: "表示中のシリーズを時系列で示します。棒の高さは表示中の最大値に対する比率です。", it: "Il grafico mostra le serie visibili nel tempo. L’altezza delle barre è relativa al valore visibile più alto.", tr: "Grafik görünen serileri zaman içinde gösterir. Çubuk yüksekliği en büyük görünen değere göredir." })} />
                    <select value={trendMetric} onChange={(e) => setTrendMetric(e.target.value as HistoryMetric)}>
                      {historyMetrics.map((metric) => <option key={metric} value={metric}>{metricNames[metric]}</option>)}
                    </select>
                  </label>
                </div>
                <div className="trend-bars">
                  {trendSeries.map((item) => {
                    const value = historyValue(item, trendMetric)!;
                    return <div className="trend-bar" key={item.id} title={`${item.label} · ${formatSeriesDate(item.createdAt, lang)} · ${formatHistoryValue(trendMetric, value)}`}>
                      <i style={{ height: `${Math.max(4, (value / trendMax) * 100)}%` }} />
                      <small>{formatSeriesDate(item.createdAt, lang)}</small>
                    </div>;
                  })}
                </div>
              </section>
            )}
            <section className="comparison-workbench" aria-label={t.compareSelection}>
              <div className="comparison-workbench-title">
                <strong>{t.compareSelection}</strong>
                {comparisonIds.length > 0 && <button onClick={() => setComparisonIds([])}>{t.clearComparison}</button>}
              </div>
              {selectedComparison.length === 0 ? (
                <small>{t.comparePick}</small>
              ) : selectedComparison.length === 1 ? (
                <small>{t.compareFirst}</small>
              ) : (
                <>
                  <div className="comparison-series-labels">
                    <span>{t.before}: <b>{selectedComparison[0].label}</b><small>{formatSeriesDate(selectedComparison[0].createdAt, lang)}</small></span>
                    <span>{t.after}: <b>{selectedComparison[1].label}</b><small>{formatSeriesDate(selectedComparison[1].createdAt, lang)}</small></span>
                  </div>
                  {sameComparisonContext(selectedComparison[0], selectedComparison[1]) ? (
                    <VerdictBanner series={selectedComparison[1]} reference={selectedComparison[0]} language={lang} />
                  ) : (
                    <ContextWarning left={selectedComparison[0]} right={selectedComparison[1]} language={lang} />
                  )}
                  {sameComparisonContext(selectedComparison[0], selectedComparison[1]) && pageResults(selectedComparison[1]).map(page => {
                    const before = pageResults(selectedComparison[0]).find(candidate => candidate.url === page.url);
                    return <div key={page.url}><strong>{page.url}</strong><small>{tr(lang, { en: "Successful attempts before / after", pl: "Udane próby przed / po", de: "Erfolgreiche Versuche vorher / nachher", fr: "Essais réussis avant / après", es: "Intentos correctos antes / después", pt: "Tentativas bem-sucedidas antes / depois", ja: "成功した試行 前 / 後", it: "Tentativi riusciti prima / dopo", tr: "Başarılı denemeler önce / sonra" })}: {before?.successful ?? 0}/{before?.expected ?? 0} · {page.successful}/{page.expected}</small>{!before?.successful || !page.successful ? <p className="comparison-warning">{tr(lang, { en: "No successful attempts — comparison unavailable.", pl: "Brak udanych prób — porównanie niedostępne.", de: "Keine erfolgreichen Versuche – Vergleich nicht verfügbar.", fr: "Aucun essai réussi — comparaison indisponible.", es: "Sin intentos correctos: comparación no disponible.", pt: "Nenhuma tentativa bem-sucedida — comparação indisponível.", ja: "成功した試行がないため比較できません。", it: "Nessun tentativo riuscito: confronto non disponibile.", tr: "Başarılı deneme yok — karşılaştırma yapılamıyor." })}</p> : <ComparisonTable baseline={before.summary} current={page.summary} baselineRuns={before.runs} currentRuns={page.runs} language={lang} />}</div>;
                  })}
                </>
              )}
            </section>
            {series.length === 0 ? (
              <p>{t.noResults}</p>
            ) : (
              visibleSeries.map((item) => {
                const reference = item.referenceSeriesId
                  ? series.find(
                      (candidate) => candidate.id === item.referenceSeriesId,
                    )
                  : undefined;
                const smokeRun = smokeRuns.find((candidate) => candidate.id === item.smokeRunId);
                const verdict = item.kind === "after" || item.smokeExpected
                  ? combinedVerdict(item, reference, smokeRun, lang)
                  : undefined;
                return (
                  <article className="result" key={item.id}>
                    <div>
                      <div className="result-heading">
                        <strong>{item.label}</strong>
                        <span className={`series-kind series-kind-${item.kind}`}>
                          {item.kind === "before" ? t.before : item.kind === "after" ? t.after : t.custom}
                        </span>
                      </div>
                      <small>
                        {item.profileName} · {formatSeriesDate(item.createdAt, lang)}
                      </small>
                      <small className="series-context">
                        {t.urls}: {seriesUrls(item).join(", ") || "—"} · {t.engine}: {item.profileSnapshot.engine === "browser" ? "Chrome / CWV" : "HTTP request (fetch)"} · {counted(item.runs.length, "run", lang)} · {item.aggregate.toUpperCase()}
                      </small>
                      <details className="series-configuration">
                        <summary>{t.configuration}</summary>
                        <small>
                          {item.profileSnapshot.disableCache ? t.cache : t.cacheEnabled} · {item.profileSnapshot.viewport?.width ?? "—"}×{item.profileSnapshot.viewport?.height ?? "—"} · CPU ×{item.profileSnapshot.cpuSlowdown ?? 1} · {item.profileSnapshot.runIntervalMs ?? 1500} ms
                        </small>
                      </details>
                    </div>
                    {reference && !sameComparisonContext(reference, item) && <ContextWarning left={reference} right={item} language={lang} />}
                    {seriesMetricsVersion(item) < metricsVersionFor(item.profileSnapshot.engine) && <p className="comparison-warning">{tr(lang, { en: "Legacy metric version: this series is not comparable with new measurements.", pl: "Starsza wersja metryk: tej serii nie można porównywać z nowymi pomiarami.", de: "Alte Metrikversion: Diese Serie ist nicht mit neuen Messungen vergleichbar.", fr: "Ancienne version des métriques : série non comparable aux nouvelles mesures.", es: "Versión antigua de métricas: esta serie no es comparable con mediciones nuevas.", pt: "Versão antiga das métricas: esta série não é comparável com medições novas.", ja: "旧指標バージョンのため、このシリーズは新しい測定と比較できません。", it: "Versione delle metriche superata: serie non confrontabile con le nuove misure.", tr: "Eski metrik sürümü: bu seri yeni ölçümlerle karşılaştırılamaz." })}</p>}
                    <VerdictBanner series={item} reference={reference} smokeRun={smokeRun} language={lang}>
                      {verdict && <small>{tr(lang, { en: "Combined result", pl: "Wynik łączny", de: "Gesamtergebnis", fr: "Résultat global", es: "Resultado global", pt: "Resultado geral", ja: "総合結果", it: "Risultato complessivo", tr: "Genel sonuç" })}: {verdictLabel[lang][verdict.status]}</small>}
                      {[...new Set([
                        ...(verdict ?? combinedVerdict(item, reference, smokeRun, lang)).reasons,
                        ...item.thresholdFailures.filter((text) => /zatrzymana|przerwana|stopped|interrupted|gestoppt|unterbrochen|arrêtée|interrompue|detenida|interrumpida|interrompida|interrotta|durduruldu|kesildi|停止|中断/.test(text)),
                      ])].map((reason) => <small key={reason}>{reason}</small>)}
                      {smokeRun && (
                        <details>
                          <summary>
                            Smoke: {smokeRun.results.filter((result) => result.status === "passed").length}/{smokeRun.suiteSnapshot.cases.length}
                          </summary>
                          {smokeRun.results.flatMap((result) => result.failures.map((failure) => (
                            <p key={`${result.id}-${failure}`}>{result.caseName}: {failure}</p>
                          )))}
                        </details>
                      )}
                    </VerdictBanner>
                    {pageResults(item).map(page => <div key={page.url}><strong>{page.url}</strong><small>{tr(lang, { en: "Successful attempts", pl: "Udane próby", de: "Erfolgreiche Versuche", fr: "Essais réussis", es: "Intentos correctos", pt: "Tentativas bem-sucedidas", ja: "成功した試行", it: "Tentativi riusciti", tr: "Başarılı denemeler" })}: {page.successful}/{page.expected} · {page.successful < page.expected ? (tr(lang, { en: "Partial / failed series", pl: "Seria częściowa / nieudana", de: "Unvollständige / fehlgeschlagene Serie", fr: "Série partielle / en échec", es: "Serie parcial / fallida", pt: "Série parcial / com falha", ja: "部分 / 失敗シリーズ", it: "Serie parziale / fallita", tr: "Kısmi / başarısız seri" })) : "OK"}</small><ComparisonTable baseline={reference && sameComparisonContext(reference, item) ? pageResults(reference).find(before => before.url === page.url)?.summary : undefined} current={page.summary} baselineRuns={reference ? pageResults(reference).find(before => before.url === page.url)?.runs : undefined} currentRuns={page.runs} language={lang} /></div>)}
                    {pageResults(item).map(page => <div key={page.url}><small>{page.url}</small><RunSpread runs={page.runs} title={t.spread} failed={t.failed} /></div>)}
                    <details>
                      <summary>
                        {t.runDetails}:{" "}
                        {item.runs.filter((run) => run.metrics).length}/
                        {item.runs.length}
                      </summary>
                      <table>
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>URL</th>
                            <th>{t.metricTotal}</th>
                            <th>{t.metricTtfb}</th>
                            <th>{t.error}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.runs.map((run) => (
                            <tr key={run.id}>
                              <td>{run.index}</td>
                              <td title={run.url}>{run.url}</td>
                              <td>{format(run.metrics?.totalMs)}</td>
                              <td>{format(run.metrics?.ttfbMs)}</td>
                              <td>{run.error ?? "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                    <div className="button-row">
                      <button
                        className={comparisonIds.includes(item.id) ? "selected-comparison" : ""}
                        onClick={() => toggleComparison(item.id)}
                        aria-pressed={comparisonIds.includes(item.id)}
                      >
                        {comparisonIds.includes(item.id) ? "✓ " : ""}{t.selectForCompare}
                      </button>
                      <button
                        onClick={async () => {
                          const report = ticketReport({
                            series: item,
                            reference,
                            smokeRun,
                            previousSmokeRun: smokeRun && previousRun(smokeRuns, smokeRun),
                            lang,
                          });
                          try {
                            await navigator.clipboard.writeText(report);
                            setCopiedId(item.id);
                            reportSuccess();
                          } catch {
                            reportFailure();
                            download(report, `${item.label.replace(/[\\/:*?"<>|]+/g, "-")}.md`, "text/markdown");
                          }
                        }}
                      >
                        {copiedId === item.id
                          ? tr(lang, { en: "✓ Copied", pl: "✓ Skopiowano", de: "✓ Kopiert", fr: "✓ Copié", es: "✓ Copiado", pt: "✓ Copiado", ja: "✓ コピーしました", it: "✓ Copiato", tr: "✓ Kopyalandı" })
                          : tr(lang, { en: "Ticket report", pl: "Raport do ticketu", de: "Ticket-Bericht", fr: "Rapport pour ticket", es: "Informe para ticket", pt: "Relatório para ticket", ja: "チケット用レポート", it: "Report per ticket", tr: "Talep raporu" })}
                      </button>
                      <button
                        onClick={() =>
                          download(
                            seriesCsv(item),
                            `${item.label}.csv`,
                            "text/csv",
                          )
                        }
                      >
                        CSV
                      </button>
                      <button
                        onClick={() =>
                          download(
                            reportHtml(item, reference && sameComparisonContext(reference, item) ? reference : undefined, lang),
                            `${item.label}.html`,
                            "text/html",
                          )
                        }
                      >
                        HTML
                      </button>
                      <button
                        onClick={() => {
                          setComparisonIds((current) => current.filter((id) => id !== item.id));
                          void removeWithUndo(
                            lang,
                            tr(lang, { en: `Series “${item.label}” deleted.`, pl: `Usunięto serię „${item.label}”.`, de: `Serie „${item.label}“ gelöscht.`, fr: `Série « ${item.label} » supprimée.`, es: `Serie «${item.label}» eliminada.`, pt: `Série “${item.label}” excluída.`, ja: `シリーズ「${item.label}」を削除しました。`, it: `Serie “${item.label}” eliminata.`, tr: `“${item.label}” serisi silindi.` }),
                            () => db.series.delete(item.id),
                            () => db.series.put(item),
                          );
                        }}
                      >
                        {t.delete}
                      </button>
                    </div>
                    {seriesUrls(item).map((url, urlIndex) => {
                      const artifacts = (["har", "trace", "debug"] as const).flatMap(
                        (type) => artifactByKind(item, type, url) ?? [],
                      );
                      const traceError = item.diagnostics?.find((entry) => entry.url === url)?.error;
                      if (!artifacts.length && !traceError) return null;
                      return (
                        <div key={url}>
                          <small>{url}</small>
                          <div className="button-row">
                            {artifacts.map((artifact) => (
                              <button
                                key={artifact.kind}
                                onClick={() =>
                                  download(
                                    artifact.content,
                                    `${item.label.replace(/[\\/:*?"<>|]+/g, "-")}-url${urlIndex + 1}-${artifact.filename}`,
                                    artifact.mimeType,
                                  )
                                }
                              >
                                {artifact.kind.toUpperCase()}
                              </button>
                            ))}
                          </div>
                          {traceError && <small>Trace: {traceError}</small>}
                          <Waterfall artifact={artifactByKind(item, "har", url)} lang={lang} />
                        </div>
                      );
                    })}
                  </article>
                );
              })
            )}
            {visibleSeries.length === 0 && <p>{t.noFilterResults}</p>}
            {series.length > 0 && (
              <fieldset className="history-export">
                <legend>{t.historyExport}</legend>
                <small>{t.historyExportHint}</small>
                <div className="metric-options">
                  {historyMetrics.map((metric) => (
                    <label className="check" key={metric}>
                      <input
                        type="checkbox"
                        checked={exportMetrics.includes(metric)}
                        onChange={() => toggleExportMetric(metric)}
                      />
                      {metricNames[metric]}
                    </label>
                  ))}
                </div>
                <div className="button-row">
                  <button onClick={() => setExportMetrics([...historyMetrics])}>
                    {t.selectAll}
                  </button>
                  <button onClick={() => setExportMetrics([])}>
                    {t.selectNone}
                  </button>
                  <button
                    disabled={!exportMetrics.length || !visibleSeries.length}
                    onClick={() =>
                      download(
                        historyCsv(visibleSeries, exportMetrics),
                        "deploy-speed-history.csv",
                        "text/csv",
                      )
                    }
                  >
                    {t.exportData}
                  </button>
                  <button
                    disabled={!exportMetrics.length || !visibleSeries.length}
                    onClick={() =>
                      void historyXlsx(visibleSeries, exportMetrics).then(
                        (file) =>
                          download(
                            file,
                            "deploy-speed-history.xlsx",
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                          ),
                      )
                    }
                  >
                    {t.exportXlsx}
                  </button>
                  <button
                    disabled={!exportMetrics.length || !visibleSeries.length}
                    onClick={() =>
                      download(
                        historyChartsHtml(visibleSeries, exportMetrics),
                        "deploy-speed-charts.html",
                        "text/html",
                      )
                    }
                  >
                    {t.exportCharts}
                  </button>
                  <button
                    disabled={!exportMetrics.length || !visibleSeries.length}
                    onClick={() =>
                      void historyPdf(visibleSeries, exportMetrics)
                        .then((file) =>
                          download(
                            file,
                            "deploy-speed-charts.pdf",
                            "application/pdf",
                          ),
                        )
                        .catch((error) =>
                          toast(`${t.exportPdf}: ${String(error)}`, { tone: "error" }),
                        )
                    }
                  >
                    {t.exportPdf}
                  </button>
                </div>
              </fieldset>
            )}
            <div className="button-row">
              <label>
                {t.retention}
                <HelpIcon hint={fieldHints[t.retention]} />
                <input
                  type="number"
                  min="1"
                  max="1000"
                  step="1"
                  value={retentionInput}
                  aria-invalid={Boolean(retentionError) || !validRetention}
                  onChange={(e) => {
                    setRetentionInput(e.target.value);
                    setRetentionError("");
                  }}
                />
              </label>
              {retentionRemovalCount > 0 ? (
                <ConfirmButton
                  lang={lang}
                  label={t.retain}
                  question={tr(lang, { en: `Retention keeps ${retention} of ${series.length} series and permanently deletes ${retentionRemovalCount}.`, pl: `Retencja zachowa ${retention} z ${series.length} serii i trwale usunie ${retentionRemovalCount}.`, de: `Es werden ${retention} von ${series.length} Serien behalten und ${retentionRemovalCount} endgültig gelöscht.`, fr: `La rétention conserve ${retention} séries sur ${series.length} et en supprime définitivement ${retentionRemovalCount}.`, es: `Se conservan ${retention} de ${series.length} series y se eliminan permanentemente ${retentionRemovalCount}.`, pt: `Serão mantidas ${retention} de ${series.length} séries e excluídas permanentemente ${retentionRemovalCount}.`, ja: `${series.length} 件中 ${retention} 件を保持し、${retentionRemovalCount} 件を完全に削除します。`, it: `Verranno conservate ${retention} serie su ${series.length} ed eliminate definitivamente ${retentionRemovalCount}.`, tr: `${series.length} serinin ${retention} tanesi saklanacak, ${retentionRemovalCount} tanesi kalıcı olarak silinecek.` })}
                  onConfirm={applyRetention}
                />
              ) : (
                <button disabled={!validRetention} onClick={() => void applyRetention()}>
                  {t.retain}
                </button>
              )}
              <small className={retentionError ? "retention-error" : "retention-preview"}>
                {retentionError ||
                  (validRetention
                    ? retentionRemovalCount
                      ? tr(lang, {
                          en: `To delete after confirmation: ${retentionRemovalCount} of ${series.length} series.`,
                          pl: `Do usunięcia po potwierdzeniu: ${retentionRemovalCount} z ${series.length} serii.`,
                          de: `Nach Bestätigung zu löschen: ${retentionRemovalCount} von ${series.length} Serien.`,
                          fr: `À supprimer après confirmation : ${retentionRemovalCount} séries sur ${series.length}.`,
                          es: `Se eliminarán tras confirmar: ${retentionRemovalCount} de ${series.length} series.`,
  pt: `A excluir após confirmação: ${retentionRemovalCount} de ${series.length} séries.`,
  ja: `確認後に削除: ${series.length} 件中 ${retentionRemovalCount} 件。`,
  it: `Da eliminare dopo la conferma: ${retentionRemovalCount} serie su ${series.length}.`,
  tr: `Onaydan sonra silinecek: ${series.length} serinin ${retentionRemovalCount} tanesi.`,
                        })
                      : tr(lang, { en: "No series will be deleted.", pl: "Żadna seria nie zostanie usunięta.", de: "Es wird keine Serie gelöscht.", fr: "Aucune série ne sera supprimée.", es: "No se eliminará ninguna serie.", pt: "Nenhuma série será excluída.", ja: "削除されるシリーズはありません。", it: "Nessuna serie verrà eliminata.", tr: "Hiçbir seri silinmeyecek." })
                    : tr(lang, { en: "Enter a whole number from 1 to 1000.", pl: "Podaj pełną liczbę od 1 do 1000.", de: "Gib eine ganze Zahl von 1 bis 1000 ein.", fr: "Saisissez un entier de 1 à 1000.", es: "Introduce un número entero entre 1 y 1000.", pt: "Digite um número inteiro de 1 a 1000.", ja: "1〜1000 の整数を入力してください。", it: "Inserisci un intero da 1 a 1000.", tr: "1 ile 1000 arasında bir tam sayı girin." }))}
              </small>
              <ConfirmButton
                lang={lang}
                className="danger"
                disabled={!series.length}
                label={t.clear}
                question={tr(lang, { en: `Permanently delete all history (${series.length} series)?`, pl: `Trwale usunąć całą historię (${counted(series.length, "series", "pl")})?`, de: `Den gesamten Verlauf endgültig löschen (Serien: ${series.length})?`, fr: `Supprimer définitivement tout l’historique (séries : ${series.length}) ?`, es: `¿Eliminar permanentemente todo el historial (series: ${series.length})?`, pt: `Excluir permanentemente todo o histórico (séries: ${series.length})?`, ja: `すべての履歴を完全に削除しますか？（シリーズ数: ${series.length}）`, it: `Eliminare definitivamente tutta la cronologia (serie: ${series.length})?`, tr: `Tüm geçmiş kalıcı olarak silinsin mi (seri sayısı: ${series.length})?` })}
                onConfirm={async () => {
                  await db.series.clear();
                  setComparisonIds([]);
                  notifyDbChanged();
                  toast(tr(lang, { en: "History cleared.", pl: "Historia wyczyszczona.", de: "Verlauf gelöscht.", fr: "Historique effacé.", es: "Historial borrado.", pt: "Histórico limpo.", ja: "履歴を消去しました。", it: "Cronologia cancellata.", tr: "Geçmiş temizlendi." }));
                }}
              />
            </div>
          </section>
        )}
      </div>
      {debug && (
        <aside className="debug-console">
          <div>
            <strong>{t.debugLog}</strong>
            <button onClick={() => setDebugLog([])}>{t.clearLog}</button>
          </div>
          {debugLog.length ? (
            <ol>
              {debugLog.map((entry, index) => (
                <li className={entry.level} key={`${entry.at}-${index}`}>
                  <time>{entry.at}</time>
                  {entry.message}
                </li>
              ))}
            </ol>
          ) : (
            <small>{t.debugLogEmpty}</small>
          )}
        </aside>
      )}
      <footer>
        <label className="check">
          <input
            type="checkbox"
            checked={debug}
            onChange={(e) => {
              setDebug(e.target.checked);
              if (e.target.checked)
                setDebugLog([
                  {
                    at: new Date().toLocaleTimeString(lang),
                    level: "info",
                    message:
                      tr(lang, { en: "Debug mode enabled.", pl: "Tryb debug włączony.", de: "Debug-Modus aktiviert.", fr: "Mode débogage activé.", es: "Modo de depuración activado.", pt: "Modo de depuração ativado.", ja: "デバッグモードを有効にしました。", it: "Modalità debug attivata.", tr: "Hata ayıklama modu açıldı." }),
                  },
                ]);
            }}
          />
          {t.debug}
          <HelpIcon
            hint={
              tr(lang, { en: "Shows a local event panel above the footer and stores an extra DEBUG artifact for every run. It never sends data outside the browser.", pl: "Pokazuje lokalny panel zdarzeń nad stopką i zapisuje dodatkowy artefakt DEBUG dla każdego runu. Nie wysyła danych poza przeglądarkę.", de: "Zeigt ein lokales Ereignisfeld über der Fußzeile und speichert für jeden Lauf ein zusätzliches DEBUG-Artefakt. Es werden keine Daten aus dem Browser gesendet.", fr: "Affiche un panneau d’événements local au-dessus du pied de page et enregistre un artefact DEBUG par exécution. Aucune donnée ne quitte le navigateur.", es: "Muestra un panel de eventos local sobre el pie y guarda un artefacto DEBUG por ejecución. Nunca envía datos fuera del navegador.", pt: "Mostra um painel local de eventos acima do rodapé e salva um artefato DEBUG por execução. Nunca envia dados para fora do navegador.", ja: "フッターの上にローカルのイベントパネルを表示し、実行ごとに DEBUG ファイルを保存します。ブラウザー外には送信しません。", it: "Mostra un pannello locale degli eventi sopra il piè di pagina e salva un artefatto DEBUG per ogni esecuzione. Non invia mai dati fuori dal browser.", tr: "Alt bilginin üzerinde yerel bir olay paneli gösterir ve her çalıştırma için ek bir DEBUG dosyası saklar. Verileri tarayıcı dışına göndermez." })
            }
          />
        </label>
        <a
          href="https://buymeacoffee.com/m.slawinski"
          target="_blank"
          rel="noopener noreferrer"
          title="Fuel my creativity with a small caffeine donation! ⚡"
        >
          ☕ {t.coffee}
        </a>
        <span className="feedback-links">
          <a href={bugReportUrl(lang, chrome.runtime.getManifest().version, navigator.userAgent)} target="_blank" rel="noopener noreferrer"
            title={tr(lang, { en: "Opens a GitHub issue prefilled with the version and browser (GitHub account required).", pl: "Otwiera zgłoszenie na GitHubie z wypełnioną wersją i przeglądarką (wymaga konta GitHub).", de: "Öffnet ein GitHub-Issue mit Version und Browser vorausgefüllt (GitHub-Konto erforderlich).", fr: "Ouvre un ticket GitHub prérempli avec la version et le navigateur (compte GitHub requis).", es: "Abre una incidencia en GitHub con la versión y el navegador ya rellenados (requiere cuenta de GitHub).", pt: "Abre uma issue no GitHub com versão e navegador preenchidos (requer conta no GitHub).", ja: "バージョンとブラウザーを入力済みの GitHub Issue を開きます（GitHub アカウントが必要）。", it: "Apre una issue su GitHub con versione e browser precompilati (serve un account GitHub).", tr: "Sürüm ve tarayıcı bilgisi doldurulmuş bir GitHub kaydı açar (GitHub hesabı gerekir)." })}>
            {t.reportBug}
          </a>
          <RateLink lang={lang} />
          <a href={contactUrl(lang)} target="_blank" rel="noopener noreferrer"
            title={tr(lang, { en: "Contact form on ion301.com — no account needed.", pl: "Formularz kontaktowy na ion301.com — bez konta.", de: "Kontaktformular auf ion301.com – ohne Konto.", fr: "Formulaire de contact sur ion301.com — sans compte.", es: "Formulario de contacto en ion301.com, sin cuenta.", pt: "Formulário de contato em ion301.com — sem conta.", ja: "ion301.com のお問い合わせフォーム（アカウント不要）。", it: "Modulo di contatto su ion301.com, senza account.", tr: "ion301.com üzerinde iletişim formu — hesap gerekmez." })}>
            {tr(lang, { en: "Contact the author", pl: "Napisz do autora", de: "Autor kontaktieren", fr: "Contacter l’auteur", es: "Contactar con el autor", pt: "Falar com o autor", ja: "作者に連絡", it: "Contatta l’autore", tr: "Yazara ulaş" })}
          </a>
        </span>
        <div className="other-extensions">
          <small>{tr(lang, { en: "My other extensions", pl: "Moje inne wtyczki", de: "Meine anderen Erweiterungen", fr: "Mes autres extensions", es: "Mis otras extensiones", pt: "Minhas outras extensões", ja: "ほかの拡張機能", it: "Le mie altre estensioni", tr: "Diğer uzantılarım" })}</small>
          {otherExtensions(lang).map((extension) => (
            <a key={extension.name} href={extension.url} target="_blank" rel="noopener noreferrer">
              <b>{extension.name}</b> — {extension.about}
            </a>
          ))}
        </div>
        <a className="brand-link" href="https://ion301.com" target="_blank" rel="noopener noreferrer">
          <picture>
            <source srcSet={logoOnDark} media="(prefers-color-scheme: dark)" />
            <img src={logoOnLight} alt="ion301" />
          </picture>
        </a>
        <small>v{chrome.runtime.getManifest().version} · local only</small>
      </footer>
      <ReviewBar lang={lang} />
      <Toasts lang={lang} />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
