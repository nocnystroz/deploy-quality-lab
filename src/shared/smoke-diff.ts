import type { SmokeRun } from "./types";

export interface SmokeDiff {
  previousAt: string;
  newFailures: string[];
  fixed: string[];
  stillFailing: string[];
  /** Still failing, but for different reasons. */
  changed: string[];
}

/** The newest run of the same suite made before the given one. */
export function previousRun(runs: SmokeRun[], current: SmokeRun): SmokeRun | undefined {
  return runs
    .filter(run => run.suiteId === current.suiteId && run.id !== current.id && run.createdAt < current.createdAt)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
}

/** Compares cases present in both runs; a case without an earlier result counts as new when it fails. */
export function diffSmokeRuns(previous: SmokeRun, current: SmokeRun): SmokeDiff {
  const diff: SmokeDiff = { previousAt: previous.createdAt, newFailures: [], fixed: [], stillFailing: [], changed: [] };
  for (const result of current.results) {
    const before = previous.results.find(item => item.caseId === result.caseId);
    if (result.status === "passed") {
      if (before?.status === "failed") diff.fixed.push(result.caseName);
    } else if (before?.status !== "failed") diff.newFailures.push(result.caseName);
    else {
      // Numbers (timings, lengths, line numbers) vary between runs without the problem changing.
      const key = (failures: string[]) => failures.map(text => text.replace(/\d+/g, "#")).sort().join("\n");
      (key(before.failures) === key(result.failures) ? diff.stillFailing : diff.changed).push(result.caseName);
    }
  }
  return diff;
}

export function diffLines(diff: SmokeDiff, lang: "pl" | "en"): string[] {
  const labels = lang === "pl"
    ? ["Nowe błędy", "Naprawione", "Nadal błędne", "Błędne z innego powodu"]
    : ["New failures", "Fixed", "Still failing", "Failing differently"];
  const lines = [diff.newFailures, diff.fixed, diff.stillFailing, diff.changed]
    .flatMap((names, i) => (names.length ? [`${labels[i]}: ${names.join(", ")}`] : []));
  return lines.length ? lines : [lang === "pl" ? "Bez zmian — brak błędów." : "No changes — no failures."];
}
