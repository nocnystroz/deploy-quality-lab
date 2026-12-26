import type { SmokeRun, SmokeSuite } from "./types";

export const SCHEDULE_PREFIX = "smoke:";
export const schedulePeriods = [15, 60, 360, 1440];
/** Scheduled runs kept per suite, so unattended checks do not grow storage without limit. */
export const SCHEDULED_RUNS_KEPT = 30;

/** Alarm changes needed to match the suites. Unchanged alarms are left alone so their timers keep running. */
export function planAlarms(suites: SmokeSuite[], alarms: { name: string; periodInMinutes?: number }[]) {
  const wanted = new Map(suites.flatMap(suite => (suite.schedule ? [[SCHEDULE_PREFIX + suite.id, suite.schedule.periodMinutes] as const] : [])));
  return {
    create: [...wanted].filter(([name, period]) => alarms.find(alarm => alarm.name === name)?.periodInMinutes !== period),
    clear: alarms.filter(alarm => alarm.name.startsWith(SCHEDULE_PREFIX) && !wanted.has(alarm.name)).map(alarm => alarm.name),
  };
}

export function expiredScheduledRuns(runs: SmokeRun[], suiteId: string): SmokeRun[] {
  return runs
    .filter(run => run.suiteId === suiteId && run.trigger === "schedule")
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(SCHEDULED_RUNS_KEPT);
}
