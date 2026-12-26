/** Wires the job runner to Chrome: engines, keep-alive, watchdog alarm, badge and panel messages. */
import { createRunner } from "./job-runner";
import { runBrowser } from "./browser-engine";
import { runFetch } from "./fetch-engine";
import { runSmokeCase } from "./smoke-engine";
import { db } from "../shared/db";
import type { Job, JobView, Outcome, Step, StepResult } from "../shared/job";

/** Set by the scheduler, which imports this module, to start queued runs. */
export const jobHooks: { finished?: () => Promise<void> } = {};

const WATCHDOG = "job-watchdog";
let keepAlive: ReturnType<typeof setInterval> | undefined;

/** Upper bound for one step, so a hung page (e.g. an alert dialog) cannot block the queue forever. */
function stepTimeout(step: Step, job: Job): number {
  const { request } = job;
  const item = step.kind === "smoke" ? request.suite!.cases[step.caseIndex] : undefined;
  const actions = item?.actions ?? (request.type === "series" ? request.profile.actions : []);
  const load = item ? request.suite!.requestTimeoutMs : request.type === "series" ? request.profile.requestTimeoutMs : 0;
  const waits = actions.reduce((sum, action) => sum + (action.type === "wait" ? action.durationMs : action.type === "click" ? action.timeoutMs : 0), 0);
  return load * 3 + waits + 120_000;
}

async function execute(step: Step, job: Job, onTab: (tabId: number) => void): Promise<StepResult> {
  const { request } = job;
  let tab: number | undefined;
  const report = (tabId: number) => { tab = tabId; onTab(tabId); };
  const work = async (): Promise<StepResult> => {
    if (step.kind === "smoke") return runSmokeCase(request.suite!, request.suite!.cases[step.caseIndex], report, request.lang);
    if (request.type !== "series") throw new Error("Invalid step.");
    const run = request.profile.engine === "browser"
      ? await runBrowser(request.profile, step.url, step.index, { trace: step.kind === "diagnostic", onTab: report })
      : await runFetch(request.profile, step.url, step.index);
    // Warm-ups are never reported, so their artifacts are not worth storing.
    return step.kind === "warmup" ? { ...run, artifacts: undefined } : run;
  };
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (tab !== undefined) void chrome.tabs.remove(tab).catch(() => undefined);
      reject(new Error("Step timed out."));
    }, stepTimeout(step, job));
  });
  return Promise.race([work(), timeout]).finally(() => clearTimeout(timer));
}

async function sessionId(): Promise<string> {
  const stored = await chrome.storage.session.get("sessionId");
  if (stored.sessionId) return stored.sessionId as string;
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ sessionId: id });
  return id;
}

/** The panel may be closed; that is not an error. */
const broadcast = (message: object) => void chrome.runtime.sendMessage(message).catch(() => undefined);

function badge(text: string, color = "#0f6e5c") {
  void chrome.action.setBadgeBackgroundColor({ color });
  void chrome.action.setBadgeText({ text });
}

function logLine(view: JobView, step: Step, result: StepResult): { message: string; level: "info" | "error" } {
  const prefix = `${view.done}/${view.total}`;
  if ("caseName" in result)
    return { message: `${prefix} smoke ${result.caseName}: ${result.status}`, level: result.status === "failed" ? "error" : "info" };
  if (result.error) return { message: `${prefix} ${step.kind} ${result.url}: ${result.error}`, level: "error" };
  return { message: `${prefix} ${step.kind} ${result.url}: ${Math.round(result.metrics?.totalMs ?? result.durationMs)} ms, TTFB ${Math.round(result.metrics?.ttfbMs ?? 0)} ms`, level: "info" };
}

async function persist(job: Job, { series, smokeRun }: Outcome) {
  if (smokeRun) await db.smokeRuns.put(smokeRun);
  if (series) await db.series.put(series);
  // Do not overwrite a profile the user edited or deleted while the series was running.
  if (series && job.request.type === "series") {
    const { profile } = job.request;
    if (!(await db.profiles.list()).some(item => item.id === profile.id)) await db.profiles.put({ ...profile, debugMode: undefined });
  }
}

export const runner = createRunner({
  store: db.job,
  execute,
  sessionId,
  history: db.series.list,
  persist,
  closeTab: tabId => chrome.tabs.remove(tabId).catch(() => undefined),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  onStart() {
    // Calling an extension API resets the 30 s idle timer during long pauses between runs.
    clearInterval(keepAlive);
    keepAlive = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
    // Wakes a terminated worker so the job continues from its last checkpoint.
    void chrome.alarms.create(WATCHDOG, { periodInMinutes: 1 });
  },
  onProgress(view, step, result) {
    badge(`${Math.floor((view.done / view.total) * 100)}%`);
    broadcast({ type: "job-state", job: view, log: step && result ? logLine(view, step, result) : undefined });
  },
  async onFinish(job, outcome, error) {
    clearInterval(keepAlive);
    await chrome.alarms.clear(WATCHDOG);
    const failedSchedule = job.request.type === "smoke" && job.request.trigger === "schedule" && outcome.smokeRun?.status === "failed";
    badge(error || failedSchedule ? "!" : "", "#b42318");
    broadcast({ type: "job-state", job: null, finished: { type: job.request.type, seriesId: outcome.series?.id, error } });
    await jobHooks.finished?.();
  },
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === WATCHDOG) void runner.resume();
});
void runner.resume();
