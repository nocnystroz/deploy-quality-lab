# Chrome Web Store — dane do formularza

## Podstawy
- Nazwa: Deploy Quality Lab
- Kategoria: Narzędzia dla programistów (Developer Tools)
- Języki: polski, angielski
- Strona: https://ion301.com
- Pomoc: https://github.com/nocnystroz/deploy-quality-lab/issues
- Polityka prywatności: https://github.com/nocnystroz/deploy-quality-lab/blob/main/PRIVACY.md
- Grafiki: `marketing/screenshots/pl/`, `marketing/screenshots/en/` (1280×800)
- Ikona sklepu: `marketing/promo/icon-128.png`
- Kafle: `marketing/promo/{pl,en}/small-440x280.png`, `marquee-1400x560.png`
- Miniatura: `marketing/video/thumbnail.png`; napisy: `marketing/video/captions-en.srt`, `captions-pl.srt`
- Film (pole „YouTube video”, obie wersje językowe): https://youtu.be/n56fVrFy6Tg — niepubliczny, tytuł i opis EN/PL, napisy EN/PL

## Krótki opis (limit 132 znaki)
PL: Sprawdź, czy wdrożenie nic nie zepsuło: szybkość, Core Web Vitals, smoke testy i SEO przed i po. Lokalnie w Chrome.

EN: Check your deploy broke nothing: speed, Core Web Vitals, smoke and SEO tests, before and after. All local in Chrome.

## Opis szczegółowy — PL
Deploy Quality Lab porównuje stronę przed wdrożeniem i po nim — bez serwera, konta i dodatkowych programów.

WYDAJNOŚĆ
• Total, TTFB, DOMContentLoaded, Load, FCP, LCP, CLS, INP i transfer
• Wiele prób i adresów, P50/P75/P90, ograniczanie CPU i sieci, widok mobilny
• Werdykt: regresja, bez zmian lub poprawa, z uwzględnieniem szumu pomiaru
• Własne progi jakości

SMOKE TESTY I SEO
• Status HTTP, przekierowania, widoczny tekst, selektory i kroki po załadowaniu
• Błędy JavaScript, konsoli i nieudane żądania
• Title, description, canonical, hreflang, robots, X-Robots-Tag, sitemap

HISTORIA I RAPORTY
• Przepływ „przed → po” z jednym wynikiem
• Trendy, waterfall, eksport CSV, XLSX, PDF, HTML, HAR i trace
• Raport w Markdown do zgłoszenia
• Opcjonalny harmonogram (działa, gdy przeglądarka jest uruchomiona)

Dane zostają w Twojej przeglądarce. Podczas testu Chrome pokazuje informację o debugowaniu karty — to normalne: wtyczka tak mierzy stronę. Wyniki to pomiary laboratoryjne z Twojego komputera, nie dane od prawdziwych użytkowników.

## Detailed description — EN
Deploy Quality Lab compares your site before and after a deploy — no server, account or extra software.

PERFORMANCE
• Total, TTFB, DOMContentLoaded, Load, FCP, LCP, CLS, INP and transfer size
• Multiple runs and URLs, P50/P75/P90, CPU and network throttling, mobile viewport
• Verdict: regression, no change or improvement, with measurement noise taken into account
• Your own quality thresholds

SMOKE TESTS AND SEO
• HTTP status, redirects, visible text, selectors and post-load steps
• JavaScript errors, console errors and failed requests
• Title, description, canonical, hreflang, robots, X-Robots-Tag, sitemap

HISTORY AND REPORTS
• "Before → after" flow with a single result
• Trends, waterfall, CSV, XLSX, PDF, HTML, HAR and trace export
• Markdown report for your ticket
• Optional schedule (runs while the browser is open)

Your data stays in your browser. During a test Chrome shows a tab-debugging notice — this is expected: it is how the extension measures the page. Results are lab measurements from your machine, not real-user data.

## Privacy practices (wypełniaj po angielsku)

**Single purpose**
Test a website's performance and basic correctness before and after a deployment, locally in the browser.

**Permission justifications**
| Permission | Justification |
|---|---|
| sidePanel | The whole user interface is a side panel. |
| storage | Saves settings, the progress of a running test and the schedule locally. |
| tabs | Opens, tracks and closes test tabs and reads the active tab URL when the user clicks "Use current page". |
| windows | Opens the panel in a separate window on request. |
| debugger | Uses the Chrome DevTools Protocol on test tabs to emulate network, CPU and viewport, capture requests, errors and traces for the measurements. |
| scripting | Reads performance metrics and page content for checks, runs user-defined steps and the element picker. |
| downloads | Saves reports and exports the user requests. |
| alarms | Runs the optional schedule and resumes a test after the service worker sleeps. |
| Host access `<all_urls>` | The user can test any website, including staging and local environments, so the addresses are not known in advance. |

**Remote code:** No, I am not using remote code.

**Data usage:** dane nie opuszczają przeglądarki do autora ani stron trzecich. Przeczytaj przy wypełnianiu definicję zbierania danych w formularzu; potwierdź trzy oświadczenia (brak sprzedaży, brak użycia poza celem, brak oceny zdolności kredytowej).

## Instrukcja dla recenzenta (Test instructions)
No account is needed. Open the side panel, accept the notice, enter https://example.com, set Runs to 3 and click the run button. Then open the Smoke tab and run the default scenario.

## Pozostałe pola formularza

### Store listing (osobno dla EN i PL)
| Pole | Wartość |
|---|---|
| Store icon | `marketing/promo/icon-128.png` |
| Screenshots (5) | `marketing/screenshots/en/` lub `pl/` |
| Small promo tile 440×280 | `marketing/promo/en/` lub `pl/small-440x280.png` |
| Marquee 1400×560 | `marketing/promo/en/` lub `pl/marquee-1400x560.png` |
| Official URL | ion301.com (wymaga weryfikacji domeny w Search Console) |
| Homepage URL | https://ion301.com |
| Support URL | https://github.com/nocnystroz/deploy-quality-lab/issues |
| Mature content | No / Nie |
| Domyślny język | English |

Nazwa i krótki opis przychodzą z paczki (`_locales/en`, `_locales/pl`).

### Distribution
Visibility: Public · Regions: All regions · Pricing: Free · In-app purchases: brak (link „Kup mi kawę” to dobrowolne wsparcie, nie odblokowuje funkcji).

### Privacy practices
- Privacy policy URL: https://github.com/nocnystroz/deploy-quality-lab/blob/main/PRIVACY.md
- Data usage — kategorie: nie zaznaczaj żadnej, jeśli definicja w formularzu nadal dotyczy danych wysyłanych poza urządzenie (przeczytaj ją przed zaznaczeniem).
- Trzy oświadczenia (certifications): zaznacz wszystkie.

### Instrukcja dla recenzenta — PL (do wglądu; w formularzu użyj angielskiej)
Konto nie jest potrzebne. Otwórz panel boczny, zaakceptuj informację, wpisz https://example.com, ustaw 3 runy i uruchom test. Potem w zakładce Smoke uruchom domyślny scenariusz.

### Tylko Ty możesz uzupełnić
- e-mail kontaktowy wydawcy i jego weryfikacja (ustawienia konta)
- status „trader / non-trader” (wymóg UE)
- opłata rejestracyjna konta, jeśli jeszcze nieopłacona

## Przed wysłaniem
- [x] opis i nazwa w `_locales` (EN domyślny, PL)
- [x] ikony 16/32/48/128
- [x] film, grafiki, kafle
- [ ] test w zwykłym Chrome z prawdziwym panelem bocznym
- [ ] paczka: `release/deploy-quality-lab-<wersja>.zip`
