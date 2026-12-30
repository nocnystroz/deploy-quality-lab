import type { Language } from "./i18n";
import type { Action, Series } from "./types";
import { seriesMetricsVersion } from "./statistics";
import { tr } from "./i18n";

const describeAction = (action: Action) =>
  action.type === "click" ? `click ${action.selector} (${action.timeoutMs} ms)` : action.type === "wait" ? `wait ${action.durationMs} ms` : `scroll ${action.x},${action.y}`;

/** Names what makes two series incomparable; mirrors measurementContextKey. */
export function contextDifferences(left: Series, right: Series, lang: Language): string[] {
  const none = tr(lang, { en: "none", pl: "brak", de: "keine", fr: "aucun", es: "ninguno" });
  const describe = (series: Series): [string, string][] => {
    const p = series.profileSnapshot;
    const network = p.network;
    const viewport = p.viewport;
    return [
      ["URL", [...(p.urls ?? [])].sort().join(", ") || none],
      [tr(lang, { en: "metrics version", pl: "wersja metryk", de: "Metrikversion", fr: "version des métriques", es: "versión de métricas" }), String(seriesMetricsVersion(series))],
      [tr(lang, { en: "engine", pl: "silnik", de: "Engine", fr: "moteur", es: "motor" }), p.engine === "browser" ? "Chrome / CWV" : "HTTP fetch"],
      [tr(lang, { en: "aggregate", pl: "agregacja", de: "Aggregation", fr: "agrégation", es: "agregación" }), (series.aggregate === "p50" ? "median" : series.aggregate).toUpperCase()],
      [tr(lang, { en: "runs", pl: "runy", de: "Läufe", fr: "exécutions", es: "ejecuciones" }), String(p.runs)],
      ["cache", p.disableCache ? (tr(lang, { en: "disabled", pl: "wyłączony", de: "deaktiviert", fr: "désactivé", es: "desactivada" })) : (tr(lang, { en: "enabled", pl: "włączony", de: "aktiviert", fr: "activé", es: "activada" }))],
      ["User-Agent", p.userAgent || (tr(lang, { en: "default", pl: "domyślny", de: "Standard", fr: "par défaut", es: "predeterminado" }))],
      [tr(lang, { en: "blocked", pl: "blokady", de: "blockiert", fr: "bloqués", es: "bloqueados" }), (p.blockedPatterns ?? []).join(", ") || none],
      [tr(lang, { en: "interactions", pl: "interakcje", de: "Interaktionen", fr: "interactions", es: "interacciones" }), (p.actions ?? []).map(describeAction).join("; ") || none],
      [tr(lang, { en: "network (down/up/latency)", pl: "sieć (down/up/latency)", de: "Netzwerk (Down/Up/Latenz)", fr: "réseau (descendant/montant/latence)", es: "red (bajada/subida/latencia)" }), `${network?.downloadKbps ?? 0}/${network?.uploadKbps ?? 0}/${network?.latencyMs ?? 0}`],
      ["CPU", `×${p.cpuSlowdown ?? 1}`],
      ["viewport", `${viewport?.width ?? 1366}×${viewport?.height ?? 768} @${viewport?.deviceScaleFactor ?? 1}${viewport?.mobile ? " mobile" : ""}`],
      [tr(lang, { en: "warm-ups", pl: "warm-upy", de: "Warm-ups", fr: "préchauffages", es: "calentamientos" }), String(p.warmupRuns ?? 0)],
      [tr(lang, { en: "interval", pl: "interwał", de: "Intervall", fr: "intervalle", es: "intervalo" }), `${p.runIntervalMs ?? 1500} ms`],
      ["timeout", `${p.requestTimeoutMs ?? 30000} ms`],
    ];
  };
  const after = describe(right);
  return describe(left).flatMap(([name, value], i) => (value === after[i][1] ? [] : [`${name}: ${value} vs ${after[i][1]}`]));
}
