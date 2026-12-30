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
  run: { pl: ["run", "runy", "runów"], en: ["run", "runs"], de: ["Lauf", "Läufe"], fr: ["exécution", "exécutions"], es: ["ejecución", "ejecuciones"], pt: ["execução", "execuções"], ja: ["回の実行", "回の実行"], it: ["esecuzione", "esecuzioni"], tr: ["çalıştırma", "çalıştırma"] },
  series: { pl: ["seria", "serie", "serii"], en: ["series", "series"], de: ["Serie", "Serien"], fr: ["série", "séries"], es: ["serie", "series"], pt: ["série", "série"], ja: ["件のシリーズ", "件のシリーズ"], it: ["serie", "serie"], tr: ["seri", "seri"] },
  request: { pl: ["żądanie", "żądania", "żądań"], en: ["request", "requests"], de: ["Anfrage", "Anfragen"], fr: ["requête", "requêtes"], es: ["solicitud", "solicitudes"], pt: ["requisição", "requisições"], ja: ["件のリクエスト", "件のリクエスト"], it: ["richiesta", "richieste"], tr: ["istek", "istek"] },
  httpError: { pl: ["błąd HTTP", "błędy HTTP", "błędów HTTP"], en: ["HTTP error", "HTTP errors"], de: ["HTTP-Fehler", "HTTP-Fehler"], fr: ["erreur HTTP", "erreurs HTTP"], es: ["error HTTP", "errores HTTP"], pt: ["erro HTTP", "erros HTTP"], ja: ["件の HTTP エラー", "件の HTTP エラー"], it: ["errore HTTP", "errori HTTP"], tr: ["HTTP hatası", "HTTP hatası"] },
  resource: { pl: ["zasób", "zasoby", "zasobów"], en: ["resource", "resources"], de: ["Ressource", "Ressourcen"], fr: ["ressource", "ressources"], es: ["recurso", "recursos"], pt: ["recurso", "recursos"], ja: ["件のリソース", "件のリソース"], it: ["risorsa", "risorse"], tr: ["kaynak", "kaynak"] },
  character: { pl: ["znak", "znaki", "znaków"], en: ["character", "characters"], de: ["Zeichen", "Zeichen"], fr: ["caractère", "caractères"], es: ["carácter", "caracteres"], pt: ["caractere", "caracteres"], ja: ["文字", "文字"], it: ["carattere", "caratteri"], tr: ["karakter", "karakter"] },
} as const;

/** "5 runów", "1 request". */
export function counted(count: number, noun: keyof typeof nouns, lang: Language): string {
  const word = lang === "pl" ? plPlural(count, nouns[noun].pl) : nouns[noun][lang][count === 1 || ((lang === "fr" || lang === "pt") && count === 0) ? 0 : 1];
  return `${count} ${word}`;
}
