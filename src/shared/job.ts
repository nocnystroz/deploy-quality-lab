import type { Language } from "./i18n";
import type { Series, SeriesKind, SmokeCheckResult, SmokeRun, SmokeSuite, TestProfile, TestRun } from "./types";
import { medianRun, metricsVersionFor, pageResults, sameComparisonContext, summarize, thresholdFailures } from "./statistics";
import { tr } from "./i18n";

export type JobRequest =
  | {
      type: "series";
      profile: TestProfile;
      kind: SeriesKind;
      label: string;
      referenceId?: string;
      /** Smoke suite run after the measurements; part of the same combined result. */
      suite?: SmokeSuite;
      lang: Language;
    }
  | { type: "smoke"; suite: SmokeSuite; trigger: "manual" | "schedule"; lang: Language };

export type Step =
  | { kind: "warmup" | "measure" | "diagnostic"; url: string; index: number }
  | { kind: "smoke"; caseIndex: number };

export type StepResult = TestRun | SmokeCheckResult;

export interface Job {
  id: string;
  request: JobRequest;
  /** Browser session that created the job; a different one means it was interrupted. */
  sessionId: string;
  createdAt: string;
  seriesId: string;
  smokeRunId: string;
  /** The step being executed, so a restarted service worker can clean up and retry it. */
  inflight?: { index: number; attempts: number; tabId?: number };
}

/** What the side panel needs to know about the running job. */
export interface JobView {
  id: string;
  type: JobRequest["type"];
  done: number;
  total: number;
  name: string;
  stopRequested: boolean;
  /** Address measured by the current step. */
  url?: string;
  /** Rough time left. */
  etaMs?: number;
}

export const jobUrls = (profile: TestProfile) => [...new Set(profile.urls.filter(Boolean))];
export const jobName = (request: JobRequest) => (request.type === "series" ? request.profile.name : request.suite.name);

export function buildSteps(request: JobRequest): Step[] {
  const steps: Step[] = [];
  if (request.type === "series") {
    const { profile } = request;
    const urls = jobUrls(profile);
    for (let warmup = 0; warmup < profile.warmupRuns; warmup++)
      for (const url of urls) steps.push({ kind: "warmup", url, index: -warmup - 1 });
    // Rounds (A,B,A,B) spread server load and network drift evenly over all URLs.
    for (let index = 1; index <= profile.runs; index++)
      for (const url of urls) steps.push({ kind: "measure", url, index });
    // Traces come from extra runs that never enter the statistics.
    if (profile.engine === "browser")
      for (const url of urls) steps.push({ kind: "diagnostic", url, index: 0 });
  }
  request.suite?.cases.forEach((_, caseIndex) => steps.push({ kind: "smoke", caseIndex }));
  return steps;
}

export function stepUrl(request: JobRequest, step: Step): string {
  if (step.kind !== "smoke") return step.url;
  const suite = request.suite!;
  try {
    return new URL(suite.cases[step.caseIndex].path, suite.baseUrl).toString();
  } catch {
    return suite.baseUrl;
  }
}

/** Assumed duration of one page load before anything was measured. */
const DEFAULT_LOAD_MS = { browser: 3000, fetch: 500, smoke: 4000 };

/** Rough duration of the given steps; `measuredRunMs` comes from earlier runs of the same profile. */
export function estimateMs(request: JobRequest, steps = buildSteps(request), measuredRunMs?: number): number {
  return steps.reduce((sum, step) => {
    const smoke = step.kind === "smoke";
    const actions = smoke ? request.suite!.cases[step.caseIndex].actions : request.type === "series" ? request.profile.actions : [];
    const waits = actions.reduce((total, action) => total + (action.type === "wait" ? action.durationMs : 0), 0);
    const interval = request.type === "series" ? (request.profile.runIntervalMs ?? 1500) : 0;
    if (smoke || request.type !== "series") return sum + DEFAULT_LOAD_MS.smoke + waits + interval;
    return sum + (measuredRunMs ?? DEFAULT_LOAD_MS[request.profile.engine] + waits) + interval;
  }, 0);
}

export function errorResult(job: Job, step: Step, error: string): StepResult {
  if (step.kind !== "smoke")
    return { id: crypto.randomUUID(), url: step.url, index: step.index, startedAt: new Date().toISOString(), durationMs: 0, error };
  const suite = job.request.suite!;
  const item = suite.cases[step.caseIndex];
  return { id: crypto.randomUUID(), caseId: item.id, caseName: item.name, url: suite.baseUrl, status: "failed", durationMs: 0, failures: [error] };
}

/** The series the given profile would produce, for matching "before" references. */
export function draftSeries(profile: TestProfile): Series {
  return { profileSnapshot: profile, aggregate: profile.aggregate, metricsVersion: metricsVersionFor(profile.engine) } as Series;
}

/** "Before" series usable as a baseline for this profile, newest first. */
export function compatibleBaselines(history: Series[], profile: TestProfile): Series[] {
  const draft = draftSeries(profile);
  return history
    .filter(item => item.profileId === profile.id && item.kind === "before" && sameComparisonContext(item, draft) && pageResults(item).every(page => page.successful > 0))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function findReference(history: Series[], profile: TestProfile, referenceId?: string): Series | undefined {
  return compatibleBaselines(history, profile).find(item => !referenceId || item.id === referenceId);
}

export interface Outcome {
  series?: Series;
  smokeRun?: SmokeRun;
}

/** Turns collected step results into the stored series and smoke run. */
export function buildOutcome(
  job: Job,
  results: StepResult[],
  { stopped, interrupted }: { stopped: boolean; interrupted: boolean },
  history: Series[],
): Outcome {
  const { request } = job;
  const steps = buildSteps(request);
  const outcome: Outcome = {};
  const smokeResults = results.filter((_, i) => steps[i]?.kind === "smoke") as SmokeCheckResult[];
  if (request.suite && smokeResults.length) {
    const complete = smokeResults.length === request.suite.cases.length;
    outcome.smokeRun = {
      id: job.smokeRunId,
      suiteId: request.suite.id,
      suiteName: request.suite.name,
      suiteSnapshot: structuredClone(request.suite),
      status: !complete ? "stopped" : smokeResults.some(result => result.status === "failed") ? "failed" : "passed",
      trigger: request.type === "series" ? "flow" : request.trigger,
      createdAt: new Date().toISOString(),
      results: smokeResults,
    };
  }
  if (request.type !== "series") return outcome;

  const { profile, kind } = request;
  const urls = jobUrls(profile);
  const runs = results.filter((_, i) => steps[i]?.kind === "measure") as TestRun[];
  if (!runs.length) return outcome;
  const diagnostics = results.flatMap((result, i) => {
    const step = steps[i];
    if (step?.kind !== "diagnostic") return [];
    const run = result as TestRun;
    return [{ url: step.url, artifacts: (run.artifacts ?? []).filter(artifact => artifact.kind === "trace"), error: run.error }];
  });
  const reference = kind === "after" ? findReference(history, profile, request.referenceId) : undefined;
  const kept = new Set(urls.map(url => medianRun(runs.filter(run => run.url === url))?.id));
  const trimmed = runs.map(run => (kept.has(run.id) ? run : { ...run, artifacts: undefined }));
  const pages = pageResults({ runs: trimmed, profileSnapshot: profile, aggregate: profile.aggregate } as Series);
  outcome.series = {
    id: job.seriesId,
    profileId: profile.id,
    profileName: profile.name,
    profileSnapshot: structuredClone(profile),
    kind,
    label: request.label,
    createdAt: new Date().toISOString(),
    runs: trimmed,
    aggregate: profile.aggregate,
    metricsVersion: metricsVersionFor(profile.engine),
    diagnostics,
    summary: summarize(trimmed, profile.aggregate),
    thresholdFailures: [
      ...pages.flatMap(page => thresholdFailures(page.summary, profile.thresholds, reference ? pageResults(reference).find(before => before.url === page.url) : undefined, request.lang, page.runs).map(failure => `${page.url}: ${failure}`)),
      ...(trimmed.filter(run => run.metrics && !run.error).length < urls.length * profile.runs ? [tr(request.lang, { en: "Partial series: some attempts did not produce a measurement.", pl: "Seria częściowa: nie wszystkie próby zakończyły się pomiarem.", de: "Teilserie: Nicht alle Versuche haben eine Messung ergeben.", fr: "Série partielle : certains essais n’ont pas produit de mesure.", es: "Serie parcial: algunos intentos no produjeron una medición.", pt: "Série parcial: algumas tentativas não geraram medição.", ja: "部分シリーズ: 一部の試行で測定できませんでした。", it: "Serie parziale: alcuni tentativi non hanno prodotto una misurazione.", tr: "Kısmi seri: bazı denemeler ölçüm üretmedi." })] : []),
      ...(kind === "after" && !reference ? [tr(request.lang, { en: "No compatible before reference — regression was not assessed.", pl: "Brak zgodnej referencji przed — regresja nie została oceniona.", de: "Keine passende Vorher-Referenz – Regression wurde nicht bewertet.", fr: "Aucune référence « avant » compatible — la régression n’a pas été évaluée.", es: "No hay una referencia «antes» compatible: no se evaluó la regresión.", pt: "Nenhuma referência “antes” compatível — a regressão não foi avaliada.", ja: "対応する「変更前」の基準がないため、性能低下は評価していません。", it: "Nessun riferimento “prima” compatibile: la regressione non è stata valutata.", tr: "Uyumlu bir “önce” referansı yok — gerileme değerlendirilmedi." })] : []),
      ...(stopped ? [tr(request.lang, { en: "Series stopped — partial results were saved.", pl: "Seria zatrzymana — zapisano częściowe wyniki.", de: "Serie gestoppt – Teilergebnisse wurden gespeichert.", fr: "Série arrêtée — les résultats partiels ont été enregistrés.", es: "Serie detenida: se guardaron los resultados parciales.", pt: "Série interrompida — os resultados parciais foram salvos.", ja: "シリーズを停止しました。途中の結果は保存されています。", it: "Serie interrotta: i risultati parziali sono stati salvati.", tr: "Seri durduruldu — kısmi sonuçlar kaydedildi." })] : []),
      ...(interrupted ? [tr(request.lang, { en: "Series interrupted (browser or extension restart) — partial results were saved.", pl: "Seria przerwana (restart przeglądarki lub rozszerzenia) — zapisano częściowe wyniki.", de: "Serie unterbrochen (Neustart von Browser oder Erweiterung) – Teilergebnisse wurden gespeichert.", fr: "Série interrompue (redémarrage du navigateur ou de l’extension) — les résultats partiels ont été enregistrés.", es: "Serie interrumpida (reinicio del navegador o de la extensión): se guardaron los resultados parciales.", pt: "Série interrompida (reinício do navegador ou da extensão) — os resultados parciais foram salvos.", ja: "シリーズが中断されました（ブラウザーまたは拡張機能の再起動）。途中の結果は保存されています。", it: "Serie interrotta (riavvio del browser o dell’estensione): i risultati parziali sono stati salvati.", tr: "Seri kesildi (tarayıcı veya uzantı yeniden başlatıldı) — kısmi sonuçlar kaydedildi." })] : []),
    ],
    referenceSeriesId: reference?.id,
    smokeRunId: outcome.smokeRun?.id,
    smokeExpected: Boolean(request.suite),
  };
  return outcome;
}
