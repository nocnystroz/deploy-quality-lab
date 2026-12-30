import type { Language } from "./i18n";
import type { SmokeRun } from "./types";
import { tr } from "./i18n";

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

export function diffLines(diff: SmokeDiff, lang: Language): string[] {
  const labels = tr(lang, {
    en: ["New failures", "Fixed", "Still failing", "Failing differently"],
    pl: ["Nowe błędy", "Naprawione", "Nadal błędne", "Błędne z innego powodu"],
    de: ["Neue Fehler", "Behoben", "Weiterhin fehlerhaft", "Aus anderem Grund fehlerhaft"],
    fr: ["Nouveaux échecs", "Corrigés", "Toujours en échec", "En échec pour une autre raison"],
    es: ["Fallos nuevos", "Corregidos", "Siguen fallando", "Fallan por otro motivo"],
  pt: ["Novas falhas", "Corrigidos", "Ainda com falha", "Falhando por outro motivo"],
  ja: ["新しいエラー", "修正済み", "引き続き失敗", "別の理由で失敗"],
  it: ["Nuovi errori", "Risolti", "Ancora in errore", "In errore per un altro motivo"],
  tr: ["Yeni hatalar", "Düzeltilenler", "Hâlâ başarısız", "Farklı nedenle başarısız"],
  });
  const lines = [diff.newFailures, diff.fixed, diff.stillFailing, diff.changed]
    .flatMap((names, i) => (names.length ? [`${labels[i]}: ${names.join(", ")}`] : []));
  return lines.length ? lines : [tr(lang, { en: "No changes — no failures.", pl: "Bez zmian — brak błędów.", de: "Keine Änderungen – keine Fehler.", fr: "Aucun changement — aucun échec.", es: "Sin cambios: no hay fallos.", pt: "Sem alterações — nenhuma falha.", ja: "変化なし。エラーはありません。", it: "Nessuna modifica: nessun errore.", tr: "Değişiklik yok — hata yok." })];
}
