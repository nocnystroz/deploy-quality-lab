import { describe, expect, it } from "vitest";
import { seoChecks } from "./seo";
import { indexingFailure, seoFailure } from "./smoke-messages";

describe("smoke messages", () => {
  it("says plainly that the page has a noindex", () => {
    expect(indexingFailure("noindex, follow", "meta", "pl")).toBe("SEO: strona ma noindex (meta robots).");
    expect(indexingFailure("noindex, follow", "meta", "en")).toBe("SEO: the page is set to noindex (meta robots).");
    expect(indexingFailure("none", "header", "pl")).toBe("SEO: strona ma noindex i nofollow (nagłówek X-Robots-Tag).");
    expect(indexingFailure("nofollow", "meta", "pl")).toBe("SEO: strona ma nofollow (meta robots).");
  });
  it("has a sentence without internal identifiers for every check", () => {
    for (const check of seoChecks)
      if (check !== "indexable")
        for (const lang of ["pl", "en"] as const)
          expect(seoFailure(check, lang)).not.toMatch(/missing or empty|metaDescription|htmlLang|canonicalSelf/);
  });
});
