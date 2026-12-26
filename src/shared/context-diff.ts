import type { Language } from "../sidepanel/i18n";
import type { Action, Series } from "./types";
import { seriesMetricsVersion } from "./statistics";

const describeAction = (action: Action) =>
  action.type === "click" ? `click ${action.selector} (${action.timeoutMs} ms)` : action.type === "wait" ? `wait ${action.durationMs} ms` : `scroll ${action.x},${action.y}`;

/** Names what makes two series incomparable; mirrors measurementContextKey. */
export function contextDifferences(left: Series, right: Series, lang: Language): string[] {
  const pl = lang === "pl";
  const none = pl ? "brak" : "none";
  const describe = (series: Series): [string, string][] => {
    const p = series.profileSnapshot;
    const network = p.network;
    const viewport = p.viewport;
    return [
      ["URL", [...(p.urls ?? [])].sort().join(", ") || none],
      [pl ? "wersja metryk" : "metrics version", String(seriesMetricsVersion(series))],
      [pl ? "silnik" : "engine", p.engine === "browser" ? "Chrome / CWV" : "HTTP fetch"],
      [pl ? "agregacja" : "aggregate", (series.aggregate === "p50" ? "median" : series.aggregate).toUpperCase()],
      [pl ? "runy" : "runs", String(p.runs)],
      ["cache", p.disableCache ? (pl ? "wyłączony" : "disabled") : (pl ? "włączony" : "enabled")],
      ["User-Agent", p.userAgent || (pl ? "domyślny" : "default")],
      [pl ? "blokady" : "blocked", (p.blockedPatterns ?? []).join(", ") || none],
      [pl ? "interakcje" : "interactions", (p.actions ?? []).map(describeAction).join("; ") || none],
      [pl ? "sieć (down/up/latency)" : "network (down/up/latency)", `${network?.downloadKbps ?? 0}/${network?.uploadKbps ?? 0}/${network?.latencyMs ?? 0}`],
      ["CPU", `×${p.cpuSlowdown ?? 1}`],
      ["viewport", `${viewport?.width ?? 1366}×${viewport?.height ?? 768} @${viewport?.deviceScaleFactor ?? 1}${viewport?.mobile ? " mobile" : ""}`],
      [pl ? "warm-upy" : "warm-ups", String(p.warmupRuns ?? 0)],
      [pl ? "interwał" : "interval", `${p.runIntervalMs ?? 1500} ms`],
      ["timeout", `${p.requestTimeoutMs ?? 30000} ms`],
    ];
  };
  const after = describe(right);
  return describe(left).flatMap(([name, value], i) => (value === after[i][1] ? [] : [`${name}: ${value} vs ${after[i][1]}`]));
}
