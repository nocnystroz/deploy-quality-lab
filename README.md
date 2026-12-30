# Deploy Quality Lab

**🇬🇧 [English](#english) · 🇵🇱 [Polski](#polski)**

<p align="center"><img src="assets/deploy-quality-lab-icon.png" width="96" alt="Deploy Quality Lab icon"></p>

---

<a id="english"></a>

## 🇬🇧 English

**Deploy Quality Lab** is a standalone Chrome extension for comparing page performance and running smoke tests **before and after a deployment**. Everything runs locally in your browser — no SaaS, companion app, Native Messaging, local server or CLI. Measurements, HAR files and suites never leave Chrome. The full feature list and scope live in [ROADMAP.md](ROADMAP.md).

### Features

- **Performance profiles** — multiple URLs, any number of runs, warm-ups, P50 / median / P75 / P90, baseline comparison with percentage deltas and a "Total − TTFB" view.
- **Two local engines** — full Chrome page load with Core Web Vitals, or a lightweight HTTP request (fetch). Metrics: TTFB, total, DOMContentLoaded, load, FCP, LCP, CLS, INP, transfer, HTTP status.
- **Realistic conditions** — cache off, custom User-Agent, URL blocking, viewport / DPR / mobile mode, CPU and network throttling, scripted click / wait / scroll interactions. Actions run in every attempt (warm-ups + measurements + 1 diagnostic run per URL); do not use steps with a lasting effect (form submission, purchase).
- **Diagnostics** — HAR of the median run per URL, DevTools trace from a separate unmeasured run per URL, network waterfall, debug log.
- **Smoke tests** — saved suites with HTTP status, visible text, CSS selector, post-load actions, SEO assertions (title, description, canonical, hreflang, robots, sitemap…) and React / Next.js presets. Failures keep HAR, trace and a screenshot. JavaScript errors, console errors and failed requests (4xx/5xx) fail a scenario by default (each can be switched off per scenario; in suites saved before these checks existed they start switched off). A 3xx expected status tests the redirect and optionally its target; the "indexable" check also reads the X-Robots-Tag header. Saved suites can run on a schedule (off by default, only while Chrome is running) and each run is compared with the previous one.
- **Background runs** — a series runs in the extension's service worker: closing the panel does not stop it, reopening shows progress and Stop, and the icon shows a percentage badge. URLs are measured in rounds (A, B, A, B). A browser or extension restart ends the series and saves it as partial.
- **Before → deploy → after** — an "after" series takes the newest compatible "before" series, can run a smoke suite afterwards and shows one combined result: PASS, WARNING (regression beyond noise), FAIL (threshold or smoke; the regression % threshold counts only when the difference also exceeds the noise) or INCOMPLETE.
- **Ticket report** — verdict, deltas and test conditions copied as Markdown.
- **History and export** — filter, compare and export series to CSV, XLSX, HTML with charts and PDF; configurable retention.
- **Rating prompt** — a small dismissible bar after a successful export or copy, only after 7 days and 5 days of use.
- **UI in English, Polish, German, French, Spanish, Portuguese, Italian, Japanese and Turkish.** Follows the browser language (English for any other); you can switch it in the panel.

### Screenshots

| Profile & measurement | Before / after comparison | Smoke suite |
| --- | --- | --- |
| ![Profile](docs/screenshots/en-profile.png) | ![Results](docs/screenshots/en-results.png) | ![Smoke](docs/screenshots/en-smoke.png) |

*Profile setup with engine, runs and throttling; a before/after comparison where a slower script shows up as a red regression; a smoke suite with a passed run in history.*

### Install

```bash
npm install
npm run build
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the `dist/` folder. Click the extension icon to open the side panel.

### Quick workflow

1. Create a profile (URLs, 5+ runs, cache off) and run it as **Before change**.
2. Deploy.
3. Run the same profile as **After change** (the newest compatible baseline is preselected), optionally with a smoke suite.
4. Copy the ticket report, or export HAR, trace or the history report.

### Verify

```bash
npm run typecheck
npm test
npm run build
```

### Portable package

```bash
npm run release:prepare
```

Creates `release/deploy-speed-tester-<version>/` with a ready-to-load extension for macOS, Windows and Linux.

### Limits

No login automation — never put passwords or production data in suites. Measurements come from your machine and current Chrome; this is not multi-location load testing or RUM. Lighthouse stays manual (Chrome DevTools → Lighthouse). Framework detection is best-effort.

---

<a id="polski"></a>

## 🇵🇱 Polski

**Deploy Quality Lab** to samodzielna wtyczka Chrome do porównywania wydajności stron i wykonywania smoke-testów **przed i po wdrożeniu**. Wszystko działa lokalnie w przeglądarce — bez SaaS, aplikacji towarzyszącej, Native Messaging, lokalnego serwera ani CLI. Pomiary, HAR-y i suite’y nie opuszczają Chrome. Pełną listę funkcji i zakres opisuje [ROADMAP.md](ROADMAP.md).

### Funkcje

- **Profile wydajności** — wiele URL-i, dowolna liczba runów, warm-upy, P50 / mediana / P75 / P90, porównanie z baseline, delty procentowe i widok „Total − TTFB”.
- **Dwa silniki lokalne** — pełne ładowanie w Chrome z Core Web Vitals albo lekki request HTTP (fetch). Metryki: TTFB, total, DOMContentLoaded, load, FCP, LCP, CLS, INP, transfer, status HTTP.
- **Realistyczne warunki** — cache off, własny User-Agent, blokady URL, viewport / DPR / tryb mobilny, throttling CPU i sieci, interakcje: klik, oczekiwanie, scroll. Akcje wykonują się w każdej próbie (rozgrzewki + pomiary + 1 run diagnostyczny na URL); nie używaj kroków z trwałym skutkiem (wysyłka formularza, zakup).
- **Diagnostyka** — HAR medianowego runu dla każdego URL, trace DevTools z osobnego, niemierzonego runu dla każdego URL, waterfall sieci, log debug.
- **Smoke testy** — zapisane suite’y ze statusem HTTP, widocznym tekstem, selektorem CSS, akcjami po załadowaniu, asercjami SEO (title, description, canonical, hreflang, robots, sitemap…) i presetami React / Next.js. Przy błędzie zapisywane są HAR, trace i screenshot. Błędy JavaScript, błędy konsoli i nieudane żądania (4xx/5xx) domyślnie oblewają scenariusz (każdy rodzaj można wyłączyć per scenariusz; w suite’ach zapisanych przed dodaniem tych kontroli są na starcie wyłączone). Oczekiwany status 3xx sprawdza przekierowanie i opcjonalnie jego cel; kontrola „indexable” czyta też nagłówek X-Robots-Tag. Zapisane suite’y mogą działać według harmonogramu (domyślnie wyłączony, tylko przy uruchomionym Chrome), a każdy przebieg jest porównywany z poprzednim.
- **Testy w tle** — seria działa w service workerze rozszerzenia: zamknięcie panelu jej nie przerywa, po ponownym otwarciu widać postęp i działa Stop, a ikona pokazuje procent. URL-e są mierzone w rundach (A, B, A, B). Restart przeglądarki lub rozszerzenia kończy serię i zapisuje ją jako częściową.
- **Przed → deploy → po** — seria „po” bierze najnowszą zgodną serię „przed”, może następnie uruchomić suite smoke i pokazuje jeden łączny wynik: OK, UWAGA (regresja większa niż szum), BŁĄD (próg lub smoke; próg regresji % liczy się tylko, gdy różnica przekracza też szum) albo NIEPEŁNY.
- **Raport do ticketu** — werdykt, delty i warunki testu kopiowane jako Markdown.
- **Historia i eksport** — filtrowanie, porównywanie i eksport serii do CSV, XLSX, HTML z wykresami i PDF; konfigurowalna retencja.
- **Prośba o ocenę** — mały pasek do zamknięcia po udanym eksporcie lub kopiowaniu, dopiero po 7 dniach i 5 dniach używania.
- **Interfejs po polsku, angielsku, niemiecku, francusku, hiszpańsku, portugalsku, włosku, japońsku i turecku.** Domyślnie zgodny z językiem przeglądarki (dla pozostałych angielski); można go zmienić w panelu.

### Zrzuty ekranu

| Profil i pomiar | Porównanie przed / po | Suite smoke |
| --- | --- | --- |
| ![Profil](docs/screenshots/pl-profile.png) | ![Wyniki](docs/screenshots/pl-results.png) | ![Smoke](docs/screenshots/pl-smoke.png) |

*Konfiguracja profilu z silnikiem, runami i throttlingiem; porównanie przed/po, w którym wolniejszy skrypt widać jako czerwoną regresję; suite smoke z zaliczonym przebiegiem w historii.*

### Instalacja

```bash
npm install
npm run build
```

W Chrome otwórz `chrome://extensions`, włącz **Developer mode**, wybierz **Load unpacked** i wskaż katalog `dist/`. Kliknięcie ikony rozszerzenia otwiera panel boczny.

### Szybki przepływ

1. Utwórz profil (URL-e, 5+ runów, cache off) i uruchom jako **Przed zmianą**.
2. Wykonaj deploy.
3. Uruchom ten sam profil jako **Po zmianie** (najnowszy zgodny baseline jest wybrany domyślnie), opcjonalnie z suite smoke.
4. Skopiuj raport do ticketu albo pobierz HAR, trace lub raport historii.

### Weryfikacja

```bash
npm run typecheck
npm test
npm run build
```

### Pakiet przenośny

```bash
npm run release:prepare
```

Polecenie tworzy `release/deploy-speed-tester-<wersja>/` z gotowym rozszerzeniem dla macOS, Windows i Linuksa.

### Ograniczenia

Brak automatyzacji logowania — nie umieszczaj w suite’ach haseł ani danych produkcyjnych. Pomiary pochodzą z Twojej maszyny i bieżącego Chrome; to nie jest test obciążeniowy z wielu lokalizacji ani RUM. Lighthouse pozostaje ręczny (Chrome DevTools → Lighthouse). Wykrywanie frameworków jest informacyjne.
