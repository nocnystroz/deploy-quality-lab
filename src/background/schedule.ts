/** Scheduled smoke runs through chrome.alarms; disabled unless a saved suite opts in. */
import { jobHooks, runner } from "./jobs";
import { db } from "../shared/db";
import { expiredScheduledRuns, planAlarms, SCHEDULE_PREFIX } from "../shared/schedule";

const PENDING = "pendingSchedules";

const pending = async () => ((await chrome.storage.local.get(PENDING))[PENDING] ?? []) as string[];

export async function syncSchedules(): Promise<void> {
  const plan = planAlarms(await db.smokeSuites.list(), await chrome.alarms.getAll());
  for (const name of plan.clear) await chrome.alarms.clear(name);
  for (const [name, periodInMinutes] of plan.create) await chrome.alarms.create(name, { periodInMinutes });
}

/** Starts the next due suite; while another job runs, the rest waits in storage. */
export async function runPending(): Promise<void> {
  const [suiteId, ...rest] = await pending();
  if (!suiteId) return;
  const suite = (await db.smokeSuites.list()).find(item => item.id === suiteId);
  if (suite?.schedule) {
    const { language } = await chrome.storage.local.get({ language: "pl" });
    const started = await runner.start({ type: "smoke", suite, trigger: "schedule", lang: language === "en" ? "en" : "pl" });
    if (!started.ok && started.error === "busy") return;
    for (const run of expiredScheduledRuns(await db.smokeRuns.list(), suiteId)) await db.smokeRuns.delete(run.id);
  }
  await chrome.storage.local.set({ [PENDING]: rest });
  if (!suite?.schedule) await runPending();
}

async function due(suiteId: string) {
  const queue = await pending();
  if (!queue.includes(suiteId)) await chrome.storage.local.set({ [PENDING]: [...queue, suiteId] });
  await runPending();
}

jobHooks.finished = runPending;
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name.startsWith(SCHEDULE_PREFIX)) void due(alarm.name.slice(SCHEDULE_PREFIX.length));
});
// Alarms are not guaranteed to survive a browser restart or an update.
void syncSchedules().then(runPending);
