import { tr } from "./i18n";
import type { Language as Lang } from "./i18n";

const ISSUES = "https://github.com/nocnystroz/deploy-quality-lab/issues/new";

/** ID z Chrome Web Store (32 litery a–p). Puste = bez linku „Oceń” i bez paska z prośbą o ocenę. */
const STORE_ID = "dpbafdjpabheadgdfihnmkajhljcppne";

export const storeReviewUrl = (id: string = STORE_ID) =>
  /^[a-p]{32}$/.test(id) ? `https://chromewebstore.google.com/detail/${id}/reviews` : undefined;

export const contactUrl = (lang: Lang) =>
  tr(lang, { en: "https://ion301.com/en/contact/", pl: "https://ion301.com/pl/kontakt/", de: "https://ion301.com/en/contact/", fr: "https://ion301.com/en/contact/", es: "https://ion301.com/en/contact/", pt: "https://ion301.com/en/contact/", ja: "https://ion301.com/en/contact/", it: "https://ion301.com/en/contact/", tr: "https://ion301.com/en/contact/" });

/** Zgłoszenie na GitHubie z wypełnioną wersją i przeglądarką — bez testowanych adresów ani wyników. */
export function bugReportUrl(lang: Lang, version: string, userAgent: string) {
  const body = tr(lang, { en: "What happened?\n\n\nSteps to reproduce\n\n\nWhat did you expect?\n\n\n---\n", pl: "Co się stało?\n\n\nJak to powtórzyć?\n\n\nCzego oczekiwałeś(-aś)?\n\n\n---\n", de: "Was ist passiert?\n\n\nSchritte zum Reproduzieren\n\n\nWas hast du erwartet?\n\n\n---\n", fr: "Que s’est-il passé ?\n\n\nÉtapes pour reproduire\n\n\nQu’attendiez-vous ?\n\n\n---\n", es: "¿Qué ha pasado?\n\n\nPasos para reproducirlo\n\n\n¿Qué esperabas?\n\n\n---\n", pt: "O que aconteceu?\n\n\nPassos para reproduzir\n\n\nO que você esperava?\n\n\n---\n", ja: "何が起きましたか？\n\n\n再現手順\n\n\n期待していた動作は？\n\n\n---\n", it: "Che cosa è successo?\n\n\nPassaggi per riprodurlo\n\n\nChe cosa ti aspettavi?\n\n\n---\n", tr: "Ne oldu?\n\n\nYeniden oluşturma adımları\n\n\nNe bekliyordunuz?\n\n\n---\n" });
  return `${ISSUES}?${new URLSearchParams({ body: `${body}Deploy Quality Lab ${version}\n${userAgent}\n` })}`;
}
