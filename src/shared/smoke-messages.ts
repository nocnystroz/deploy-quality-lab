import type { SeoCheck } from "./types";

type Lang = "pl" | "en";

/** Why a SEO check failed, as a sentence; "indexable" has its own wording in indexingFailure. */
const seo: Record<Exclude<SeoCheck, "indexable">, Record<Lang, string>> = {
  title: { pl: "brak tytułu strony (title)", en: "the page has no title" },
  metaDescription: { pl: "brak meta description", en: "the page has no meta description" },
  canonical: { pl: "brak adresu canonical", en: "the page has no canonical link" },
  hreflang: { pl: "brak znaczników hreflang", en: "the page has no hreflang links" },
  robots: { pl: "brak meta robots", en: "the page has no robots meta tag" },
  htmlLang: { pl: "brak atrybutu lang w <html>", en: "the <html> element has no lang attribute" },
  h1: { pl: "strona powinna mieć dokładnie jeden niepusty nagłówek H1", en: "the page must have exactly one non-empty H1" },
  canonicalSelf: { pl: "canonical nie wskazuje na tę stronę", en: "the canonical link does not point to this page" },
  hreflangXDefault: { pl: "brak hreflang x-default", en: "hreflang x-default is missing" },
  hreflangReciprocal: { pl: "hreflang bez linków zwrotnych", en: "hreflang links are not reciprocal" },
  titleLength: { pl: "długość tytułu poza ustawionym zakresem", en: "title length is outside the configured range" },
  metaDescriptionLength: { pl: "długość meta description poza ustawionym zakresem", en: "meta description length is outside the configured range" },
  robotsTxt: { pl: "brak poprawnego pliku robots.txt", en: "no valid robots.txt file" },
  sitemapXml: { pl: "brak poprawnego pliku sitemap.xml", en: "no valid sitemap.xml file" },
};

export const seoFailure = (check: Exclude<SeoCheck, "indexable">, lang: Lang): string => `SEO: ${seo[check][lang]}.`;

/** Names the blocking directives, so that a noindex is not reported as a "missing" value. */
export function indexingFailure(directives: string, source: "meta" | "header", lang: Lang): string {
  const found = [
    /\b(noindex|none)\b/i.test(directives) ? "noindex" : "",
    /\b(nofollow|none)\b/i.test(directives) ? "nofollow" : "",
  ].filter(Boolean).join(lang === "pl" ? " i " : " and ") || "noindex";
  const where = source === "meta" ? "meta robots" : lang === "pl" ? "nagłówek X-Robots-Tag" : "X-Robots-Tag header";
  return lang === "pl" ? `SEO: strona ma ${found} (${where}).` : `SEO: the page is set to ${found} (${where}).`;
}
