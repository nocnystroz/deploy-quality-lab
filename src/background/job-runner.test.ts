import { describe, expect, it } from "vitest";
import { createRunner, type JobStore, type RunnerDeps } from "./job-runner";
import type { Job, Outcome, StepResult } from "../shared/job";
import { newProfile } from "../shared/defaults";
import type { TestRun } from "../shared/types";

function memoryStore() {
  let job: Job | undefined;
  let stop: string | undefined;
  const results: StepResult[] = [];
  const store: JobStore = {
    load: async () => job && structuredClone(job),
    save: async value => { job = structuredClone(value); },
    results: async () => [...results],
    addResult: async (_, index, result) => { results[index] = result; },
    stopRequested: async id => stop === id,
    requestStop: async id => { stop = id; },
    clear: async () => { job = undefined; stop = undefined; results.length = 0; },
  };
  return store;
}

function setup(store: JobStore, overrides: Partial<RunnerDeps> = {}) {
  const executed: string[] = [];
  const closed: number[] = [];
  let finish: (outcome: Outcome) => void;
  const finished = new Promise<Outcome>(resolve => { finish = resolve; });
  const runner = createRunner({
    store,
    execute: async step => {
      if (step.kind === "smoke") throw new Error("unexpected");
      executed.push(`${step.kind}:${step.url}:${step.index}`);
      return { id: crypto.randomUUID(), url: step.url, index: step.index, startedAt: "", durationMs: 1, metrics: { totalMs: 100 } } satisfies TestRun;
    },
    sessionId: async () => "s1",
    history: async () => [],
    persist: async () => {},
    closeTab: async id => { closed.push(id); },
    sleep: async () => {},
    onStart: () => {},
    onProgress: () => {},
    onFinish: (_, outcome) => finish(outcome),
    ...overrides,
  });
  return { runner, executed, closed, finished };
}

const profile = () => ({ ...newProfile(), engine: "fetch" as const, urls: ["https://a.test/"], runs: 3 });
const request = () => ({ type: "series" as const, profile: profile(), kind: "before" as const, label: "x", lang: "en" as const });

describe("job runner", () => {
  it("runs a series to completion and rejects a second job meanwhile", async () => {
    const { runner, finished, executed } = setup(memoryStore());
    expect(await runner.start(request())).toEqual({ ok: true });
    expect((await runner.start(request())).error).toBe("busy");
    const { series } = await finished;
    expect(executed).toHaveLength(3);
    expect(series?.runs).toHaveLength(3);
    expect(series?.thresholdFailures).toEqual([]);
  });

  it("continues from the checkpoint after the worker is killed mid-step", async () => {
    const store = memoryStore();
    let calls = 0;
    const first = setup(store, {
      execute: async (step, _job, onTab) => {
        if (++calls === 2) { onTab(77); return new Promise<never>(() => {}); }
        return { id: "r1", url: "https://a.test/", index: 1, startedAt: "", durationMs: 1, metrics: { totalMs: 100 } };
      },
    });
    await first.runner.start(request());
    await new Promise(resolve => setTimeout(resolve, 10));
    const second = setup(store);
    await second.runner.resume();
    const { series } = await second.finished;
    expect(second.closed).toEqual([77]);
    expect(second.executed).toEqual(["measure:https://a.test/:2", "measure:https://a.test/:3"]);
    expect(series?.runs.map(run => run.index)).toEqual([1, 2, 3]);
  });

  it("saves a partial series on stop", async () => {
    const store = memoryStore();
    let runner: ReturnType<typeof setup>["runner"];
    const env = setup(store, { onProgress: view => { if (view.done === 1 && !view.stopRequested) void runner.stop(); }, sleep: () => new Promise(r => setTimeout(r, 1)) });
    runner = env.runner;
    await runner.start(request());
    const { series } = await env.finished;
    expect(series?.runs).toHaveLength(1);
    expect(series?.thresholdFailures.join()).toContain("stopped");
  });

  it("marks a job from an earlier browser session as interrupted instead of continuing", async () => {
    const store = memoryStore();
    await store.save({ id: "j", request: request(), sessionId: "old", createdAt: "", seriesId: "s", smokeRunId: "r", inflight: { index: 1, attempts: 1, tabId: 5 } });
    await store.addResult("j", 0, { id: "r1", url: "https://a.test/", index: 1, startedAt: "", durationMs: 1, metrics: { totalMs: 100 } });
    const env = setup(store);
    await env.runner.resume();
    const { series } = await env.finished;
    expect(env.executed).toEqual([]);
    expect(env.closed).toEqual([]);
    expect(series?.thresholdFailures.join()).toContain("interrupted");
  });

  it("gives up on a step that repeatedly kills the worker", async () => {
    const store = memoryStore();
    await store.save({ id: "j", request: request(), sessionId: "s1", createdAt: "", seriesId: "s", smokeRunId: "r", inflight: { index: 0, attempts: 3 } });
    const env = setup(store);
    await env.runner.resume();
    const { series } = await env.finished;
    expect(env.executed).toHaveLength(2);
    expect(series?.runs[0].error).toContain("restarted");
  });
});
