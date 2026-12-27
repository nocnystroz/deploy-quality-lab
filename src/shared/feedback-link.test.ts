import { describe, expect, it } from "vitest";
import { bugReportUrl, contactUrl, storeReviewUrl } from "./feedback-link";

describe("bug report links", () => {
  it("prefills version and browser in the chosen language", () => {
    const url = new URL(bugReportUrl("pl", "0.1.0.76", "Chrome/140 & co"));
    expect(url.origin + url.pathname).toBe("https://github.com/nocnystroz/deploy-quality-lab/issues/new");
    expect(url.searchParams.get("body")).toContain("Co się stało?");
    expect(url.searchParams.get("body")).toContain("Deploy Quality Lab 0.1.0.76\nChrome/140 & co");
    expect(new URL(bugReportUrl("en", "1", "x")).searchParams.get("body")).toContain("What happened?");
  });
  it("links store reviews only for a valid extension ID", () => {
    const id = "abcdefghijklmnopabcdefghijklmnop";
    expect(storeReviewUrl(id)).toBe(`https://chromewebstore.google.com/detail/${id}/reviews`);
    expect(storeReviewUrl("")).toBeUndefined();
    expect(storeReviewUrl("<ID_WTYCZKI>")).toBeUndefined();
  });
  it("links the contact form for the language", () => {
    expect(contactUrl("pl")).toContain("/pl/kontakt/");
    expect(contactUrl("en")).toContain("/en/contact/");
  });
});

describe("store review link", () => {
  it("is configured with the published extension ID", () => {
    expect(storeReviewUrl()).toBe("https://chromewebstore.google.com/detail/dpbafdjpabheadgdfihnmkajhljcppne/reviews");
  });
});
