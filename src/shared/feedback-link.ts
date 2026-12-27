type Lang = "pl" | "en";

const ISSUES = "https://github.com/nocnystroz/deploy-quality-lab/issues/new";

/** ID z Chrome Web Store (32 litery a–p). Puste = bez linku „Oceń” i bez paska z prośbą o ocenę. */
const STORE_ID = "dpbafdjpabheadgdfihnmkajhljcppne";

export const storeReviewUrl = (id: string = STORE_ID) =>
  /^[a-p]{32}$/.test(id) ? `https://chromewebstore.google.com/detail/${id}/reviews` : undefined;

export const contactUrl = (lang: Lang) =>
  lang === "pl" ? "https://ion301.com/pl/kontakt/" : "https://ion301.com/en/contact/";

/** Zgłoszenie na GitHubie z wypełnioną wersją i przeglądarką — bez testowanych adresów ani wyników. */
export function bugReportUrl(lang: Lang, version: string, userAgent: string) {
  const body = lang === "pl"
    ? "Co się stało?\n\n\nJak to powtórzyć?\n\n\nCzego oczekiwałeś(-aś)?\n\n\n---\n"
    : "What happened?\n\n\nSteps to reproduce\n\n\nWhat did you expect?\n\n\n---\n";
  return `${ISSUES}?${new URLSearchParams({ body: `${body}Deploy Quality Lab ${version}\n${userAgent}\n` })}`;
}
