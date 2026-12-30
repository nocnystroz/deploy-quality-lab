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
import { tr } from "../shared/i18n";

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
  de: {
    suite: "Smoke-Suite",
    base: "Basisadresse",
    blocked: "Blockierte Ressourcen",
    save: "Suite speichern",
    fresh: "Neue Suite",
    checks: "Szenarien",
    add: "+ Szenario hinzufügen",
    run: "Smoke-Tests starten",
    running: "Tests laufen…",
    saved: "Gespeicherte Suites",
    history: "Verlauf",
    name: "Szenarioname",
    path: "Pfad / URL",
    status: "Status",
    visible: "Sichtbarer Text",
    selector: "CSS-Selektor",
    actions: "Aktionen nach dem Laden",
    optional: "Optional",
    clear: "Verlauf löschen",
    errorChecks: "Fehler, die das Szenario scheitern lassen",
    local: "lokale Tests im Browser",
    removeCase: "Szenario entfernen",
    removeSuite: "Gespeicherte Suite entfernen",
    suiteHint: "Lokaler Name der Suite, z. B. „Pre-Prod – kritische Pfade“.",
    baseHint: "Vollständige Basisadresse mit https://, z. B. https://test.example.com; die Szenariopfade werden angehängt.",
    blockedHint: "Ein URL-Muster pro Zeile, z. B. *://www.googletagmanager.com/*. Blockiere nur für das Szenario unwichtige Ressourcen.",
    nameHint: "Name im Verlauf, z. B. „Login“ oder „Warenkorb“.",
    pathHint: "Pfad relativ zur Basisadresse, z. B. /warenkorb, oder vollständige URL, z. B. https://test.example.com/warenkorb.",
    statusHint: "Erwarteter HTTP-Status, z. B. 200. Ein 3xx-Code (z. B. 301) prüft die erste Weiterleitungsantwort, andere die endgültige Antwort.",
    visibleHint: "Exakter Text, der nach den Aktionen sichtbar sein muss, z. B. „Danke für deine Bestellung“. Leer lassen deaktiviert die Prüfung.",
    selectorHint: "CSS-Selektor, der existieren muss, z. B. main, #root oder [data-testid=\"checkout\"]. Leer lassen deaktiviert die Prüfung.",
    clickHint: "CSS-Selektor des anzuklickenden Elements, z. B. button#cookie-accept.",
    waitHint: "Wartezeit nach dem Laden in ms; 500 wartet eine halbe Sekunde. Erlaubt ist ≥ 0.",
    scrollXHint: "Horizontale Zielposition in px; meist 0.",
    scrollYHint: "Vertikale Zielposition in px; 500 scrollt 500 px von oben.",
    presets: "Framework-Vorlagen",
    nextPreset: "+ Next.js",
    reactPreset: "+ React",
    detected: "Erkannt",
    unknown: "kein Framework erkannt",
    timeout: "Timeout (ms)",
    timeoutHint: "Maximale Wartezeit auf ein klickbares Element in ms, z. B. 3000. Bei 0 erfolgt genau ein sofortiger Versuch.",
    removeAction: "Aktion entfernen",
    location: "Weiterleitungsziel",
    locationHint: "Erwartete Location-Adresse, z. B. /neue-seite. Leer lassen prüft nur den Status.",
    ignoreJsErrors: "JS-Fehler",
    ignoreConsoleErrors: "Konsolenfehler",
    ignoreFailedRequests: "Fehlgeschlagene Anfragen (4xx/5xx)",
    errorHint: "Aktiviert: Ein solcher Fehler lässt das Szenario scheitern.",
  },
  fr: {
    suite: "Suite smoke",
    base: "URL de base",
    blocked: "Ressources bloquées",
    save: "Enregistrer la suite",
    fresh: "Nouvelle suite",
    checks: "Scénarios",
    add: "+ Ajouter un scénario",
    run: "Lancer les tests smoke",
    running: "Tests en cours…",
    saved: "Suites enregistrées",
    history: "Historique",
    name: "Nom du scénario",
    path: "Chemin / URL",
    status: "Statut",
    visible: "Texte visible",
    selector: "Sélecteur CSS",
    actions: "Actions après le chargement",
    optional: "Facultatif",
    clear: "Effacer l’historique",
    errorChecks: "Erreurs qui font échouer le scénario",
    local: "tests locaux dans le navigateur",
    removeCase: "Supprimer le scénario",
    removeSuite: "Supprimer la suite enregistrée",
    suiteHint: "Nom local de la suite, p. ex. « Pré-prod — parcours critiques ».",
    baseHint: "URL de base complète avec https://, p. ex. https://test.example.com ; les chemins des scénarios y sont ajoutés.",
    blockedHint: "Un motif d’URL par ligne, p. ex. *://www.googletagmanager.com/*. Ne bloquez que les ressources sans importance pour le scénario.",
    nameHint: "Nom affiché dans l’historique, p. ex. « Connexion » ou « Panier ».",
    pathHint: "Chemin relatif à l’URL de base, p. ex. /panier, ou URL complète, p. ex. https://test.example.com/panier.",
    statusHint: "Statut HTTP attendu, p. ex. 200. Un code 3xx (p. ex. 301) teste la première réponse de redirection ; les autres, la réponse finale.",
    visibleHint: "Texte exact qui doit être visible après les actions, p. ex. « Merci pour votre commande ». Vide : contrôle désactivé.",
    selectorHint: "Sélecteur CSS qui doit exister, p. ex. main, #root ou [data-testid=\"checkout\"]. Vide : contrôle désactivé.",
    clickHint: "Sélecteur CSS de l’élément à cliquer, p. ex. button#cookie-accept.",
    waitHint: "Attente après le chargement en ms ; 500 attend une demi-seconde. Valeur autorisée : ≥ 0.",
    scrollXHint: "Position horizontale visée en px ; généralement 0.",
    scrollYHint: "Position verticale visée en px ; 500 fait défiler de 500 px depuis le haut.",
    presets: "Préréglages de frameworks",
    nextPreset: "+ Next.js",
    reactPreset: "+ React",
    detected: "Détecté",
    unknown: "aucun framework détecté",
    timeout: "Timeout (ms)",
    timeoutHint: "Attente maximale d’un élément cliquable en ms, p. ex. 3000. La valeur 0 fait une seule tentative immédiate.",
    removeAction: "Supprimer l’action",
    location: "Cible de la redirection",
    locationHint: "Adresse Location attendue, p. ex. /nouvelle-page. Vide : seul le statut est testé.",
    ignoreJsErrors: "Erreurs JS",
    ignoreConsoleErrors: "Erreurs de console",
    ignoreFailedRequests: "Requêtes échouées (4xx/5xx)",
    errorHint: "Coché : une telle erreur fait échouer le scénario.",
  },
  es: {
    suite: "Suite smoke",
    base: "URL base",
    blocked: "Recursos bloqueados",
    save: "Guardar suite",
    fresh: "Nueva suite",
    checks: "Escenarios",
    add: "+ Añadir escenario",
    run: "Ejecutar pruebas smoke",
    running: "Pruebas en curso…",
    saved: "Suites guardadas",
    history: "Historial",
    name: "Nombre del escenario",
    path: "Ruta / URL",
    status: "Estado",
    visible: "Texto visible",
    selector: "Selector CSS",
    actions: "Acciones tras la carga",
    optional: "Opcional",
    clear: "Borrar historial",
    errorChecks: "Errores que hacen fallar el escenario",
    local: "pruebas locales en el navegador",
    removeCase: "Quitar escenario",
    removeSuite: "Quitar suite guardada",
    suiteHint: "Nombre local de la suite, p. ej. «Preproducción: rutas críticas».",
    baseHint: "URL base completa con https://, p. ej. https://test.example.com; las rutas de los escenarios se añaden a ella.",
    blockedHint: "Un patrón de URL por línea, p. ej. *://www.googletagmanager.com/*. Bloquea solo recursos irrelevantes para el escenario.",
    nameHint: "Nombre en el historial, p. ej. «Inicio de sesión» o «Carrito».",
    pathHint: "Ruta relativa a la URL base, p. ej. /carrito, o URL completa, p. ej. https://test.example.com/carrito.",
    statusHint: "Estado HTTP esperado, p. ej. 200. Un código 3xx (p. ej. 301) comprueba la primera respuesta de redirección; los demás, la respuesta final.",
    visibleHint: "Texto exacto que debe verse tras las acciones, p. ej. «Gracias por tu pedido». Vacío: comprobación desactivada.",
    selectorHint: "Selector CSS que debe existir, p. ej. main, #root o [data-testid=\"checkout\"]. Vacío: comprobación desactivada.",
    clickHint: "Selector CSS del elemento en el que hacer clic, p. ej. button#cookie-accept.",
    waitHint: "Espera tras la carga en ms; 500 espera medio segundo. Valor permitido ≥ 0.",
    scrollXHint: "Posición horizontal de destino en px; normalmente 0.",
    scrollYHint: "Posición vertical de destino en px; 500 desplaza 500 px desde arriba.",
    presets: "Ajustes para frameworks",
    nextPreset: "+ Next.js",
    reactPreset: "+ React",
    detected: "Detectado",
    unknown: "no se detectó ningún framework",
    timeout: "Timeout (ms)",
    timeoutHint: "Espera máxima de un elemento clicable en ms, p. ej. 3000. Con 0 se hace un único intento inmediato.",
    removeAction: "Quitar acción",
    location: "Destino de la redirección",
    locationHint: "Dirección Location esperada, p. ej. /pagina-nueva. Vacío: solo se comprueba el estado.",
    ignoreJsErrors: "Errores de JS",
    ignoreConsoleErrors: "Errores de consola",
    ignoreFailedRequests: "Solicitudes fallidas (4xx/5xx)",
    errorHint: "Marcado: detectar ese error hace fallar el escenario.",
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
  de: {
    title: "Meta-Titel",
    metaDescription: "Meta Description",
    canonical: "Canonical",
    hreflang: "Hreflang",
    robots: "Meta robots",
    htmlLang: "HTML-Attribut lang",
    h1: "Genau eine H1",
    indexable: "Kein noindex / nofollow",
    canonicalSelf: "Canonical = aktuelle URL",
    hreflangXDefault: "Hreflang x-default",
    hreflangReciprocal: "Gegenseitige Hreflangs",
    titleLength: "Titellänge",
    metaDescriptionLength: "Description-Länge",
    robotsTxt: "robots.txt",
    sitemapXml: "sitemap.xml",
  },
  fr: {
    title: "Meta title",
    metaDescription: "Meta description",
    canonical: "Canonical",
    hreflang: "Hreflang",
    robots: "Meta robots",
    htmlLang: "Attribut HTML lang",
    h1: "Exactement un H1",
    indexable: "Sans noindex / nofollow",
    canonicalSelf: "Canonical = URL actuelle",
    hreflangXDefault: "Hreflang x-default",
    hreflangReciprocal: "Hreflangs réciproques",
    titleLength: "Longueur du title",
    metaDescriptionLength: "Longueur de la description",
    robotsTxt: "robots.txt",
    sitemapXml: "sitemap.xml",
  },
  es: {
    title: "Meta title",
    metaDescription: "Meta description",
    canonical: "Canonical",
    hreflang: "Hreflang",
    robots: "Meta robots",
    htmlLang: "Atributo lang de HTML",
    h1: "Exactamente un H1",
    indexable: "Sin noindex / nofollow",
    canonicalSelf: "Canonical = URL actual",
    hreflangXDefault: "Hreflang x-default",
    hreflangReciprocal: "Hreflangs recíprocos",
    titleLength: "Longitud del title",
    metaDescriptionLength: "Longitud de la description",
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
          {tr(lang, { en: `Custom text checks (${textChecks.length})`, pl: `Własne testy tekstu (${textChecks.length})`, de: `Eigene Textprüfungen (${textChecks.length})`, fr: `Contrôles de texte personnalisés (${textChecks.length})`, es: `Comprobaciones de texto propias (${textChecks.length})` })}
        </summary>
        <p className="seo-hint">
          {tr(lang, { en: "Extract CSS/XPath text or a RegExp match and check its length. For CSS/XPath, enter an attribute (e.g. content) to test it instead of element text.", pl: "Pobierz tekst CSS/XPath albo dopasowanie RegExp i sprawdź jego długość. Dla CSS/XPath podaj atrybut (np. content), aby testować wartość atrybutu zamiast tekstu.", de: "Extrahiert Text per CSS/XPath oder einen RegExp-Treffer und prüft die Länge. Bei CSS/XPath kann statt des Elementtexts ein Attribut (z. B. content) geprüft werden.", fr: "Extrait un texte CSS/XPath ou une correspondance RegExp et vérifie sa longueur. En CSS/XPath, indiquez un attribut (p. ex. content) pour le tester à la place du texte.", es: "Extrae texto con CSS/XPath o una coincidencia RegExp y comprueba su longitud. Con CSS/XPath puedes indicar un atributo (p. ej. content) en lugar del texto." })}
        </p>
        {textChecks.map((check, index) => (
          <div className="smoke-card text-check" key={check.id}>
            <div className="smoke-fields">
              <label>
                {tr(lang, { en: "Name", pl: "Nazwa", de: "Name", fr: "Nom", es: "Nombre" })}
                <input
                  value={check.name}
                  onChange={(event) =>
                    patchTextCheck(index, { name: event.target.value })
                  }
                />
              </label>
              <label>
                {tr(lang, { en: "Source", pl: "Źródło", de: "Quelle", fr: "Source", es: "Fuente" })}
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
                {tr(lang, { en: "Selector / XPath / RegExp", pl: "Selektor / XPath / RegExp", de: "Selektor / XPath / RegExp", fr: "Sélecteur / XPath / RegExp", es: "Selector / XPath / RegExp" })}
                <input
                  value={check.query}
                  onChange={(event) =>
                    patchTextCheck(index, { query: event.target.value })
                  }
                />
              </label>
              <label>
                {tr(lang, { en: "Attribute (optional)", pl: "Atrybut (opcjonalnie)", de: "Attribut (optional)", fr: "Attribut (facultatif)", es: "Atributo (opcional)" })}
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
                {tr(lang, { en: "Min. length", pl: "Min. długość", de: "Min. Länge", fr: "Longueur min.", es: "Longitud mín." })}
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
                {tr(lang, { en: "Max. length", pl: "Maks. długość", de: "Max. Länge", fr: "Longueur max.", es: "Longitud máx." })}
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
              title={tr(lang, { en: "Remove text check", pl: "Usuń test tekstu", de: "Textprüfung entfernen", fr: "Retirer le contrôle de texte", es: "Quitar comprobación de texto" })}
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
          {tr(lang, { en: `SEO (${item.seoChecks?.length ?? 0})`, pl: `SEO (${item.seoChecks?.length ?? 0})`, de: `SEO (${item.seoChecks?.length ?? 0})`, fr: `SEO (${item.seoChecks?.length ?? 0})`, es: `SEO (${item.seoChecks?.length ?? 0})` })}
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
  const [suite, setSuite] = useState(newSmokeSuite(lang));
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
      setRunError(tr(lang, { en: "Schedule not saved — fix the marked fields.", pl: "Harmonogram niezapisany — popraw oznaczone pola.", de: "Zeitplan nicht gespeichert – korrigiere die markierten Felder.", fr: "Planification non enregistrée — corrigez les champs signalés.", es: "Programación no guardada: corrige los campos marcados." }));
      return;
    }
    setRunError("");
    setSuite(next);
    await saveSuite(next);
    toast(periodMinutes ? (tr(lang, { en: "Schedule saved.", pl: "Harmonogram zapisany.", de: "Zeitplan gespeichert.", fr: "Planification enregistrée.", es: "Programación guardada." })) : (tr(lang, { en: "Schedule turned off.", pl: "Harmonogram wyłączony.", de: "Zeitplan deaktiviert.", fr: "Planification désactivée.", es: "Programación desactivada." })));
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
      setRunError(tr(lang, { en: "Fix the fields marked above.", pl: "Popraw pola oznaczone powyżej.", de: "Korrigiere die oben markierten Felder.", fr: "Corrigez les champs signalés ci-dessus.", es: "Corrige los campos marcados arriba." }));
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
            toast(tr(lang, { en: "Suite saved.", pl: "Suite zapisany.", de: "Suite gespeichert.", fr: "Suite enregistrée.", es: "Suite guardada." }));
          }}
        >
          {t.save}
        </button>
        <button onClick={() => setSuite(newSmokeSuite(lang))}>{t.fresh}</button>
      </div>
      <SmokeTransfer suite={suite} onImport={setSuite} lang={lang} />
      <fieldset className="schedule">
      <legend>{tr(lang, { en: "Schedule", pl: "Harmonogram", de: "Zeitplan", fr: "Planification", es: "Programación" })}</legend>
      <label>
        {tr(lang, { en: "Run in the background", pl: "Uruchamiaj w tle", de: "Im Hintergrund ausführen", fr: "Exécuter en arrière-plan", es: "Ejecutar en segundo plano" })}
        <select
          title={tr(lang, { en: "How often the saved suite runs in the background.", pl: "Częstotliwość testów w tle dla zapisanego suite’a.", de: "Wie oft die gespeicherte Suite im Hintergrund läuft.", fr: "Fréquence d’exécution en arrière-plan de la suite enregistrée.", es: "Frecuencia con la que se ejecuta la suite guardada en segundo plano." })}
          value={suite.schedule?.periodMinutes ?? 0}
          onChange={(event) => void setSchedule(Number(event.target.value))}
        >
          <option value={0}>{tr(lang, { en: "Off", pl: "Wyłączony", de: "Aus", fr: "Désactivé", es: "Desactivado" })}</option>
          {schedulePeriods.map((minutes) => (
            <option key={minutes} value={minutes}>
              {tr(lang, { en: "Every", pl: "Co", de: "Alle", fr: "Toutes les", es: "Cada" })} {minutes < 60 ? `${minutes} min` : `${minutes / 60} h`}
            </option>
          ))}
        </select>
      </label>
      <p className="seo-hint">
        {tr(lang, { en: "Changing this saves the suite. Background runs need Chrome to be running and use the saved version; a failed run leaves “!” on the icon.", pl: "Zmiana zapisuje suite. Testy w tle działają tylko przy uruchomionym Chrome i korzystają z zapisanej wersji; po nieudanym przebiegu na ikonie pojawi się „!”.", de: "Eine Änderung speichert die Suite. Hintergrundläufe benötigen ein laufendes Chrome und nutzen die gespeicherte Version; ein Fehlschlag hinterlässt „!“ am Symbol.", fr: "Modifier ce réglage enregistre la suite. Les exécutions en arrière-plan nécessitent Chrome ouvert et utilisent la version enregistrée ; un échec laisse « ! » sur l’icône.", es: "Al cambiarlo se guarda la suite. Las ejecuciones en segundo plano requieren Chrome abierto y usan la versión guardada; un fallo deja «!» en el icono." })}
      </p>
      </fieldset>
      <h3>{tr(lang, { en: "Import SEO checks", pl: "Import testów SEO", de: "SEO-Tests importieren", fr: "Importer des contrôles SEO", es: "Importar comprobaciones SEO" })}</h3>
      <p className="seo-hint">
        {tr(lang, { en: "Add the complete set or selected assertions to every scenario in this suite.", pl: "Dodaj cały zestaw albo zaznaczone kontrole do wszystkich scenariuszy w tym suite.", de: "Füge das komplette Set oder ausgewählte Prüfungen allen Szenarien dieser Suite hinzu.", fr: "Ajoutez tout le jeu ou les vérifications choisies à chaque scénario de cette suite.", es: "Añade el conjunto completo o las comprobaciones elegidas a todos los escenarios de la suite." })}
      </p>
      {(selectedSeoChecks.includes("titleLength") ||
        selectedSeoChecks.includes("metaDescriptionLength")) && (
        <div className="grid seo-rules">
          <label>
            Title min
            <input
              title={
                tr(lang, { en: "Minimum title character count for the length check.", pl: "Minimalna liczba znaków title dla testu długości.", de: "Mindestzeichenzahl des Titels für die Längenprüfung.", fr: "Nombre minimal de caractères du titre.", es: "Número mínimo de caracteres del título." })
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
                tr(lang, { en: "Maximum title character count for the length check.", pl: "Maksymalna liczba znaków title dla testu długości.", de: "Höchstzeichenzahl des Titels für die Längenprüfung.", fr: "Nombre maximal de caractères du titre.", es: "Número máximo de caracteres del título." })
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
                tr(lang, { en: "Minimum meta description character count for the length check.", pl: "Minimalna liczba znaków meta description dla testu długości.", de: "Mindestzeichenzahl der Meta Description für die Längenprüfung.", fr: "Nombre minimal de caractères de la meta description.", es: "Número mínimo de caracteres de la meta description." })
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
                tr(lang, { en: "Maximum meta description character count for the length check.", pl: "Maksymalna liczba znaków meta description dla testu długości.", de: "Höchstzeichenzahl der Meta Description für die Längenprüfung.", fr: "Nombre maximal de caractères de la meta description.", es: "Número máximo de caracteres de la meta description." })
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
          {tr(lang, { en: "Select all", pl: "Zaznacz wszystkie", de: "Alle auswählen", fr: "Tout sélectionner", es: "Seleccionar todo" })}
        </button>
        <button onClick={() => setSelectedSeoChecks([])}>
          {tr(lang, { en: "Select none", pl: "Odznacz wszystkie", de: "Auswahl aufheben", fr: "Tout désélectionner", es: "No seleccionar nada" })}
        </button>
        <button
          onClick={() => patch(applySeoChecks(suite, selectedSeoChecks))}
          disabled={!selectedSeoChecks.length}
        >
          {tr(lang, { en: "Add selected to all scenarios", pl: "Dodaj zaznaczone do wszystkich scenariuszy", de: "Auswahl zu allen Szenarien hinzufügen", fr: "Ajouter la sélection à tous les scénarios", es: "Añadir selección a todos los escenarios" })}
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
              tr(lang, { en: `Scenario “${item.name}” removed.`, pl: `Usunięto scenariusz „${item.name}”.`, de: `Szenario „${item.name}“ entfernt.`, fr: `Scénario « ${item.name} » supprimé.`, es: `Escenario «${item.name}» eliminado.` }),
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
            {tr(lang, { en: "Estimated time: about", pl: "Szacowany czas: ok.", de: "Geschätzte Dauer: etwa", fr: "Durée estimée : environ", es: "Duración estimada: aprox." })} {formatDuration(estimateMs({ type: "smoke", suite, trigger: "manual", lang }))}.{" "}
            {tr(lang, { en: "Smoke runs in background tabs.", pl: "Smoke działa w kartach w tle.", de: "Smoke läuft in Hintergrund-Tabs.", fr: "Les tests smoke s’exécutent dans des onglets en arrière-plan.", es: "Las pruebas smoke se ejecutan en pestañas en segundo plano." })}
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
                  tr(lang, { en: `Suite “${item.name}” deleted.`, pl: `Usunięto suite „${item.name}”.`, de: `Suite „${item.name}“ gelöscht.`, fr: `Suite « ${item.name} » supprimée.`, es: `Suite «${item.name}» eliminada.` }),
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
          <small>{new Date(run.createdAt).toLocaleString(lang)} · {tr(lang, { en: "Passed cases", pl: "Udane przypadki", de: "Bestandene Szenarien", fr: "Scénarios réussis", es: "Escenarios superados" })}: {run.results.filter(result => result.status === "passed").length}/{run.suiteSnapshot.cases.length} · {run.status === "passed" ? tr(lang, { en: "passed", pl: "zaliczony", de: "bestanden", fr: "réussi", es: "superado" }) : run.status === "failed" ? tr(lang, { en: "failed", pl: "błąd", de: "fehlgeschlagen", fr: "échec", es: "fallido" }) : tr(lang, { en: "stopped", pl: "zatrzymany", de: "gestoppt", fr: "arrêté", es: "detenido" })}{run.trigger === "schedule" ? (tr(lang, { en: " · scheduled", pl: " · z harmonogramu", de: " · geplant", fr: " · planifié", es: " · programada" })) : ""}</small>
          {previous && (
            <div className="smoke-diff">
              <small>{tr(lang, { en: "Compared with the run of", pl: "Względem przebiegu z", de: "Verglichen mit dem Lauf vom", fr: "Comparé à l’exécution du", es: "Comparado con la ejecución del" })} {new Date(previous.createdAt).toLocaleString(lang)}</small>
              {diffLines(diffSmokeRuns(previous, run), lang).map((line) => (
                <small key={line}>{line}</small>
              ))}
            </div>
          )}
          <div className="button-row"><button onClick={() => void removeWithUndo(lang, tr(lang, { en: `Run “${run.suiteName}” deleted.`, pl: `Usunięto przebieg „${run.suiteName}”.`, de: `Lauf „${run.suiteName}“ gelöscht.`, fr: `Exécution « ${run.suiteName} » supprimée.`, es: `Ejecución «${run.suiteName}» eliminada.` }), () => db.smokeRuns.delete(run.id), () => db.smokeRuns.put(run))}>{tr(lang, { en: "Delete", pl: "Usuń", de: "Löschen", fr: "Supprimer", es: "Eliminar" })}</button></div>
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
                  {interaction.routeChanged ? (tr(lang, { en: "route changed", pl: "zmiana adresu", de: "Route geändert", fr: "route modifiée", es: "ruta cambiada" })) : tr(lang, { en: "same route", pl: "ten sam adres", de: "gleiche Route", fr: "même route", es: "misma ruta" })} ·{" "}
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
        question={tr(lang, { en: `Permanently delete all smoke history (${runs.length})?`, pl: `Trwale usunąć całą historię smoke (${runs.length})?`, de: `Gesamten Smoke-Verlauf endgültig löschen (${runs.length})?`, fr: `Supprimer définitivement tout l’historique smoke (${runs.length}) ?`, es: `¿Eliminar permanentemente todo el historial smoke (${runs.length})?` })}
        onConfirm={async () => {
          await db.smokeRuns.clear();
          await reload();
          toast(tr(lang, { en: "Smoke history cleared.", pl: "Historia smoke wyczyszczona.", de: "Smoke-Verlauf gelöscht.", fr: "Historique smoke effacé.", es: "Historial smoke borrado." }));
        }}
      />
    </section>
  );
}
