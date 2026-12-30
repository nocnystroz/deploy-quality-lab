import type { Language } from "./i18n";

/** Polish noun form for a count: [1 run, 2–4 runy, 5+ runów]. */
export function plPlural(count: number, [one, few, many]: readonly [string, string, string]): string {
  const n = Math.abs(count);
  if (n === 1) return one;
  const last = n % 10;
  const teens = n % 100;
  return last >= 2 && last <= 4 && (teens < 12 || teens > 14) ? few : many;
}

const nouns = {
  run: { pl: ["run", "runy", "runów"], en: ["run", "runs"], de: ["Lauf", "Läufe"], fr: ["exécution", "exécutions"], es: ["ejecución", "ejecuciones"] },
  series: { pl: ["seria", "serie", "serii"], en: ["series", "series"], de: ["Serie", "Serien"], fr: ["série", "séries"], es: ["serie", "series"] },
  request: { pl: ["żądanie", "żądania", "żądań"], en: ["request", "requests"], de: ["Anfrage", "Anfragen"], fr: ["requête", "requêtes"], es: ["solicitud", "solicitudes"] },
  httpError: { pl: ["błąd HTTP", "błędy HTTP", "błędów HTTP"], en: ["HTTP error", "HTTP errors"], de: ["HTTP-Fehler", "HTTP-Fehler"], fr: ["erreur HTTP", "erreurs HTTP"], es: ["error HTTP", "errores HTTP"] },
  resource: { pl: ["zasób", "zasoby", "zasobów"], en: ["resource", "resources"], de: ["Ressource", "Ressourcen"], fr: ["ressource", "ressources"], es: ["recurso", "recursos"] },
  character: { pl: ["znak", "znaki", "znaków"], en: ["character", "characters"], de: ["Zeichen", "Zeichen"], fr: ["caractère", "caractères"], es: ["carácter", "caracteres"] },
} as const;

/** "5 runów", "1 request". */
export function counted(count: number, noun: keyof typeof nouns, lang: Language): string {
  const word = lang === "pl" ? plPlural(count, nouns[noun].pl) : nouns[noun][lang][count === 1 || (lang === "fr" && count === 0) ? 0 : 1];
  return `${count} ${word}`;
}
