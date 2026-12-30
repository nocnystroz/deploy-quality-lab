import type { SeoCheck } from "./types";
import { tr } from "./i18n";

import type { Language as Lang } from "./i18n";

/** Why a SEO check failed, as a sentence; "indexable" has its own wording in indexingFailure. */
const seo: Record<Exclude<SeoCheck, "indexable">, Record<Lang, string>> = {
  title: { pl: "brak tytułu strony (title)", en: "the page has no title", de: "die Seite hat keinen Titel (title)", fr: "la page n’a pas de balise title", es: "la página no tiene título (title)" },
  metaDescription: { pl: "brak meta description", en: "the page has no meta description", de: "keine Meta Description vorhanden", fr: "la page n’a pas de meta description", es: "la página no tiene meta description" },
  canonical: { pl: "brak adresu canonical", en: "the page has no canonical link", de: "kein Canonical-Link vorhanden", fr: "la page n’a pas de lien canonical", es: "la página no tiene enlace canonical" },
  hreflang: { pl: "brak znaczników hreflang", en: "the page has no hreflang links", de: "keine hreflang-Links vorhanden", fr: "la page n’a pas de liens hreflang", es: "la página no tiene enlaces hreflang" },
  robots: { pl: "brak meta robots", en: "the page has no robots meta tag", de: "kein Meta-robots-Tag vorhanden", fr: "la page n’a pas de balise meta robots", es: "la página no tiene etiqueta meta robots" },
  htmlLang: { pl: "brak atrybutu lang w <html>", en: "the <html> element has no lang attribute", de: "dem <html>-Element fehlt das Attribut lang", fr: "l’élément <html> n’a pas d’attribut lang", es: "el elemento <html> no tiene atributo lang" },
  h1: { pl: "strona powinna mieć dokładnie jeden niepusty nagłówek H1", en: "the page must have exactly one non-empty H1", de: "die Seite muss genau eine nicht leere H1 haben", fr: "la page doit avoir exactement un H1 non vide", es: "la página debe tener exactamente un H1 no vacío" },
  canonicalSelf: { pl: "canonical nie wskazuje na tę stronę", en: "the canonical link does not point to this page", de: "der Canonical zeigt nicht auf diese Seite", fr: "le canonical ne pointe pas vers cette page", es: "el canonical no apunta a esta página" },
  hreflangXDefault: { pl: "brak hreflang x-default", en: "hreflang x-default is missing", de: "hreflang x-default fehlt", fr: "hreflang x-default est absent", es: "falta hreflang x-default" },
  hreflangReciprocal: { pl: "hreflang bez linków zwrotnych", en: "hreflang links are not reciprocal", de: "hreflang-Links sind nicht gegenseitig", fr: "les liens hreflang ne sont pas réciproques", es: "los enlaces hreflang no son recíprocos" },
  titleLength: { pl: "długość tytułu poza ustawionym zakresem", en: "title length is outside the configured range", de: "Titellänge außerhalb des eingestellten Bereichs", fr: "longueur du title hors de la plage définie", es: "la longitud del título está fuera del rango configurado" },
  metaDescriptionLength: { pl: "długość meta description poza ustawionym zakresem", en: "meta description length is outside the configured range", de: "Länge der Meta Description außerhalb des eingestellten Bereichs", fr: "longueur de la meta description hors de la plage définie", es: "la longitud de la meta description está fuera del rango configurado" },
  robotsTxt: { pl: "brak poprawnego pliku robots.txt", en: "no valid robots.txt file", de: "keine gültige robots.txt-Datei", fr: "aucun fichier robots.txt valide", es: "no hay un archivo robots.txt válido" },
  sitemapXml: { pl: "brak poprawnego pliku sitemap.xml", en: "no valid sitemap.xml file", de: "keine gültige sitemap.xml-Datei", fr: "aucun fichier sitemap.xml valide", es: "no hay un archivo sitemap.xml válido" },
};

export const seoFailure = (check: Exclude<SeoCheck, "indexable">, lang: Lang): string => `SEO: ${seo[check][lang]}.`;

/** Names the blocking directives, so that a noindex is not reported as a "missing" value. */
export function indexingFailure(directives: string, source: "meta" | "header", lang: Lang): string {
  const found = [
    /\b(noindex|none)\b/i.test(directives) ? "noindex" : "",
    /\b(nofollow|none)\b/i.test(directives) ? "nofollow" : "",
  ].filter(Boolean).join(tr(lang, { en: " and ", pl: " i ", de: " und ", fr: " et ", es: " y " })) || "noindex";
  const where = source === "meta" ? "meta robots" : tr(lang, { en: "X-Robots-Tag header", pl: "nagłówek X-Robots-Tag", de: "X-Robots-Tag-Header", fr: "en-tête X-Robots-Tag", es: "cabecera X-Robots-Tag" });
  return tr(lang, { en: `SEO: the page is set to ${found} (${where}).`, pl: `SEO: strona ma ${found} (${where}).`, de: `SEO: Die Seite ist auf ${found} gesetzt (${where}).`, fr: `SEO : la page est en ${found} (${where}).`, es: `SEO: la página está configurada como ${found} (${where}).` });
}
