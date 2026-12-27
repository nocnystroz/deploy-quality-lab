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
  return new Intl.DateTimeFormat(language === "pl" ? "pl-PL" : "en-GB", {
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
  return language === "pl"
    ? "Serie zmierzono różnymi wersjami metryk (Total, transfer i CLS liczone są teraz inaczej), więc nie są porównywalne. Wykonaj nową serię „przed”."
    : "These series use different metric versions (total, transfer and CLS are now measured differently), so they are not comparable. Run a new “before” series.";
}
function ContextWarning({ left, right, language }: { left: Series; right: Series; language: Language }) {
  return (
    <div className="comparison-warning">
      <p>
        {seriesMetricsVersion(left) !== seriesMetricsVersion(right)
          ? metricsVersionWarning(language)
          : language === "pl" ? "Serie są nieporównywalne. Różnią się (przed vs po):" : "These series are not comparable. Differences (before vs after):"}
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
  const pl = language === "pl";
  const verdict = changeVerdict(series, reference, smokeRun);
  return (
    <div className={`verdict-result verdict-${verdict.tone}`}>
      <div className="verdict-headline">
        <strong>{changeLabel[language][verdict.change]}</strong>
        <span>
          {pl ? "Przekroczone progi" : "Thresholds exceeded"}: {verdict.exceeded}
          {verdict.smokeFailed ? (pl ? " · błąd smoke" : " · smoke failed") : ""}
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
const fieldHints: Record<string, string> = {
  "Nazwa profilu":
    "Dowolna nazwa lokalna, np. „Pre-prod · home · desktop”. Nie jest wysyłana poza przeglądarkę.",
  "Profile name":
    "Local name used when saving and comparing series, e.g. “Pre-prod · home · desktop”. It is not sent outside the browser.",
  "Adresy URL":
    "Pełny adres z http:// lub https://, jeden w linii; np. https://test.example.com/oferta. Każdy adres otrzyma wskazaną liczbę runów.",
  URLs: "One complete http:// or https:// address per line, e.g. https://test.example.com/offers. Every address receives the configured number of runs.",
  Silnik:
    "Chrome / CWV wykonuje pełne renderowanie, zbiera CWV i HAR; HTTP request (fetch) mierzy tylko odpowiedź HTTP, bez JS/CWV. Lighthouse uruchom ręcznie w Chrome DevTools → Lighthouse.",
  Engine:
    "Chrome / CWV fully renders the page and captures CWV and HAR. HTTP request (fetch) measures only the HTTP response, without JS or CWV. Run Lighthouse manually from Chrome DevTools → Lighthouse.",
  Runy: "Liczba mierzonych prób po warm-upach; domyślnie 21. Więcej prób zmniejsza wpływ pojedynczych odchyleń, ale wydłuża test.",
  Runs: "Measured attempts after warm-ups; default 21. More attempts reduce the effect of single outliers but make the test longer.",
  Agregacja:
    "Wartość raportowana dla całej serii. P50 i mediana są równoważne (środkowy wynik); P75 oznacza, że 75% runów było szybszych lub równych; P90 analogicznie 90%. Wyższe percentyle lepiej pokazują ogon wolniejszych wyników.",
  Aggregate:
    "Reported value for a whole series. P50 and median are equivalent (the middle result); P75 means 75% of runs were this fast or faster; P90 means 90%. Higher percentiles expose the slower tail.",
  "Wyłącz cache":
    "Każdy run pobiera zasoby od nowa, bez cache Chrome. Włącz dla porównywalności deployów; wyłącz tylko gdy testujesz powtarzalną wizytę użytkownika.",
  "Disable cache":
    "Forces each run to fetch resources without Chrome cache. Enable for comparable deploy checks; disable only when testing a repeat visitor.",
  "Własny User-Agent":
    "Pełny tekst nagłówka, np. Mozilla/5.0 (...). Pusty = domyślny Chrome. Zmiana może przełączyć wariant mobilny lub A/B test po stronie serwera.",
  "Custom User-Agent":
    "Full header value, e.g. Mozilla/5.0 (...). Empty uses default Chrome. It can select a mobile variant or server-side A/B test.",
  "Blokowane wzorce URL":
    "Jeden wzorzec w linii, np. *://www.googletagmanager.com/* lub analytics.example.com. Blokuj tylko elementy nieistotne dla scenariusza — blokada fontów/API fałszuje wynik.",
  "Blocked URL patterns":
    "One pattern per line, e.g. *://www.googletagmanager.com/* or analytics.example.com. Block only scenario-irrelevant resources; blocking fonts or APIs distorts results.",
  Interakcje:
    "INP może powstać tylko po kliknięciu, tapnięciu lub interakcji klawiaturą. Dodaj co najmniej jedno kliknięcie; kroki wait i scroll nie tworzą INP. Test Chrome / CWV na chwilę otworzy kartę testową na pierwszym planie, ponieważ Chrome nie raportuje CWV dla dokumentu w tle. Akcje wykonują się w każdej próbie (rozgrzewki + pomiary + 1 run diagnostyczny na URL); nie używaj kroków z trwałym skutkiem (wysyłka formularza, zakup).",
  Interactions:
    "INP requires a click, tap, or keyboard interaction. Add at least one click; wait and scroll steps do not create INP. Chrome / CWV briefly foregrounds its test tab because Chrome does not report CWV for a background document. Actions run in every attempt (warm-ups + measurements + 1 diagnostic run per URL); do not use steps with a lasting effect (form submission, purchase).",
  "Interwał między runami (ms)":
    "Przerwa w milisekundach po każdym runie; domyślnie 1500. Dozwolone ≥ 0; np. 3000 zmniejsza ryzyko rate-limitów i chwilowego przeciążenia.",
  "Interval between runs (ms)":
    "Pause after each run in milliseconds; default 1500. Allowed value is ≥ 0; e.g. 3000 reduces rate-limit and temporary-load risk.",
  "Timeout testu (ms)":
    "Maksymalny czas pojedynczego ładowania/requestu w ms; minimum 1000, domyślnie 30000. Np. 60000 dla wolnej instancji testowej.",
  "Test timeout (ms)":
    "Maximum duration of one load/request in ms; minimum 1000, default 30000. For example, use 60000 for a slow test instance.",
  "Runy rozgrzewające":
    "Niemierzone próby przed serią; zakres 0–10. Np. 2 pozwala ustabilizować cold start, ale nie trafia do mediany/Pxx.",
  "Warm-up runs":
    "Unmeasured attempts before the series; range 0–10. For example, 2 can stabilize a cold start, but does not affect median/Pxx.",
  "Szerokość viewportu":
    "Szerokość w pikselach CSS; minimum 100, domyślnie 1366. Przykład mobile: 390. Ustawiaj razem z wysokością i DPR.",
  "Viewport width":
    "Width in CSS pixels; minimum 100. Default: 1366. Example mobile width: 390. Set together with height and DPR.",
  "Wysokość viewportu":
    "Wysokość w pikselach CSS; minimum 100, domyślnie 768. Przykład mobile: 844.",
  "Viewport height":
    "Height in CSS pixels; minimum 100. Default: 768. Example mobile height: 844.",
  "Skala DPR":
    "Device Pixel Ratio, bez jednostki; domyślnie 1 dla zwykłego desktopu. Użyj 2 dla Retina/większości telefonów albo 3 dla gęstych ekranów mobilnych.",
  "DPR scale":
    "Device Pixel Ratio, no unit. Default: 1 for a regular desktop; use 2 for Retina/most phones and 3 for dense mobile screens.",
  "Tryb mobile":
    "Włącza emulację urządzenia mobilnego w Chrome; domyślnie wyłączony. Używaj razem z viewportem np. 390×844 oraz DPR 2 lub 3.",
  "Mobile mode":
    "Enables Chrome mobile-device emulation. Default: disabled. Pair with a viewport such as 390×844 and DPR 2 or 3.",
  "CPU ×":
    "Mnożnik spowolnienia CPU Chrome (nie procent): domyślnie 1, czyli bez spowolnienia; 2 to około 2× wolniejsze wykonywanie JS, 4 około 4× wolniejsze. Dozwolone są wartości całkowite od 1; nie zmienia CPU komputera.",
  "Download kbps":
    "Limit pobierania w kilobitach na sekundę (kb/s), nie kilobajtach. 0 oznacza brak limitu (domyślnie); np. 1600 kbps ≈ 1,6 Mb/s. Dotyczy tylko testu w Chrome.",
  "Upload kbps":
    "Limit wysyłania w kilobitach na sekundę (kb/s), nie kilobajtach. 0 oznacza brak limitu (domyślnie). Dotyczy tylko testu w Chrome.",
  "Latency ms":
    "Sztucznie dodane opóźnienie sieci w milisekundach przed transferem danych; 0 ms jest wartością domyślną. Np. 150 ms symuluje wolniejsze połączenie. Dotyczy tylko testu w Chrome.",
  "CPU / ograniczenie sieci (opcjonalnie)":
    "Domyślna emulacja desktopowa: CPU ×1, download/upload bez limitu (0 kbps) i 0 ms opóźnienia. Zmień wartości wyłącznie, gdy świadomie porównujesz warunki użytkownika.",
  "CPU / network throttling (optional)":
    "Optional end-user-condition simulation. CPU is a multiplier, not a percent; network limits use kbps and latency uses ms.",
  "Progi (ms)":
    "Limity jakości: wartości czasu są w ms, regresja w %. Puste pole wyłącza dany próg; przekroczenie oznacza serię jako nieudaną.",
  "Thresholds (ms)":
    "Quality limits: time values are ms and regression is %. An empty value disables a threshold; exceeding it fails the series.",
  Total: "Maksymalny czas całkowity w ms (w Chrome: czas nawigacji do końca zdarzenia load, bez interakcji); np. 3000 oznacza alert powyżej 3 s.",
  TTFB: "Maksymalny czas do pierwszego bajtu w ms; np. 800 oznacza alert powyżej 0,8 s.",
  LCP: "Maksymalny Largest Contentful Paint w ms; np. 2500 odpowiada zalecanemu progowi 2,5 s.",
  "Regresja %":
    "Maksymalna dopuszczalna zmiana Total względem baseline w procentach; np. 10 oznacza alert przy pogorszeniu większym niż 10%, o ile różnica w ms przekracza też szum pomiaru.",
  "Regression %":
    "Maximum permitted Total regression versus baseline, in percent; e.g. 10 alerts when it becomes more than 10% slower and the difference in ms also exceeds run-to-run noise.",
  "Liczba przechowywanych serii":
    "Liczba najnowszych serii zachowanych lokalnie; zakres 1–1000. Np. 50 ogranicza rozmiar IndexedDB i artefaktów.",
  "Series to retain":
    "Number of newest series retained locally; range 1–1000. For example, 50 limits IndexedDB and artifact size.",
  "Selektor CSS":
    'Selektor CSS elementu do kliknięcia, np. button#cookie-accept lub [data-testid="close-modal"]. Musi wskazywać dokładnie element interaktywny.',
  "CSS selector":
    'CSS selector for the clicked element, e.g. button#cookie-accept or [data-testid="close-modal"]. It must point to the actual interactive element.',
  "Timeout ms":
    "Czas oczekiwania na pojawienie się elementu w ms; np. 3000. Wartość 0 oznacza tylko jedną natychmiastową próbę.",
  "Scroll X": "Docelowa pozioma pozycja scrolla w px; zwykle 0.",
  "Scroll Y":
    "Docelowa pionowa pozycja scrolla w px; np. 500 przewija stronę o 500 px od góry.",
};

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
    language === "pl"
      ? ["Wskaźnik", "Przed", "Po", "Różnica"]
      : ["Metric", "Before", "After", "Difference"];
  return (
    <div
      className="comparison-table"
      tabIndex={0}
      role="region"
      aria-label={
        language === "pl" ? "Porównanie wyników" : "Result comparison"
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
                      ? language === "pl" ? "W granicach szumu pomiaru" : "Within measurement noise"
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
        {language === "pl"
          ? "Kolor wartości: zielony — dobry, bursztynowy — wymaga poprawy, czerwony — słaby (progi CWV). Kolor różnicy: zielony — poprawa, czerwony — regresja, bez koloru — w granicach rozrzutu runów."
          : "Value colour: green — good, amber — needs improvement, red — poor (CWV thresholds). Difference colour: green — improvement, red — regression, none — within run-to-run noise."}
      </small>
    </div>
  );
}

function App() {
  const [lang, setLang] = useState<Language>("pl");
  const t = copy[lang];
  const changeLang = (value: Language) => {
    setLang(value);
    // Scheduled runs have no panel to ask.
    void chrome.storage.local.set({ language: value });
  };
  const [profiles, setProfiles] = useState<TestProfile[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [profile, setProfile] = useState<TestProfile>(newProfile());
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
    chrome.storage.local
      .get({ retention: 50, deployQualityDisclaimerAccepted: false, language: "pl" })
      .then((value) => {
        setLang(value.language === "en" ? "en" : "pl");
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
    toast(lang === "pl" ? "Profil zapisany." : "Profile saved.");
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
      setRunError(lang === "pl" ? "Popraw pola oznaczone powyżej." : "Fix the fields marked above.");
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
      setPickError(lang === "pl" ? (response.error ?? "") : "Could not start picking: no accessible web page tab.");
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
      setUrlError(lang === "pl" ? (response.error ?? "") : "The current tab has no http:// or https:// address.");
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
      setPickError(lang === "pl" ? "Brak selektorów do sprawdzenia — dodaj krok click." : "No selectors to validate — add a click step.");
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
        ...newProfile(),
        ...parsed,
        id: crypto.randomUUID(),
        name: `${parsed.name} (import)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setProfile(imported);
      setImportError("");
    } catch {
      setImportError(lang === "pl" ? "Nieprawidłowy plik profilu JSON." : "Invalid profile JSON file.");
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
    const blank = newProfile();
    if (item.id === profile.id) setProfile(blank);
    await removeWithUndo(
      lang,
      lang === "pl" ? `Usunięto profil „${item.name}”.` : `Profile “${item.name}” deleted.`,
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
        lang === "pl"
          ? "Podaj pełną liczbę od 1 do 1000. Wyniki nie zostały usunięte."
          : "Enter a whole number from 1 to 1000. No results were deleted.",
      );
      return;
    }
    try {
      await chrome.storage.local.set({ retention });
      const removed = await db.series.prune(retention);
      setRetentionError("");
      toast(lang === "pl" ? `Retencja zastosowana. Usunięte serie: ${removed}.` : `Retention applied. Series deleted: ${removed}.`);
      await reload();
    } catch (error) {
      setRetentionError(
        lang === "pl"
          ? `Nie udało się zastosować retencji: ${String(error)}`
          : `Could not apply retention: ${String(error)}`,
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
            <option value="pl">PL</option>
            <option value="en">EN</option>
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
            <option value="pl">PL</option>
            <option value="en">EN</option>
          </select>
        </div>
      </header>
      <div className="workspace">
        <nav>
          <small>{lang === "pl" ? "OBSZAR ROBOCZY" : "WORKSPACE"}</small>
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
                  lang === "pl"
                    ? "Dodaj adres aktywnej karty http(s)."
                    : "Add the active http(s) tab URL."
                }
              >
                ⌁ {lang === "pl" ? "Użyj bieżącej strony" : "Use current page"}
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
                  lang === "pl" ? "Domyślny Chrome" : "Default Chrome"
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
                  lang === "pl"
                    ? "Brak blokad (domyślnie)"
                    : "No blocks (default)"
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
                    placeholder={lang === "pl" ? "wyłączony" : "disabled"}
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
                    placeholder={lang === "pl" ? "wyłączony" : "disabled"}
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
                    placeholder={lang === "pl" ? "wyłączony" : "disabled"}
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
                    placeholder={lang === "pl" ? "wyłączony" : "disabled"}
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
                {lang === "pl" ? "Rodzaj serii" : "Series type"}
                <select
                  title={lang === "pl" ? "„Przed zmianą” tworzy referencję; „Po zmianie” porównuje z nią wynik." : "“Before change” creates the reference; “After change” is compared with it."}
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
                  {lang === "pl" ? "Porównaj z" : "Compare with"}
                  <select
                    title={lang === "pl" ? "Seria „przed” o tym samym kontekście pomiaru." : "A “before” series measured under the same conditions."}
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
                      ? `${lang === "pl" ? "Porównanie z" : "Compared with"}: ${used.label} · ${formatSeriesDate(used.createdAt, lang)}`
                      : lang === "pl" ? "Brak zgodnej serii „przed” dla tego profilu." : "No compatible “before” series for this profile."}
                  </p>
                );
              })()}
              {kind !== "custom" && (
                <label>
                  {lang === "pl" ? "Smoke po pomiarze" : "Smoke after measuring"}
                  <select
                    title={lang === "pl" ? "Opcjonalny suite smoke uruchamiany po pomiarach; jego wynik wchodzi do werdyktu." : "Optional smoke suite run after the measurements; its result is part of the verdict."}
                    value={flowSuiteId}
                    onChange={(e) => setFlowSuiteId(e.target.value)}
                  >
                    <option value="">{lang === "pl" ? "Bez smoke testów" : "No smoke tests"}</option>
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
                    title={lang === "pl" ? "Nazwa serii widoczna w historii." : "Series name shown in history."}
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
                    {lang === "pl" ? "Szacowany czas: ok." : "Estimated time: about"} {formatDuration(estimate)}.
                    {profile.engine === "browser" && (
                      <span className="run-warning">
                        {" "}
                        {lang === "pl"
                          ? "Karta testowa otworzy się na pierwszym planie i będzie zabierać fokus — nie przełączaj kart do końca testu."
                          : "The test tab opens in the foreground and takes focus — do not switch tabs until the test ends."}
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
                <HelpIcon hint={lang === "pl" ? "Przeszukuje nazwę profilu, etykietę, typ serii i testowane adresy URL. Działa razem z pozostałymi filtrami." : "Searches the profile name, label, series type, and tested URLs. Works together with the remaining filters."} />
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
                  <HelpIcon hint={lang === "pl" ? "Zawęża historię do serii zapisanych dla wybranego profilu, także gdy sam profil został już usunięty." : "Limits history to series saved for this profile, including profiles that were later deleted."} />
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
                  <HelpIcon hint={lang === "pl" ? "Filtruje oznaczenie serii: przed zmianą, po zmianie lub własna etykieta." : "Filters the series marker: before change, after change, or custom label."} />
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
                  <HelpIcon hint={lang === "pl" ? "Uwzględnia serie uruchomione tego dnia lub później, według lokalnej daty przeglądarki." : "Includes series run on this day or later, using the browser's local date."} />
                  <input type="date" value={historyFrom} max={historyTo || undefined} onChange={(e) => setHistoryFrom(e.target.value)} />
                </label>
                <label>
                  {t.toDate}
                  <HelpIcon hint={lang === "pl" ? "Uwzględnia serie uruchomione tego dnia lub wcześniej, według lokalnej daty przeglądarki." : "Includes series run on this day or earlier, using the browser's local date."} />
                  <input type="date" value={historyTo} min={historyFrom || undefined} onChange={(e) => setHistoryTo(e.target.value)} />
                </label>
                <label>
                  {t.sort}
                  <HelpIcon hint={lang === "pl" ? "Zmienia wyłącznie kolejność kart i eksportu aktualnie widocznych serii." : "Changes only the order of cards and the currently visible-series export."} />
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
                    <HelpIcon hint={lang === "pl" ? "Wykres pokazuje kolejne, aktualnie widoczne serie w czasie. Wysokość słupka jest względna wobec największej widocznej wartości." : "The chart shows the currently visible series over time. Bar height is relative to the largest visible value."} />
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
                    return <div key={page.url}><strong>{page.url}</strong><small>{lang === "pl" ? "Udane próby przed / po" : "Successful attempts before / after"}: {before?.successful ?? 0}/{before?.expected ?? 0} · {page.successful}/{page.expected}</small>{!before?.successful || !page.successful ? <p className="comparison-warning">{lang === "pl" ? "Brak udanych prób — porównanie niedostępne." : "No successful attempts — comparison unavailable."}</p> : <ComparisonTable baseline={before.summary} current={page.summary} baselineRuns={before.runs} currentRuns={page.runs} language={lang} />}</div>;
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
                    {seriesMetricsVersion(item) < metricsVersionFor(item.profileSnapshot.engine) && <p className="comparison-warning">{lang === "pl" ? "Starsza wersja metryk: tej serii nie można porównywać z nowymi pomiarami." : "Legacy metric version: this series is not comparable with new measurements."}</p>}
                    <VerdictBanner series={item} reference={reference} smokeRun={smokeRun} language={lang}>
                      {verdict && <small>{lang === "pl" ? "Wynik łączny" : "Combined result"}: {verdictLabel[lang][verdict.status]}</small>}
                      {[...new Set([
                        ...(verdict ?? combinedVerdict(item, reference, smokeRun, lang)).reasons,
                        ...item.thresholdFailures.filter((text) => /zatrzymana|przerwana|stopped|interrupted/.test(text)),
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
                    {pageResults(item).map(page => <div key={page.url}><strong>{page.url}</strong><small>{lang === "pl" ? "Udane próby" : "Successful attempts"}: {page.successful}/{page.expected} · {page.successful < page.expected ? (lang === "pl" ? "Seria częściowa / nieudana" : "Partial / failed series") : "OK"}</small><ComparisonTable baseline={reference && sameComparisonContext(reference, item) ? pageResults(reference).find(before => before.url === page.url)?.summary : undefined} current={page.summary} baselineRuns={reference ? pageResults(reference).find(before => before.url === page.url)?.runs : undefined} currentRuns={page.runs} language={lang} /></div>)}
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
                          ? lang === "pl" ? "✓ Skopiowano" : "✓ Copied"
                          : lang === "pl" ? "Raport do ticketu" : "Ticket report"}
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
                            reportHtml(item, reference && sameComparisonContext(reference, item) ? reference : undefined),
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
                            lang === "pl" ? `Usunięto serię „${item.label}”.` : `Series “${item.label}” deleted.`,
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
                  question={lang === "pl"
                    ? `Retencja zachowa ${retention} z ${series.length} serii i trwale usunie ${retentionRemovalCount}.`
                    : `Retention keeps ${retention} of ${series.length} series and permanently deletes ${retentionRemovalCount}.`}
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
                    ? lang === "pl"
                      ? retentionRemovalCount
                        ? `Do usunięcia po potwierdzeniu: ${retentionRemovalCount} z ${series.length} serii.`
                        : "Żadna seria nie zostanie usunięta."
                      : retentionRemovalCount
                        ? `To delete after confirmation: ${retentionRemovalCount} of ${series.length} series.`
                        : "No series will be deleted."
                    : lang === "pl"
                      ? "Podaj pełną liczbę od 1 do 1000."
                      : "Enter a whole number from 1 to 1000.")}
              </small>
              <ConfirmButton
                lang={lang}
                className="danger"
                disabled={!series.length}
                label={t.clear}
                question={lang === "pl" ? `Trwale usunąć całą historię (${counted(series.length, "series", "pl")})?` : `Permanently delete all history (${series.length} series)?`}
                onConfirm={async () => {
                  await db.series.clear();
                  setComparisonIds([]);
                  notifyDbChanged();
                  toast(lang === "pl" ? "Historia wyczyszczona." : "History cleared.");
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
                      lang === "pl"
                        ? "Tryb debug włączony."
                        : "Debug mode enabled.",
                  },
                ]);
            }}
          />
          {t.debug}
          <HelpIcon
            hint={
              lang === "pl"
                ? "Pokazuje lokalny panel zdarzeń nad stopką i zapisuje dodatkowy artefakt DEBUG dla każdego runu. Nie wysyła danych poza przeglądarkę."
                : "Shows a local event panel above the footer and stores an extra DEBUG artifact for every run. It never sends data outside the browser."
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
            title={lang === "pl" ? "Otwiera zgłoszenie na GitHubie z wypełnioną wersją i przeglądarką (wymaga konta GitHub)." : "Opens a GitHub issue prefilled with the version and browser (GitHub account required)."}>
            {t.reportBug}
          </a>
          <RateLink lang={lang} />
          <a href={contactUrl(lang)} target="_blank" rel="noopener noreferrer"
            title={lang === "pl" ? "Formularz kontaktowy na ion301.com — bez konta." : "Contact form on ion301.com — no account needed."}>
            {lang === "pl" ? "Napisz do autora" : "Contact the author"}
          </a>
        </span>
        <div className="other-extensions">
          <small>{lang === "pl" ? "Moje inne wtyczki" : "My other extensions"}</small>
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
