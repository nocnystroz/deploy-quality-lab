import { buildOutcome, buildSteps, errorResult, jobName, estimateMs, stepUrl, type Job, type JobRequest, type JobView, type Outcome, type Step, type StepResult } from "../shared/job";
import type { Series } from "../shared/types";

export interface JobStore {
  load(): Promise<Job | undefined>;
  save(job: Job): Promise<unknown>;
  results(jobId: string): Promise<StepResult[]>;
  addResult(jobId: string, index: number, result: StepResult): Promise<unknown>;
  stopRequested(jobId: string): Promise<boolean>;
  requestStop(jobId: string): Promise<unknown>;
  clear(jobId: string): Promise<unknown>;
}

export interface RunnerDeps {
  store: JobStore;
  execute(step: Step, job: Job, onTab: (tabId: number) => void): Promise<StepResult>;
  /** Stable for one browser session; changes after a restart or extension reload. */
  sessionId(): Promise<string>;
  history(): Promise<Series[]>;
  persist(job: Job, outcome: Outcome): Promise<void>;
  closeTab(tabId: number): Promise<void>;
  sleep(ms: number): Promise<void>;
  onStart(): void;
  onProgress(view: JobView, step?: Step, result?: StepResult): void;
  onFinish(job: Job, outcome: Outcome, error?: string): void | Promise<void>;
}

/** A step that keeps killing the service worker is given up after this many tries. */
const MAX_ATTEMPTS = 3;

export function createRunner(deps: RunnerDeps) {
  const { store } = deps;
  let active: Promise<void> | undefined;
  let starting = false;
  let again = false;

  async function view(job: Job, done: number): Promise<JobView> {
    const steps = buildSteps(job.request);
    const elapsed = Date.now() - Date.parse(job.createdAt);
    return {
      id: job.id, type: job.request.type, done, total: steps.length, name: jobName(job.request), stopRequested: await store.stopRequested(job.id),
      url: done < steps.length ? stepUrl(job.request, steps[done]) : undefined,
      etaMs: done ? (elapsed / done) * (steps.length - done) : estimateMs(job.request, steps),
    };
  }

  async function pause(job: Job, ms: number) {
    for (let left = ms; left > 0 && !(await store.stopRequested(job.id)); left -= 500)
      await deps.sleep(Math.min(left, 500));
  }

  async function loop() {
    const job = await store.load();
    if (!job) return;
    deps.onStart();
    const steps = buildSteps(job.request);
    const interrupted = job.sessionId !== (await deps.sessionId());
    const results = await store.results(job.id);
    const interval = job.request.type === "series" ? (job.request.profile.runIntervalMs ?? 1500) : 0;
    deps.onProgress(await view(job, results.length));
    while (!interrupted && results.length < steps.length && !(await store.stopRequested(job.id))) {
      const index = results.length;
      const step = steps[index];
      const previous = job.inflight?.index === index ? job.inflight : undefined;
      // Tab ids are only meaningful within the session, which was checked above.
      if (previous?.tabId !== undefined) await deps.closeTab(previous.tabId);
      let result: StepResult;
      if (previous && previous.attempts >= MAX_ATTEMPTS)
        result = errorResult(job, step, `Service worker restarted ${MAX_ATTEMPTS} times during this step.`);
      else {
        job.inflight = { index, attempts: (previous?.attempts ?? 0) + 1 };
        await store.save(job);
        try {
          result = await deps.execute(step, job, tabId => {
            job.inflight!.tabId = tabId;
            void store.save(job);
          });
        } catch (error) {
          result = errorResult(job, step, String(error));
        }
      }
      await store.addResult(job.id, index, result);
      results.push(result);
      deps.onProgress(await view(job, results.length), step, result);
      if (results.length < steps.length) await pause(job, interval);
    }
    const stopped = await store.stopRequested(job.id);
    let outcome: Outcome = {};
    let failure: string | undefined;
    try {
      outcome = buildOutcome(job, results, { stopped, interrupted }, await deps.history());
      await deps.persist(job, outcome);
    } catch (error) {
      failure = String(error);
    }
    await store.clear(job.id);
    await deps.onFinish(job, outcome, failure);
  }

  /** Continues the stored job; a no-op while it is already running. */
  function resume(): Promise<void> {
    // A call arriving while the loop is busy makes it look for a job once more.
    again = true;
    active ??= (async () => {
      try {
        while (again) {
          again = false;
          await loop();
        }
      } finally {
        active = undefined;
      }
    })();
    return active;
  }

  return {
    resume,
    async start(request: JobRequest): Promise<{ ok: boolean; error?: "busy" | "empty" }> {
      if (starting) return { ok: false, error: "busy" };
      starting = true;
      try {
        if (await store.load()) return { ok: false, error: "busy" };
        if (!buildSteps(request).length) return { ok: false, error: "empty" };
        await store.save({ id: crypto.randomUUID(), request, sessionId: await deps.sessionId(), createdAt: new Date().toISOString(), seriesId: crypto.randomUUID(), smokeRunId: crypto.randomUUID() });
        void resume();
        return { ok: true };
      } finally {
        starting = false;
      }
    },
    async stop() {
      const job = await store.load();
      if (!job) return;
      await store.requestStop(job.id);
      deps.onProgress(await view(job, (await store.results(job.id)).length));
      void resume();
    },
    async status(): Promise<JobView | null> {
      const job = await store.load();
      return job ? view(job, (await store.results(job.id)).length) : null;
    },
  };
}
