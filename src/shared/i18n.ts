export const languages = ["en", "pl", "de", "fr", "es", "pt", "it", "ja", "tr"] as const;
export type Language = (typeof languages)[number];

/** Picks the text for a language; the type requires every language to be present. */
export const tr = <T>(lang: Language, text: Record<Language, T>): T => text[lang];

/** Matches the browser language; English for every language without a translation. */
export function detectLanguage(browserLanguage: string): Language {
  const code = browserLanguage.toLowerCase().split(/[-_]/)[0];
  return languages.find(language => language === code) ?? "en";
}

/** The language chosen in the panel, otherwise the browser's. */
export async function preferredLanguage(): Promise<Language> {
  const { language } = await chrome.storage.local.get("language");
  return languages.find(item => item === language) ?? detectLanguage(chrome.i18n.getUILanguage());
}
