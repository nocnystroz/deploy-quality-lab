import { useEffect, useState } from "react";
import { counted } from "../shared/plural";
import { db } from "../shared/db";
import { newSmokeSuite, smokeErrors, validateSmokeSuite } from "../shared/smoke";
import { ConfirmButton, FieldError, formatDuration, JobProgress, removeWithUndo, toast, useDbChanged } from "./feedback";
import { estimateMs } from "../shared/job";
import { applySeoChecks, seoChecks } from "../shared/seo";
import type {
  Action,
  SmokeCase,
  SmokeRun,
  SmokeSuite,
  SeoCheck,
  TextCheck,
} from "../shared/types";
import type { Language } from "./i18n";
import { Waterfall } from "./waterfall";
import { SmokeTransfer } from "./smoke-transfer";
import { diffLines, diffSmokeRuns, previousRun } from "../shared/smoke-diff";
import { schedulePeriods } from "../shared/schedule";
import { jobError, startJob, stopJob, useJob } from "./use-job";

const text = {
  pl: {
    suite: "Smoke suite",
    base: "Adres bazowy",
    blocked: "Blokady zasobów",
    save: "Zapisz suite",
    fresh: "Nowy suite",
    checks: "Scenariusze",
    add: "+ Dodaj scenariusz",
    run: "Uruchom smoke testy",
    running: "Testy trwają…",
    saved: "Zapisane suite’y",
    history: "Historia",
    name: "Nazwa scenariusza",
    path: "Ścieżka / URL",
    status: "Status",
    visible: "Widoczny tekst",
    selector: "Selektor CSS",
    actions: "Akcje po ładowaniu",
    optional: "Opcjonalny",
    clear: "Wyczyść historię",
    errorChecks: "Błędy oblewające scenariusz",
    local: "lokalne testy w przeglądarce",
    removeCase: "Usuń scenariusz",
    removeSuite: "Usuń zapisany zestaw",
    suiteHint: "Lokalna nazwa zestawu, np. „Pre-prod — krytyczne ścieżki”.",
    baseHint:
      "Pełny adres bazowy z https://, np. https://test.example.com; ścieżki scenariuszy będą do niego dołączane.",
    blockedHint:
      "Jeden wzorzec URL w linii, np. *://www.googletagmanager.com/*. Blokuj wyłącznie zasoby nieistotne dla scenariusza.",
    nameHint: "Nazwa widoczna w historii, np. „Logowanie” lub „Koszyk”.",
    pathHint:
      "Ścieżka względem adresu bazowego, np. /koszyk, albo pełny URL, np. https://test.example.com/koszyk.",
    statusHint:
      "Oczekiwany kod HTTP, np. 200. Kod 3xx (np. 301) sprawdza pierwszą odpowiedź przekierowania; inne — odpowiedź końcową.",
    visibleHint:
      "Dosłowny tekst widoczny po akcjach, np. „Dziękujemy za zakup”. Puste pole wyłącza sprawdzenie.",
    selectorHint:
      'Selektor CSS elementu, który musi istnieć, np. main, #root lub [data-testid="checkout"]. Puste pole wyłącza sprawdzenie.',
    clickHint: "Selektor CSS elementu do kliknięcia, np. button#cookie-accept.",
    waitHint:
      "Czas po ładowaniu w ms; np. 500 czeka pół sekundy. Dozwolone ≥ 0.",
    scrollXHint: "Docelowa pozycja pozioma w px; zwykle 0.",
    scrollYHint:
      "Docelowa pozycja pionowa w px; np. 500 przewija o 500 px od góry.",
    presets: "Presety frameworków",
    nextPreset: "+ Next.js",
    reactPreset: "+ React",
    detected: "Wykryto",
    unknown: "nie wykryto frameworka",
    timeout: "Timeout (ms)",
    timeoutHint:
      "Maksymalny czas oczekiwania na element do kliknięcia w ms; np. 3000. Wartość 0 wykonuje jedną natychmiastową próbę.",
    removeAction: "Usuń akcję",
    location: "Cel przekierowania",
    locationHint: "Oczekiwany adres z nagłówka Location, np. /nowa-strona. Puste pole sprawdza sam kod.",
    ignoreJsErrors: "Błędy JS",
    ignoreConsoleErrors: "Błędy konsoli",
    ignoreFailedRequests: "Nieudane żądania (4xx/5xx)",
    errorHint: "Zaznaczone: wykrycie takiego błędu oblewa scenariusz.",
  },
  en: {
    suite: "Smoke suite",
    base: "Base URL",
    blocked: "Blocked resources",
    save: "Save suite",
    fresh: "New suite",
    checks: "Scenarios",
    add: "+ Add scenario",
    run: "Run smoke tests",
    running: "Tests running…",
    saved: "Saved suites",
    history: "History",
    name: "Scenario name",
    path: "Path / URL",
    status: "Status",
    visible: "Visible text",
    selector: "CSS selector",
    actions: "Actions after load",
    optional: "Optional",
    clear: "Clear history",
    errorChecks: "Errors that fail the scenario",
    local: "local browser checks",
    removeCase: "Remove scenario",
    removeSuite: "Remove saved suite",
    suiteHint: "Local suite name, e.g. “Pre-prod — critical paths”.",
    baseHint:
      "Complete base address with https://, e.g. https://test.example.com; scenario paths are appended to it.",
    blockedHint:
      "One URL pattern per line, e.g. *://www.googletagmanager.com/*. Block only scenario-irrelevant resources.",
    nameHint: "Name shown in history, e.g. “Login” or “Cart”.",
    pathHint:
      "A base-relative path, e.g. /cart, or a complete URL, e.g. https://test.example.com/cart.",
    statusHint:
      "Expected HTTP status, e.g. 200. A 3xx code (e.g. 301) tests the first redirect response; others test the final response.",
    visibleHint:
      "Exact text that must be visible after actions, e.g. “Thank you for your order”. Leave empty to disable this check.",
    selectorHint:
      'CSS selector that must exist, e.g. main, #root, or [data-testid="checkout"]. Leave empty to disable this check.',
    clickHint:
      "CSS selector of the element to click, e.g. button#cookie-accept.",
    waitHint:
      "Wait after load in ms; e.g. 500 waits half a second. Allowed value is ≥ 0.",
    scrollXHint: "Target horizontal position in px; usually 0.",
    scrollYHint:
      "Target vertical position in px; e.g. 500 scrolls 500 px from the top.",
    presets: "Framework presets",
    nextPreset: "+ Next.js",
    reactPreset: "+ React",
    detected: "Detected",
    unknown: "no framework detected",
    timeout: "Timeout (ms)",
    timeoutHint:
      "Maximum wait for a clickable element in ms; e.g. 3000. A value of 0 makes one immediate attempt.",
    removeAction: "Remove action",
    location: "Redirect target",
    locationHint: "Expected Location address, e.g. /new-page. Leave empty to test the status only.",
    ignoreJsErrors: "JS errors",
    ignoreConsoleErrors: "Console errors",
    ignoreFailedRequests: "Failed requests (4xx/5xx)",
    errorHint: "Checked: finding such an error fails the scenario.",
  },
};
type Copy = typeof text.pl;

const seoCopy: Record<Language, Record<SeoCheck, string>> = {
  pl: {
    title: "Meta title",
    metaDescription: "Meta description",
    canonical: "Canonical",
    hreflang: "Hreflang",
    robots: "Meta robots",
    htmlLang: "Atrybut lang HTML",
    h1: "Dokładnie jeden H1",
    indexable: "Bez noindex / nofollow",
    canonicalSelf: "Canonical = bieżący URL",
    hreflangXDefault: "Hreflang x-default",
    hreflangReciprocal: "Wzajemność hreflangów",
    titleLength: "Długość title",
    metaDescriptionLength: "Długość description",
    robotsTxt: "robots.txt",
    sitemapXml: "sitemap.xml",
  },
  en: {
    title: "Meta title",
    metaDescription: "Meta description",
    canonical: "Canonical",
    hreflang: "Hreflang",
    robots: "Meta robots",
    htmlLang: "HTML lang attribute",
    h1: "Exactly one H1",
    indexable: "No noindex / nofollow",
    canonicalSelf: "Canonical = current URL",
    hreflangXDefault: "Hreflang x-default",
    hreflangReciprocal: "Reciprocal hreflangs",
    titleLength: "Title length",
    metaDescriptionLength: "Description length",
    robotsTxt: "robots.txt",
    sitemapXml: "sitemap.xml",
  },
};

function Card({
  item,
  update,
  remove,
  t,
  lang,
  errors,
}: {
  errors?: string[];
  item: SmokeCase;
  update: (next: Partial<SmokeCase>) => void;
  remove: () => void;
  t: Copy;
  lang: Language;
}) {
  const actions = item.actions;
  const textChecks = item.textChecks ?? [];
  const patchAction = (index: number, action: Action) =>
    update({
      actions: actions.map((current, currentIndex) =>
        currentIndex === index ? action : current,
      ),
    });
  const patchTextCheck = (index: number, next: Partial<TextCheck>) =>
    update({
      textChecks: textChecks.map((check, checkIndex) =>
        checkIndex === index ? { ...check, ...next } : check,
      ),
    });
  return (
    <article className="smoke-card">
      <header>
        <strong>{item.name || t.name}</strong>
        <button title={t.removeCase} aria-label={t.removeCase} onClick={remove}>
          ×
        </button>
      </header>
      <div className="smoke-fields">
        <label>
          {t.name}
          <input
            title={t.nameHint}
            value={item.name}
            onChange={(event) => update({ name: event.target.value })}
          />
        </label>
        <label>
          {t.path}
          <input
            title={t.pathHint}
            value={item.path}
            onChange={(event) => update({ path: event.target.value })}
          />
        </label>
        <label>
          {t.status}
          <input
            title={t.statusHint}
            type="number"
            value={item.expectedStatus}
            onChange={(event) =>
              update({ expectedStatus: Number(event.target.value) || 200 })
            }
          />
        </label>
        {item.expectedStatus >= 300 && item.expectedStatus < 400 && (
          <label>
            {t.location}
            <input
              title={t.locationHint}
              value={item.expectedLocation ?? ""}
              placeholder="/new-path"
              onChange={(event) =>
                update({ expectedLocation: event.target.value || undefined })
              }
            />
          </label>
        )}
        <label>
          {t.visible}
          <input
            title={t.visibleHint}
            value={item.expectedText ?? ""}
            onChange={(event) =>
              update({ expectedText: event.target.value || undefined })
            }
          />
        </label>
        <label>
          {t.selector}
          <input
            title={t.selectorHint}
            value={item.expectedSelector ?? ""}
            onChange={(event) =>
              update({ expectedSelector: event.target.value || undefined })
            }
          />
        </label>
      </div>
      <FieldError message={errors?.join(" ")} />
      <small className="group-label">{t.errorChecks}</small>
      <div className="metric-options">
        {(["ignoreJsErrors", "ignoreConsoleErrors", "ignoreFailedRequests"] as const).map((key) => (
          <label className="check" key={key} title={t.errorHint}>
            <input
              type="checkbox"
              checked={!item[key]}
              onChange={(event) => update({ [key]: !event.target.checked })}
            />
            {t[key]}
          </label>
        ))}
      </div>
      <details>
        <summary>
          {t.actions} ({actions.length})
        </summary>
        {actions.map((action, index) => (
          <div className="action" key={index}>
            {action.type === "click" ? (
              <>
                <input
                  aria-label={t.selector}
                  title={t.clickHint}
                  value={action.selector}
                  placeholder="button[data-testid]"
                  onChange={(event) =>
                    patchAction(index, {
                      ...action,
                      selector: event.target.value,
                    })
                  }
                />
                <label className="check">
                  <input
                    title={t.timeoutHint}
                    type="number"
                    min="0"
                    value={action.timeoutMs}
                    onChange={(event) =>
                      patchAction(index, {
                        ...action,
                        timeoutMs: Number(event.target.value) || 0,
                      })
                    }
                  />
                  {t.timeout}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={action.optional ?? false}
                    onChange={(event) =>
                      patchAction(index, {
                        ...action,
                        optional: event.target.checked,
                      })
                    }
                  />
                  {t.optional}
                </label>
              </>
            ) : action.type === "wait" ? (
              <label>
                {t.actions}
                <input
                  title={t.waitHint}
                  type="number"
                  min="0"
                  value={action.durationMs}
                  onChange={(event) =>
                    patchAction(index, {
                      ...action,
                      durationMs: Number(event.target.value) || 0,
                    })
                  }
                />
              </label>
            ) : (
              <>
                <label>
                  X
                  <input
                    title={t.scrollXHint}
                    type="number"
                    value={action.x}
                    onChange={(event) =>
                      patchAction(index, {
                        ...action,
                        x: Number(event.target.value) || 0,
                      })
                    }
                  />
                </label>
                <label>
                  Y
                  <input
                    title={t.scrollYHint}
                    type="number"
                    value={action.y}
                    onChange={(event) =>
                      patchAction(index, {
                        ...action,
                        y: Number(event.target.value) || 0,
                      })
                    }
                  />
                </label>
              </>
            )}
            <button
              title={t.removeAction}
              aria-label={t.removeAction}
              onClick={() =>
                update({
                  actions: actions.filter(
                    (_, currentIndex) => currentIndex !== index,
                  ),
                })
              }
            >
              ×
            </button>
          </div>
        ))}
        <div className="button-row">
          <button
            onClick={() =>
              update({
                actions: [
                  ...actions,
                  {
                    type: "click",
                    selector: "",
                    timeoutMs: 3000,
                    optional: true,
                  },
                ],
              })
            }
          >
            + click
          </button>
          <button
            onClick={() =>
              update({
                actions: [...actions, { type: "wait", durationMs: 500 }],
              })
            }
          >
            + wait
          </button>
          <button
            onClick={() =>
              update({
                actions: [...actions, { type: "scroll", x: 0, y: 500 }],
              })
            }
          >
            + scroll
          </button>
        </div>
      </details>
      <details>
        <summary>
          {lang === "pl"
            ? `Własne testy tekstu (${textChecks.length})`
            : `Custom text checks (${textChecks.length})`}
        </summary>
        <p className="seo-hint">
          {lang === "pl"
            ? "Pobierz tekst CSS/XPath albo dopasowanie RegExp i sprawdź jego długość. Dla CSS/XPath podaj atrybut (np. content), aby testować wartość atrybutu zamiast tekstu."
            : "Extract CSS/XPath text or a RegExp match and check its length. For CSS/XPath, enter an attribute (e.g. content) to test it instead of element text."}
        </p>
        {textChecks.map((check, index) => (
          <div className="smoke-card text-check" key={check.id}>
            <div className="smoke-fields">
              <label>
                {lang === "pl" ? "Nazwa" : "Name"}
                <input
                  value={check.name}
                  onChange={(event) =>
                    patchTextCheck(index, { name: event.target.value })
                  }
                />
              </label>
              <label>
                {lang === "pl" ? "Źródło" : "Source"}
                <select
                  value={check.source}
                  onChange={(event) =>
                    patchTextCheck(index, {
                      source: event.target.value as TextCheck["source"],
                    })
                  }
                >
                  <option value="css">CSS</option>
                  <option value="xpath">XPath</option>
                  <option value="regex">RegExp</option>
                </select>
              </label>
              <label>
                {lang === "pl"
                  ? "Selektor / XPath / RegExp"
                  : "Selector / XPath / RegExp"}
                <input
                  value={check.query}
                  onChange={(event) =>
                    patchTextCheck(index, { query: event.target.value })
                  }
                />
              </label>
              <label>
                {lang === "pl"
                  ? "Atrybut (opcjonalnie)"
                  : "Attribute (optional)"}
                <input
                  disabled={check.source === "regex"}
                  placeholder="content"
                  value={check.attribute ?? ""}
                  onChange={(event) =>
                    patchTextCheck(index, {
                      attribute: event.target.value || undefined,
                    })
                  }
                />
              </label>
              <label>
                {lang === "pl" ? "Min. długość" : "Min. length"}
                <input
                  type="number"
                  min="0"
                  value={check.minLength ?? ""}
                  onChange={(event) =>
                    patchTextCheck(index, {
                      minLength:
                        event.target.value === ""
                          ? undefined
                          : Math.max(0, Number(event.target.value)),
                    })
                  }
                />
              </label>
              <label>
                {lang === "pl" ? "Maks. długość" : "Max. length"}
                <input
                  type="number"
                  min="0"
                  value={check.maxLength ?? ""}
                  onChange={(event) =>
                    patchTextCheck(index, {
                      maxLength:
                        event.target.value === ""
                          ? undefined
                          : Math.max(0, Number(event.target.value)),
                    })
                  }
                />
              </label>
            </div>
            <button
              title={lang === "pl" ? "Usuń test tekstu" : "Remove text check"}
              onClick={() =>
                update({
                  textChecks: textChecks.filter(
                    (_, checkIndex) => checkIndex !== index,
                  ),
                })
              }
            >
              ×
            </button>
          </div>
        ))}
        <div className="button-row">
          {(["css", "xpath", "regex"] as const).map((source) => (
            <button
              key={source}
              onClick={() =>
                update({
                  textChecks: [
                    ...textChecks,
                    {
                      id: crypto.randomUUID(),
                      name: source.toUpperCase(),
                      source,
                      query: "",
                    },
                  ],
                })
              }
            >
              + {source.toUpperCase()}
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>
          {lang === "pl"
            ? `SEO (${item.seoChecks?.length ?? 0})`
            : `SEO (${item.seoChecks?.length ?? 0})`}
        </summary>
        <div className="metric-options seo-options">
          {seoChecks.map((check) => (
            <label className="check" key={check}>
              <input
                type="checkbox"
                checked={item.seoChecks?.includes(check) ?? false}
                onChange={(event) =>
                  update({
                    seoChecks: event.target.checked
                      ? [...(item.seoChecks ?? []), check]
                      : (item.seoChecks ?? []).filter(
                          (itemCheck) => itemCheck !== check,
                        ),
                  })
                }
              />
              {seoCopy[lang][check]}
            </label>
          ))}
        </div>
      </details>
    </article>
  );
}

export function SmokePanelV2({ lang }: { lang: Language }) {
  const t = text[lang];
  const [suite, setSuite] = useState(newSmokeSuite());
  const [suites, setSuites] = useState<SmokeSuite[]>([]);
  const [runs, setRuns] = useState<SmokeRun[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [runError, setRunError] = useState("");
  const job = useJob((message) => {
    if (message.finished) {
      void reload();
    }
  });
  const running = Boolean(job);
  const [selectedSeoChecks, setSelectedSeoChecks] = useState<SeoCheck[]>([
    ...seoChecks,
  ]);
  const reload = async () => {
    setSuites(await db.smokeSuites.list());
    setRuns(
      (await db.smokeRuns.list()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  };
  useDbChanged(() => reload());
  const errors = submitted ? smokeErrors(suite, lang) : { byCase: {} as Record<string, string[]> } as ReturnType<typeof smokeErrors>;
  useEffect(() => {
    void reload();
    // Opening the history acknowledges the "!" left by a failed scheduled run.
    void chrome.action.getBadgeText({}).then((value) => {
      if (value === "!") void chrome.action.setBadgeText({ text: "" });
    });
  }, []);
  const saveSuite = async (value: SmokeSuite) => {
    await db.smokeSuites.put(value);
    await chrome.runtime.sendMessage({ type: "sync-schedules" });
    await reload();
  };
  const setSchedule = async (periodMinutes: number) => {
    const next = {
      ...suite,
      schedule: periodMinutes ? { periodMinutes } : undefined,
      updatedAt: new Date().toISOString(),
    };
    if (periodMinutes && validateSmokeSuite(next).length) {
      setSubmitted(true);
      setRunError(lang === "pl" ? "Harmonogram niezapisany — popraw oznaczone pola." : "Schedule not saved — fix the marked fields.");
      return;
    }
    setRunError("");
    setSuite(next);
    await saveSuite(next);
    toast(periodMinutes ? (lang === "pl" ? "Harmonogram zapisany." : "Schedule saved.") : (lang === "pl" ? "Harmonogram wyłączony." : "Schedule turned off."));
  };
  const patch = (value: Partial<SmokeSuite>) =>
    setSuite((current) => ({
      ...current,
      ...value,
      updatedAt: new Date().toISOString(),
    }));
  const patchCase = (id: string, value: Partial<SmokeCase>) =>
    patch({
      cases: suite.cases.map((item) =>
        item.id === id ? { ...item, ...value } : item,
      ),
    });
  const seoRules = suite.seoRules ?? {
    titleMinLength: 10,
    titleMaxLength: 60,
    descriptionMinLength: 70,
    descriptionMaxLength: 160,
  };
  const patchSeoRule = (key: keyof typeof seoRules, value: number) =>
    patch({ seoRules: { ...seoRules, [key]: Math.max(0, value) } });
  const addCase = (preset?: "nextjs" | "react") =>
    patch({
      cases: [
        ...suite.cases,
        preset === "nextjs"
          ? {
              id: crypto.randomUUID(),
              name: "Next.js app shell",
              path: "/",
              expectedStatus: 200,
              expectedSelector: "#__next",
              actions: [],
            }
          : preset === "react"
            ? {
                id: crypto.randomUUID(),
                name: "React app root",
                path: "/",
                expectedStatus: 200,
                expectedSelector: "#root",
                actions: [],
              }
            : {
                id: crypto.randomUUID(),
                name: "",
                path: "/",
                expectedStatus: 200,
                actions: [],
              },
      ],
    });
  const run = async () => {
    setSubmitted(true);
    setRunError("");
    if (validateSmokeSuite(suite).length) {
      setRunError(lang === "pl" ? "Popraw pola oznaczone powyżej." : "Fix the fields marked above.");
      return;
    }
    const response = await startJob({ type: "smoke", suite, trigger: "manual", lang });
    if (!response.ok) setRunError(jobError(response.error, lang));
  };
  return (
    <section className="content smoke-v2">
      <div className="section-title">
        <h2>{t.suite}</h2>
        <small>{t.local}</small>
      </div>
      <label>
        {t.suite}
        <input
          title={t.suiteHint}
          value={suite.name}
          aria-invalid={Boolean(errors.name)}
          onChange={(event) => patch({ name: event.target.value })}
        />
      </label>
      <FieldError message={errors.name} />
      <label>
        {t.base}
        <input
          title={t.baseHint}
          value={suite.baseUrl}
          aria-invalid={Boolean(errors.base)}
          onChange={(event) => patch({ baseUrl: event.target.value })}
        />
      </label>
      <FieldError message={errors.base} />
      <label>
        {t.blocked}
        <textarea
          title={t.blockedHint}
          value={suite.blockedPatterns.join("\n")}
          onChange={(event) =>
            patch({
              blockedPatterns: event.target.value.split("\n").filter(Boolean),
            })
          }
        />
      </label>
      <div className="button-row">
        <button
          onClick={async () => {
            await saveSuite(suite);
            toast(lang === "pl" ? "Suite zapisany." : "Suite saved.");
          }}
        >
          {t.save}
        </button>
        <button onClick={() => setSuite(newSmokeSuite())}>{t.fresh}</button>
      </div>
      <SmokeTransfer suite={suite} onImport={setSuite} lang={lang} />
      <fieldset className="schedule">
      <legend>{lang === "pl" ? "Harmonogram" : "Schedule"}</legend>
      <label>
        {lang === "pl" ? "Uruchamiaj w tle" : "Run in the background"}
        <select
          title={lang === "pl" ? "Częstotliwość testów w tle dla zapisanego suite’a." : "How often the saved suite runs in the background."}
          value={suite.schedule?.periodMinutes ?? 0}
          onChange={(event) => void setSchedule(Number(event.target.value))}
        >
          <option value={0}>{lang === "pl" ? "Wyłączony" : "Off"}</option>
          {schedulePeriods.map((minutes) => (
            <option key={minutes} value={minutes}>
              {lang === "pl" ? "Co" : "Every"} {minutes < 60 ? `${minutes} min` : `${minutes / 60} h`}
            </option>
          ))}
        </select>
      </label>
      <p className="seo-hint">
        {lang === "pl"
          ? "Zmiana zapisuje suite. Testy w tle działają tylko przy uruchomionym Chrome i korzystają z zapisanej wersji; po nieudanym przebiegu na ikonie pojawi się „!”."
          : "Changing this saves the suite. Background runs need Chrome to be running and use the saved version; a failed run leaves “!” on the icon."}
      </p>
      </fieldset>
      <h3>{lang === "pl" ? "Import testów SEO" : "Import SEO checks"}</h3>
      <p className="seo-hint">
        {lang === "pl"
          ? "Dodaj cały zestaw albo zaznaczone kontrole do wszystkich scenariuszy w tym suite."
          : "Add the complete set or selected assertions to every scenario in this suite."}
      </p>
      {(selectedSeoChecks.includes("titleLength") ||
        selectedSeoChecks.includes("metaDescriptionLength")) && (
        <div className="grid seo-rules">
          <label>
            Title min
            <input
              title={
                lang === "pl"
                  ? "Minimalna liczba znaków title dla testu długości."
                  : "Minimum title character count for the length check."
              }
              type="number"
              min="0"
              value={seoRules.titleMinLength}
              onChange={(event) =>
                patchSeoRule("titleMinLength", Number(event.target.value) || 0)
              }
            />
          </label>
          <label>
            Title max
            <input
              title={
                lang === "pl"
                  ? "Maksymalna liczba znaków title dla testu długości."
                  : "Maximum title character count for the length check."
              }
              type="number"
              min="0"
              value={seoRules.titleMaxLength}
              onChange={(event) =>
                patchSeoRule("titleMaxLength", Number(event.target.value) || 0)
              }
            />
          </label>
          <label>
            Description min
            <input
              title={
                lang === "pl"
                  ? "Minimalna liczba znaków meta description dla testu długości."
                  : "Minimum meta description character count for the length check."
              }
              type="number"
              min="0"
              value={seoRules.descriptionMinLength}
              onChange={(event) =>
                patchSeoRule(
                  "descriptionMinLength",
                  Number(event.target.value) || 0,
                )
              }
            />
          </label>
          <label>
            Description max
            <input
              title={
                lang === "pl"
                  ? "Maksymalna liczba znaków meta description dla testu długości."
                  : "Maximum meta description character count for the length check."
              }
              type="number"
              min="0"
              value={seoRules.descriptionMaxLength}
              onChange={(event) =>
                patchSeoRule(
                  "descriptionMaxLength",
                  Number(event.target.value) || 0,
                )
              }
            />
          </label>
        </div>
      )}
      <div className="metric-options seo-options">
        {seoChecks.map((check) => (
          <label className="check" key={check}>
            <input
              type="checkbox"
              checked={selectedSeoChecks.includes(check)}
              onChange={(event) =>
                setSelectedSeoChecks((current) =>
                  event.target.checked
                    ? [...current, check]
                    : current.filter((currentCheck) => currentCheck !== check),
                )
              }
            />
            {seoCopy[lang][check]}
          </label>
        ))}
      </div>
      <div className="button-row">
        <button onClick={() => setSelectedSeoChecks([...seoChecks])}>
          {lang === "pl" ? "Zaznacz wszystkie" : "Select all"}
        </button>
        <button onClick={() => setSelectedSeoChecks([])}>
          {lang === "pl" ? "Odznacz wszystkie" : "Select none"}
        </button>
        <button
          onClick={() => patch(applySeoChecks(suite, selectedSeoChecks))}
          disabled={!selectedSeoChecks.length}
        >
          {lang === "pl"
            ? "Dodaj zaznaczone do wszystkich scenariuszy"
            : "Add selected to all scenarios"}
        </button>
      </div>
      <FieldError message={errors.seo} />
      <h3>{t.checks}</h3>
      <div className="preset-row">
        <small>{t.presets}</small>
        <button title={t.selectorHint} onClick={() => addCase("nextjs")}>
          {t.nextPreset}
        </button>
        <button title={t.selectorHint} onClick={() => addCase("react")}>
          {t.reactPreset}
        </button>
      </div>
      {suite.cases.map((item) => (
        <Card
          key={item.id}
          item={item}
          t={t}
          lang={lang}
          errors={errors.byCase[item.id]}
          update={(value) => patchCase(item.id, value)}
          remove={() => {
            const index = suite.cases.indexOf(item);
            const suiteId = suite.id;
            void removeWithUndo(
              lang,
              lang === "pl" ? `Usunięto scenariusz „${item.name}”.` : `Scenario “${item.name}” removed.`,
              async () => patch({ cases: suite.cases.filter((candidate) => candidate.id !== item.id) }),
              async () =>
                setSuite((current) =>
                  current.id === suiteId
                    ? { ...current, cases: [...current.cases.slice(0, index), item, ...current.cases.slice(index)] }
                    : current,
                ),
            );
          }}
        />
      ))}
      <button onClick={() => addCase()}>{t.add}</button>
      <FieldError message={errors.cases} />
      <div className="run-box">
        {job ? (
          <JobProgress job={job} lang={lang} />
        ) : (
          <p className="run-note">
            {lang === "pl" ? "Szacowany czas: ok." : "Estimated time: about"} {formatDuration(estimateMs({ type: "smoke", suite, trigger: "manual", lang }))}.{" "}
            {lang === "pl" ? "Smoke działa w kartach w tle." : "Smoke runs in background tabs."}
          </p>
        )}
        <button
          className="primary"
          disabled={running}
          onClick={() => void run()}
        >
          {running ? t.running : t.run}
        </button>
        {job && (
          <button className="danger" disabled={job.stopRequested} onClick={() => void stopJob()}>
            Stop
          </button>
        )}
        <FieldError message={runError} />
      </div>
      <details>
        <summary>
          {t.saved} ({suites.length})
        </summary>
        {suites.map((item) => (
          <div className="saved-suite" key={item.id}>
            <button className="profile-link" onClick={() => setSuite(item)}>
              {item.name}
            </button>
            <button
              title={t.removeSuite}
              aria-label={t.removeSuite}
              onClick={() => {
                const put = async (action: () => Promise<unknown>) => {
                  await action();
                  await chrome.runtime.sendMessage({ type: "sync-schedules" });
                };
                void removeWithUndo(
                  lang,
                  lang === "pl" ? `Usunięto suite „${item.name}”.` : `Suite “${item.name}” deleted.`,
                  () => put(() => db.smokeSuites.delete(item.id)),
                  () => put(() => db.smokeSuites.put(item)),
                );
              }}
            >
              ×
            </button>
          </div>
        ))}
      </details>
      <h3>{t.history}</h3>
      {runs.map((run) => {
        const previous = previousRun(runs, run);
        return (
        <article className="result" key={run.id}>
          <strong>
            {run.status === "passed" ? "✓" : "×"} {run.suiteName}
          </strong>
          <small>{new Date(run.createdAt).toLocaleString(lang)} · {lang === "pl" ? "Udane przypadki" : "Passed cases"}: {run.results.filter(result => result.status === "passed").length}/{run.suiteSnapshot.cases.length} · {lang === "en" ? run.status : run.status === "passed" ? "zaliczony" : run.status === "failed" ? "błąd" : "zatrzymany"}{run.trigger === "schedule" ? (lang === "pl" ? " · z harmonogramu" : " · scheduled") : ""}</small>
          {previous && (
            <div className="smoke-diff">
              <small>{lang === "pl" ? "Względem przebiegu z" : "Compared with the run of"} {new Date(previous.createdAt).toLocaleString(lang)}</small>
              {diffLines(diffSmokeRuns(previous, run), lang).map((line) => (
                <small key={line}>{line}</small>
              ))}
            </div>
          )}
          <div className="button-row"><button onClick={() => void removeWithUndo(lang, lang === "pl" ? `Usunięto przebieg „${run.suiteName}”.` : `Run “${run.suiteName}” deleted.`, () => db.smokeRuns.delete(run.id), () => db.smokeRuns.put(run))}>{lang === "pl" ? "Usuń" : "Delete"}</button></div>
          {run.results.map((result) => (
            <details key={result.id}>
              <summary>
                {result.caseName} ·{" "}
                {result.framework && result.framework !== "unknown"
                  ? t.detected + ": " + result.framework
                  : t.unknown}
              </summary>
              {result.interactions?.map((interaction) => (
                <p key={interaction.action}>
                  ⚡ {interaction.action}: {interaction.durationMs} ms ·{" "}
                  {interaction.routeChanged ? (lang === "pl" ? "zmiana adresu" : "route changed") : lang === "pl" ? "ten sam adres" : "same route"} ·{" "}
                  {counted(interaction.resources, "resource", lang)} ·{" "}
                  {Math.round(interaction.transferBytes / 1024)} KB
                </p>
              ))}
              {result.failures.map((failure) => (
                <p key={failure}>{failure}</p>
              ))}
              <Waterfall
                artifact={result.artifacts?.find(
                  (artifact) => artifact.kind === "har",
                )}
                lang={lang}
              />
            </details>
          ))}
        </article>
        );
      })}
      <ConfirmButton
        lang={lang}
        className="danger"
        disabled={!runs.length}
        label={t.clear}
        question={lang === "pl" ? `Trwale usunąć całą historię smoke (${runs.length})?` : `Permanently delete all smoke history (${runs.length})?`}
        onConfirm={async () => {
          await db.smokeRuns.clear();
          await reload();
          toast(lang === "pl" ? "Historia smoke wyczyszczona." : "Smoke history cleared.");
        }}
      />
    </section>
  );
}
