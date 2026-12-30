import { tr } from "./i18n";
import type { Language as Lang } from "./i18n";

/** Pozostałe wtyczki autora — strony narzędzi na ion301.com. */
export const otherExtensions = (lang: Lang) => {
  const base = tr(lang, { en: "https://ion301.com/en/tools", pl: "https://ion301.com/pl/narzedzia", de: "https://ion301.com/en/tools", fr: "https://ion301.com/en/tools", es: "https://ion301.com/en/tools", pt: "https://ion301.com/en/tools", ja: "https://ion301.com/en/tools", it: "https://ion301.com/en/tools", tr: "https://ion301.com/en/tools" });
  return [
    { name: "Ion SEO", about: tr(lang, { en: "SEO analysis of the current page", pl: "analiza SEO bieżącej strony", de: "SEO-Analyse der aktuellen Seite", fr: "analyse SEO de la page actuelle", es: "análisis SEO de la página actual", pt: "análise de SEO da página atual", ja: "表示中ページの SEO 分析", it: "analisi SEO della pagina corrente", tr: "geçerli sayfanın SEO analizi" }), url: `${base}/ion-seo/` },
    { name: "IonScrape", about: tr(lang, { en: "no-code data scraper", pl: "scraper danych bez kodowania", de: "Daten-Scraper ohne Programmieren", fr: "extracteur de données sans code", es: "extractor de datos sin código", pt: "coletor de dados sem código", ja: "コード不要のデータ収集ツール", it: "estrattore di dati senza codice", tr: "kodsuz veri kazıyıcı" }), url: `${base}/ionscrape/` },
  ];
};
