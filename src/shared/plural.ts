/** Polish noun form for a count: [1 run, 2–4 runy, 5+ runów]. */
export function plPlural(count: number, [one, few, many]: readonly [string, string, string]): string {
  const n = Math.abs(count);
  if (n === 1) return one;
  const last = n % 10;
  const teens = n % 100;
  return last >= 2 && last <= 4 && (teens < 12 || teens > 14) ? few : many;
}

const nouns = {
  run: { pl: ["run", "runy", "runów"], en: ["run", "runs"] },
  series: { pl: ["seria", "serie", "serii"], en: ["series", "series"] },
  request: { pl: ["żądanie", "żądania", "żądań"], en: ["request", "requests"] },
  httpError: { pl: ["błąd HTTP", "błędy HTTP", "błędów HTTP"], en: ["HTTP error", "HTTP errors"] },
  resource: { pl: ["zasób", "zasoby", "zasobów"], en: ["resource", "resources"] },
  character: { pl: ["znak", "znaki", "znaków"], en: ["character", "characters"] },
} as const;

/** "5 runów", "1 request". */
export function counted(count: number, noun: keyof typeof nouns, lang: "pl" | "en"): string {
  const word = lang === "pl" ? plPlural(count, nouns[noun].pl) : nouns[noun].en[count === 1 ? 0 : 1];
  return `${count} ${word}`;
}
