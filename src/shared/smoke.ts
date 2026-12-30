import type { Language } from "./i18n";
import type { SmokeSuite } from "./types";
import { tr } from "./i18n";

export function newSmokeSuite(lang: Language = "en"): SmokeSuite {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: tr(lang, { en: "New smoke suite", pl: "Nowy smoke suite", de: "Neue Smoke-Suite", fr: "Nouvelle suite smoke", es: "Nueva suite smoke", pt: "Nova suíte smoke", ja: "新しいスモークスイート", it: "Nuova suite smoke", tr: "Yeni smoke paketi" }),
    baseUrl: "https://example.com",
    blockedPatterns: [],
    requestTimeoutMs: 30_000,
    seoRules: {
      titleMinLength: 10,
      titleMaxLength: 60,
      descriptionMinLength: 70,
      descriptionMaxLength: 160,
    },
    cases: [
      {
        id: crypto.randomUUID(),
        name: tr(lang, { en: "Home page", pl: "Strona główna", de: "Startseite", fr: "Page d’accueil", es: "Página de inicio", pt: "Página inicial", ja: "トップページ", it: "Pagina iniziale", tr: "Ana sayfa" }),
        path: "/",
        expectedStatus: 200,
        actions: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

/** For suites made before the error checks existed: keep them off unless explicitly set. */
export function ignoreUnsetErrorChecks(suite: SmokeSuite): SmokeSuite {
  return {
    ...suite,
    cases: suite.cases.map((item) => ({
      ...item,
      ignoreJsErrors: item.ignoreJsErrors ?? true,
      ignoreConsoleErrors: item.ignoreConsoleErrors ?? true,
      ignoreFailedRequests: item.ignoreFailedRequests ?? true,
    })),
  };
}

/** Written to exported JSON; files without it predate the error checks. */
export const SUITE_FORMAT = 2;

export function exportSuiteJson(suite: SmokeSuite): string {
  return JSON.stringify({ formatVersion: SUITE_FORMAT, ...suite }, null, 2);
}

export function importSuiteJson(text: string): SmokeSuite {
  const { formatVersion, ...parsed } = JSON.parse(text) as SmokeSuite & { formatVersion?: number };
  const suite = { ...newSmokeSuite(), ...parsed };
  const now = new Date().toISOString();
  return {
    ...(formatVersion === undefined ? ignoreUnsetErrorChecks(suite) : suite),
    schedule: undefined,
    id: crypto.randomUUID(),
    name: `${parsed.name} (import)`,
    createdAt: now,
    updatedAt: now,
  };
}

export function smokeUrl(suite: SmokeSuite, path: string): string {
  return new URL(path, suite.baseUrl).toString();
}
export interface SmokeErrors {
  base?: string;
  name?: string;
  cases?: string;
  seo?: string;
  /** Messages for individual scenarios, by case id. */
  byCase: Record<string, string[]>;
}

export function smokeErrors(suite: SmokeSuite, lang: Language = "en"): SmokeErrors {
  const errors: SmokeErrors = { byCase: {} };
  try {
    new URL(suite.baseUrl);
  } catch {
    errors.base = tr(lang, { en: "Base URL is invalid.", pl: "Nieprawidłowy adres bazowy.", de: "Die Basis-URL ist ungültig.", fr: "L’URL de base n’est pas valide.", es: "La URL base no es válida.", pt: "A URL base é inválida.", ja: "ベース URL が無効です。", it: "L’URL di base non è valido.", tr: "Temel URL geçersiz." });
  }
  if (!suite.name.trim()) errors.name = tr(lang, { en: "Suite name is required.", pl: "Podaj nazwę suite’a.", de: "Name der Suite ist erforderlich.", fr: "Le nom de la suite est obligatoire.", es: "El nombre de la suite es obligatorio.", pt: "O nome da suíte é obrigatório.", ja: "スイート名は必須です。", it: "Il nome della suite è obbligatorio.", tr: "Paket adı gerekli." });
  if (!suite.cases.length) errors.cases = tr(lang, { en: "At least one smoke case is required.", pl: "Dodaj co najmniej jeden scenariusz.", de: "Mindestens ein Smoke-Szenario ist erforderlich.", fr: "Au moins un scénario smoke est requis.", es: "Se necesita al menos un escenario smoke.", pt: "É necessário pelo menos um cenário smoke.", ja: "スモークシナリオが 1 つ以上必要です。", it: "Serve almeno uno scenario smoke.", tr: "En az bir smoke senaryosu gerekli." });
  if (
    suite.seoRules &&
    (suite.seoRules.titleMinLength > suite.seoRules.titleMaxLength ||
      suite.seoRules.descriptionMinLength > suite.seoRules.descriptionMaxLength)
  )
    errors.seo = tr(lang, { en: "SEO minimum length cannot exceed maximum length.", pl: "Minimalna długość SEO nie może przekraczać maksymalnej.", de: "Die minimale SEO-Länge darf die maximale nicht überschreiten.", fr: "La longueur SEO minimale ne peut pas dépasser la maximale.", es: "La longitud SEO mínima no puede superar la máxima.", pt: "O tamanho mínimo de SEO não pode exceder o máximo.", ja: "SEO の最小文字数は最大文字数を超えられません。", it: "La lunghezza SEO minima non può superare la massima.", tr: "En küçük SEO uzunluğu en büyüğü aşamaz." });
  for (const item of suite.cases) {
    const add = (message: string) => (errors.byCase[item.id] ??= []).push(message);
    if (!item.name.trim()) add(tr(lang, { en: "Case name is required.", pl: "Podaj nazwę scenariusza.", de: "Name des Szenarios ist erforderlich.", fr: "Le nom du scénario est obligatoire.", es: "El nombre del escenario es obligatorio.", pt: "O nome do cenário é obrigatório.", ja: "シナリオ名は必須です。", it: "Il nome dello scenario è obbligatorio.", tr: "Senaryo adı gerekli." }));
    if (item.expectedStatus < 100 || item.expectedStatus > 599)
      add(tr(lang, { en: `Invalid expected status for ${item.name}.`, pl: `Nieprawidłowy oczekiwany status: ${item.name}.`, de: `Ungültiger erwarteter Status für ${item.name}.`, fr: `Statut attendu non valide pour ${item.name}.`, es: `Estado esperado no válido en ${item.name}.`, pt: `Status esperado inválido em ${item.name}.`, ja: `${item.name} の期待ステータスが無効です。`, it: `Stato atteso non valido per ${item.name}.`, tr: `${item.name} için beklenen durum kodu geçersiz.` }));
    for (const check of item.textChecks ?? []) {
      if (!check.name.trim() || !check.query.trim())
        add(tr(lang, { en: `Text check requires a name and query for ${item.name}.`, pl: `Test tekstu wymaga nazwy i zapytania: ${item.name}.`, de: `Textprüfung benötigt Name und Abfrage für ${item.name}.`, fr: `Le contrôle de texte exige un nom et une requête pour ${item.name}.`, es: `La comprobación de texto requiere nombre y consulta en ${item.name}.`, pt: `A verificação de texto exige nome e consulta em ${item.name}.`, ja: `${item.name} のテキストチェックには名前とクエリが必要です。`, it: `Il controllo testo richiede nome e query per ${item.name}.`, tr: `${item.name} için metin denetimine ad ve sorgu gerekli.` }));
      if (check.source === "regex")
        try {
          new RegExp(check.query);
        } catch {
          add(tr(lang, { en: `Invalid RegExp in text check ${check.name}.`, pl: `Nieprawidłowy RegExp w teście ${check.name}.`, de: `Ungültiger RegExp in Textprüfung ${check.name}.`, fr: `RegExp non valide dans le contrôle de texte ${check.name}.`, es: `RegExp no válida en la comprobación de texto ${check.name}.`, pt: `RegExp inválida na verificação de texto ${check.name}.`, ja: `テキストチェック ${check.name} の正規表現が無効です。`, it: `RegExp non valida nel controllo testo ${check.name}.`, tr: `${check.name} metin denetiminde RegExp geçersiz.` }));
        }
      if (
        check.minLength !== undefined &&
        check.maxLength !== undefined &&
        check.minLength > check.maxLength
      )
        add(tr(lang, { en: `Text check minimum cannot exceed maximum for ${check.name}.`, pl: `Minimum nie może przekraczać maksimum: ${check.name}.`, de: `Das Minimum darf das Maximum nicht überschreiten: ${check.name}.`, fr: `Le minimum ne peut pas dépasser le maximum : ${check.name}.`, es: `El mínimo no puede superar el máximo: ${check.name}.`, pt: `O mínimo não pode exceder o máximo: ${check.name}.`, ja: `最小値は最大値を超えられません: ${check.name}。`, it: `Il minimo non può superare il massimo: ${check.name}.`, tr: `En az değeri en fazla değerini aşamaz: ${check.name}.` }));
    }
  }
  return errors;
}

export function validateSmokeSuite(suite: SmokeSuite): string[] {
  const { byCase, ...fields } = smokeErrors(suite);
  return [...Object.values(fields), ...Object.values(byCase).flat()];
}
