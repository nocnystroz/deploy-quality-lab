type Lang = "pl" | "en";

/** Pozostałe wtyczki autora — strony narzędzi na ion301.com. */
export const otherExtensions = (lang: Lang) => {
  const base = lang === "pl" ? "https://ion301.com/pl/narzedzia" : "https://ion301.com/en/tools";
  return [
    { name: "Ion SEO", about: lang === "pl" ? "analiza SEO bieżącej strony" : "SEO analysis of the current page", url: `${base}/ion-seo/` },
    { name: "IonScrape", about: lang === "pl" ? "scraper danych bez kodowania" : "no-code data scraper", url: `${base}/ionscrape/` },
  ];
};
