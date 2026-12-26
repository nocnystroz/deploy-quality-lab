import type { SmokeSuite } from "./types";

export function newSmokeSuite(): SmokeSuite {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: "Nowy smoke suite",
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
        name: "Strona główna",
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

export function smokeErrors(suite: SmokeSuite, lang: "pl" | "en" = "en"): SmokeErrors {
  const pl = lang === "pl";
  const errors: SmokeErrors = { byCase: {} };
  try {
    new URL(suite.baseUrl);
  } catch {
    errors.base = pl ? "Nieprawidłowy adres bazowy." : "Base URL is invalid.";
  }
  if (!suite.name.trim()) errors.name = pl ? "Podaj nazwę suite’a." : "Suite name is required.";
  if (!suite.cases.length) errors.cases = pl ? "Dodaj co najmniej jeden scenariusz." : "At least one smoke case is required.";
  if (
    suite.seoRules &&
    (suite.seoRules.titleMinLength > suite.seoRules.titleMaxLength ||
      suite.seoRules.descriptionMinLength > suite.seoRules.descriptionMaxLength)
  )
    errors.seo = pl ? "Minimalna długość SEO nie może przekraczać maksymalnej." : "SEO minimum length cannot exceed maximum length.";
  for (const item of suite.cases) {
    const add = (message: string) => (errors.byCase[item.id] ??= []).push(message);
    if (!item.name.trim()) add(pl ? "Podaj nazwę scenariusza." : "Case name is required.");
    if (item.expectedStatus < 100 || item.expectedStatus > 599)
      add(pl ? `Nieprawidłowy oczekiwany status: ${item.name}.` : `Invalid expected status for ${item.name}.`);
    for (const check of item.textChecks ?? []) {
      if (!check.name.trim() || !check.query.trim())
        add(pl ? `Test tekstu wymaga nazwy i zapytania: ${item.name}.` : `Text check requires a name and query for ${item.name}.`);
      if (check.source === "regex")
        try {
          new RegExp(check.query);
        } catch {
          add(pl ? `Nieprawidłowy RegExp w teście ${check.name}.` : `Invalid RegExp in text check ${check.name}.`);
        }
      if (
        check.minLength !== undefined &&
        check.maxLength !== undefined &&
        check.minLength > check.maxLength
      )
        add(pl ? `Minimum nie może przekraczać maksimum: ${check.name}.` : `Text check minimum cannot exceed maximum for ${check.name}.`);
    }
  }
  return errors;
}

export function validateSmokeSuite(suite: SmokeSuite): string[] {
  const { byCase, ...fields } = smokeErrors(suite);
  return [...Object.values(fields), ...Object.values(byCase).flat()];
}
