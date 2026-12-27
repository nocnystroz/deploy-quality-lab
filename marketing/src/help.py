"""Strony pomocy w stylu ion301.com (PL i EN).

uv run --with pillow python marketing/src/help.py <katalog-zrzutów-z-capture.py>
Wynik w marketing/help/: {pl,en}.html (podgląd całej strony), {pl,en}-wp.html (treść do
wklejenia w WordPress) i img/*.webp.
"""
import json, re, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SHOTS = Path(sys.argv[1])
OUT = ROOT / "marketing" / "help"
VERSION = json.loads((ROOT / "src" / "manifest.json").read_text())["version"]

# Style treści przejęte z pomocy Ion SEO (te same klasy ix-*), więc fragment działa w tym samym szablonie.
CONTENT_CSS = ".ionseo-project{max-width:1180px;margin:auto}.ionseo-project .ix-note{padding:18px 22px;background:#f0f8f1;border-left:4px solid #3cb538;border-radius:8px}.ionseo-project img{display:block;max-width:100%;height:auto;border:1px solid #dce8de;border-radius:12px}.ionseo-project table{width:100%;border-collapse:collapse;margin:16px 0 24px;font-size:15px}.ionseo-project th,.ionseo-project td{border-bottom:1px solid #dce8de;padding:10px 8px;text-align:left;vertical-align:top}.ionseo-project .ix-table{overflow-x:auto}.ionseo-project .ix-shot{margin:18px auto 30px;max-width:420px;text-align:center}.ionseo-project .ix-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;align-items:start}.ionseo-project .ix-pair .ix-shot{margin:10px auto}.ionseo-project .ix-meta{font-size:14px;color:#526258;border-left:3px solid #3cb538;padding-left:12px}.ionseo-project h2{margin-top:48px}.ionseo-project h2,.ionseo-project h3{scroll-margin-top:100px}.ionseo-project .ix-toc{columns:2 240px}"

# Odpowiednik typografii szablonu — tylko dla samodzielnego podglądu.
PAGE_CSS = """*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:#111;background:#fff}
.bar{background:#08351a;border-bottom:1px solid #3cb53830;padding:22px 5%}.bar img{display:block;height:32px}
.hero{background:#08351a radial-gradient(circle,#3cb53830 1px,transparent 1px);background-size:22px 22px;color:#fff;padding:56px 5% 48px}
.label{font-size:.7rem;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#3cb538}
.hero h1{font-size:clamp(2rem,4vw,3rem);font-weight:800;line-height:1.1;text-transform:uppercase;margin:16px 0 20px}.hero p.lead{color:#d1d5db;max-width:42rem;margin:0}
main{padding:64px 5%}.offer-content h2{font-size:1.6rem;font-weight:800;color:#08351a;text-transform:uppercase;margin:48px 0 16px}
.offer-content h3{font-size:1.2rem;font-weight:700;color:#24292e;text-transform:uppercase;margin:32px 0 12px}
.offer-content p,.offer-content li,.offer-content td{color:#374151;line-height:1.8;font-size:.95rem}.offer-content a{color:#3cb538}
kbd{font-family:monospace}footer{background:#08351a;color:#d1d5db;padding:24px 5%;font-size:14px}footer a{color:#3cb538}"""

L = {
    "pl": dict(label="Narzędzia", h1="Deploy Quality Lab — pomoc: funkcje wtyczki krok po kroku",
               title="Deploy Quality Lab — pomoc i instrukcja: wszystkie funkcje wtyczki",
               lead="Instrukcja wtyczki Deploy Quality Lab: co robi każda funkcja, jak jej użyć i jakich uprawnień potrzebuje.",
               intro=f"<strong>Pomoc do wtyczki Deploy Quality Lab (wersja {VERSION}):</strong> jak porównać stronę przed wdrożeniem i po nim, jak czytać wyniki i gdzie wtyczka ma granice.",
               back="← Wróć do strony Deploy Quality Lab", page="/pl/narzedzia/deploy-quality-lab/", toc="Spis treści", how="Jak użyć", perm="Uprawnienia", lim="Ograniczenia", privacy="Polityka prywatności"),
    "en": dict(label="Tools", h1="Deploy Quality Lab — help: every feature step by step",
               title="Deploy Quality Lab — help and user guide",
               lead="User guide for the Deploy Quality Lab extension: what each feature does, how to use it and what permissions it needs.",
               intro=f"<strong>Help for Deploy Quality Lab (version {VERSION}):</strong> how to compare a site before and after a deploy, how to read the results and where the extension stops.",
               back="← Back to Deploy Quality Lab", page="/en/tools/deploy-quality-lab/", toc="Contents", how="How to use", perm="Permissions", lim="Limits", privacy="Privacy policy"),
}

# (id, pl, en, [podsekcje]); podsekcja: (id, obraz(y), alt, {pl/en: (tytuł, opis, jak, uprawnienia, ograniczenia)})
def S(i, shots, pl, en):
    return dict(id=i, shots=shots, pl=pl, en=en)


SECTIONS = [
    ("start", "Na początek", "Getting started", [
        S("pierwsze-uruchomienie", ["header"],
          ("Pierwsze uruchomienie", "Kliknij ikonę wtyczki, aby otworzyć panel boczny. Przy pierwszym uruchomieniu zaakceptuj zasady użycia. W nagłówku przełączysz język (PL/EN) i otworzysz panel w osobnym oknie (↗). Praca dzieli się na trzy zakładki: Profile, Wyniki i Smoke.", "Testuj tylko strony, do których masz uprawnienia. Nie wpisuj haseł ani danych produkcyjnych.", None, "Nie działa na stronach wewnętrznych Chrome ani w Chrome Web Store."),
          ("First run", "Click the extension icon to open the side panel. On first run accept the terms of use. The header lets you switch language (PL/EN) and open the panel in a separate window (↗). There are three tabs: Profiles, Results and Smoke.", "Test only sites you are authorised to test. Do not enter passwords or production data.", None, "It does not work on Chrome internal pages or in the Chrome Web Store.")),
        S("przed-po", ["runbox"],
          ("Przepływ „przed → po”", "Najkrótsza droga do odpowiedzi, czy wdrożenie coś zepsuło.", "1. Utwórz profil i uruchom go jako „Przed zmianą”. 2. Wdróż zmiany. 3. Uruchom ten sam profil jako „Po zmianie” — najnowsza zgodna seria „przed” wybierze się sama; możesz też dołączyć smoke testy. 4. Przeczytaj werdykt i skopiuj raport do zgłoszenia.", None, None),
          ("The “before → after” flow", "The shortest way to find out whether a deploy broke something.", "1. Create a profile and run it as “Before change”. 2. Deploy. 3. Run the same profile as “After change” — the newest compatible “before” series is preselected; you can add smoke tests. 4. Read the verdict and copy the ticket report.", None, None)),
    ]),
    ("wydajnosc", "Pomiar wydajności", "Performance measurement", [
        S("profile", ["panel-profile"],
          ("Profile", "Profil zapisuje, co i jak mierzyć: adresy URL (po jednym w wierszu), silnik, liczbę runów i agregację (P50, mediana, P75, P90). Silnik „Chrome / CWV” ładuje pełną stronę, silnik fetch wysyła lekkie żądanie HTTP.", "Wpisz nazwę i adresy (albo „Użyj bieżącej strony”), ustaw co najmniej 5 runów i kliknij „Uruchom test”. Profile można duplikować oraz importować i eksportować jako JSON.", "debugger, tabs, dostęp do testowanych stron.", "Przy silniku Chrome karta testowa otwiera się na pierwszym planie — nie przełączaj kart do końca testu."),
          ("Profiles", "A profile stores what to measure and how: URLs (one per line), engine, number of runs and aggregation (P50, median, P75, P90). The “Chrome / CWV” engine loads the full page; the fetch engine sends a lightweight HTTP request.", "Enter a name and URLs (or use the current page), set at least 5 runs and click “Run test”. Profiles can be duplicated and imported or exported as JSON.", "debugger, tabs, access to the tested sites.", "With the Chrome engine the test tab opens in the foreground — do not switch tabs until the test ends.")),
        S("warunki", [],
          ("Warunki testu", "Wyłączony cache, spowolnienie CPU, limity pobierania i wysyłania, opóźnienie, rozmiar viewportu, DPR, tryb mobilny, rozgrzewki, odstęp między runami, własny User-Agent i blokowane wzorce URL.", "Ustaw te same warunki dla serii „przed” i „po” — inaczej porównanie nie ma sensu, a wtyczka ostrzeże o różnym kontekście.", None, None),
          ("Test conditions", "Cache off, CPU slowdown, download and upload limits, latency, viewport size, DPR, mobile mode, warm-ups, interval between runs, custom User-Agent and blocked URL patterns.", "Use the same conditions for the “before” and “after” series — otherwise the comparison is meaningless and the extension warns about a different context.", None, None)),
        S("interakcje", [],
          ("Interakcje", "Kliknięcie, oczekiwanie i przewinięcie po załadowaniu strony — potrzebne np. do pomiaru INP.", "Wpisz selektor CSS albo użyj „Wskaż na stronie”; selektory sprawdzisz na aktywnej karcie.", "scripting.", "Akcje powtarzają się w każdej próbie (rozgrzewki, pomiary i 1 run diagnostyczny na URL). Nie używaj kroków z trwałym skutkiem, np. wysyłki formularza czy zakupu."),
          ("Interactions", "Click, wait and scroll after the page loads — needed for example to measure INP.", "Type a CSS selector or use “Pick on page”; selectors can be validated on the active tab.", "scripting.", "Actions repeat in every attempt (warm-ups, measurements and 1 diagnostic run per URL). Do not use steps with a lasting effect such as form submission or purchase.")),
        S("w-tle", [],
          ("Testy w tle", "Seria działa w service workerze: zamknięcie panelu jej nie przerywa, a ikona pokazuje postęp w procentach. Adresy są mierzone w rundach (A, B, A, B).", "Otwórz panel ponownie, aby zobaczyć postęp lub zatrzymać test po bieżącym runie.", "alarms, storage.", "Restart przeglądarki lub wtyczki kończy serię i zapisuje ją jako częściową."),
          ("Background runs", "A series runs in the service worker: closing the panel does not stop it and the icon shows progress in percent. URLs are measured in rounds (A, B, A, B).", "Reopen the panel to see progress or to stop after the current run.", "alarms, storage.", "A browser or extension restart ends the series and saves it as partial.")),
    ]),
    ("wyniki", "Wyniki i porównania", "Results and comparisons", [
        S("werdykt", ["verdict"],
          ("Werdykt", "Seria „po” dostaje jeden łączny wynik: OK, UWAGA (regresja większa niż szum), BŁĄD (przekroczony próg lub nieudany smoke) albo NIEPEŁNY. Próg regresji w procentach liczy się tylko wtedy, gdy różnica przekracza też szum pomiaru.", "Własne progi (ms i Regresja %) ustawisz w profilu.", None, None),
          ("Verdict", "An “after” series gets one combined result: PASS, WARNING (regression beyond noise), FAIL (threshold exceeded or smoke failed) or INCOMPLETE. The regression % threshold counts only when the difference also exceeds the measurement noise.", "Set your own thresholds (ms and Regression %) in the profile.", None, None)),
        S("metryki", ["table", "spread"],
          ("Tabela metryk", "Total, TTFB, Total − TTFB, DOMContentLoaded, Load, FCP, LCP, CLS i INP — przed, po i różnica. Pod tabelą rozrzut czasu całkowitego w kolejnych runach.", "Kolor wartości: zielony — dobra, bursztynowy — wymaga poprawy, czerwony — słaba (progi CWV). Kolor różnicy: zielony — poprawa, czerwony — regresja, brak koloru — w granicach rozrzutu.", None, "To pomiary laboratoryjne z Twojego komputera, nie dane od prawdziwych użytkowników."),
          ("Metrics table", "Total, TTFB, Total − TTFB, DOMContentLoaded, Load, FCP, LCP, CLS and INP — before, after and difference. Below, the spread of total time across runs.", "Value colour: green is good, amber needs improvement, red is poor (CWV thresholds). Difference colour: green is better, red is a regression, no colour is within the spread.", None, "These are lab measurements from your computer, not real-user data.")),
        S("waterfall", ["waterfall"],
          ("Waterfall, HAR i trace", "Dla każdego URL: waterfall żądań z filtrem, HAR medianowego runu, trace DevTools z osobnego, niemierzonego runu oraz log debug (w trybie debug).", "Rozwiń „Waterfall sieci” na karcie serii; przyciski HAR i TRACE pobierają pliki.", "debugger, downloads.", "Pliki HAR i trace mogą zawierać adresy i nagłówki — sprawdź je przed udostępnieniem."),
          ("Waterfall, HAR and trace", "For each URL: a filterable request waterfall, the HAR of the median run, a DevTools trace from a separate unmeasured run and a debug log (in debug mode).", "Expand the network waterfall on a series card; the HAR and TRACE buttons download the files.", "debugger, downloads.", "HAR and trace files may contain addresses and headers — check them before sharing.")),
        S("porownanie", ["compare"],
          ("Porównanie dowolnych serii", "Zestawia dwie wybrane serie z historii.", "Kliknij „Porównaj” na dwóch kartach: pierwsza jest baseline, druga porównywaną.", None, "Przy różnym URL, silniku lub konfiguracji porównuj ostrożnie."),
          ("Comparing any two series", "Puts any two series from history side by side.", "Click “Compare” on two cards: the first is the baseline, the second is compared.", None, "Compare carefully if the URL, engine or configuration differ.")),
        S("historia", ["trend", "filters"],
          ("Historia i trend", "Wykres widocznych serii dla wybranego wskaźnika oraz filtry po tekście, profilu, typie i dacie.", "Liczbę przechowywanych serii (retencję) ustawisz w tej samej zakładce; usunięcie pojedynczej serii można cofnąć.", "storage.", "Historia jest tylko w tej przeglądarce; usunięcie wtyczki usuwa dane."),
          ("History and trend", "A chart of the visible series for a chosen metric, plus filters by text, profile, type and date.", "Set how many series to keep (retention) on the same tab; deleting a single series can be undone.", "storage.", "History lives only in this browser; removing the extension removes the data.")),
        S("eksport", ["actions", "export"],
          ("Raport i eksport", "„Raport do ticketu” kopiuje werdykt, różnice i warunki testu jako Markdown. Historię wyeksportujesz do CSV, XLSX, HTML z wykresami i PDF.", "Pojedynczą serię eksportujesz z jej karty; w „Eksporcie historii” wybierz metryki i format — obejmie widoczne serie.", "downloads.", "Eksport PDF i surowe komunikaty przeglądarki są po angielsku."),
          ("Report and export", "“Ticket report” copies the verdict, deltas and test conditions as Markdown. History exports to CSV, XLSX, HTML with charts and PDF.", "Export a single series from its card; under “History export” pick metrics and format — it covers the visible series.", "downloads.", "PDF export and raw browser messages are in English.")),
    ]),
    ("smoke", "Smoke testy i SEO", "Smoke tests and SEO", [
        S("suite", ["panel-smoke"],
          ("Smoke suite", "Zestaw scenariuszy pod jednym adresem bazowym: ścieżka, oczekiwany status HTTP, widoczny tekst, selektor CSS i akcje po załadowaniu. Są też presety React i Next.js.", "Ustaw adres bazowy, dodaj scenariusze, zapisz suite i kliknij „Uruchom smoke testy”. Suite można przenosić jako JSON.", "debugger, scripting, dostęp do testowanych stron.", "Brak automatyzacji logowania."),
          ("Smoke suite", "A set of scenarios under one base URL: path, expected HTTP status, visible text, CSS selector and post-load actions. React and Next.js presets are included.", "Set the base URL, add scenarios, save the suite and run the smoke tests. Suites can be moved as JSON.", "debugger, scripting, access to the tested sites.", "No login automation.")),
        S("seo", ["seo"],
          ("Błędy i kontrole SEO", "Błędy JavaScript, konsoli i nieudane żądania (4xx/5xx) domyślnie oblewają scenariusz. SEO: title, description, canonical, hreflang, robots, atrybut lang, H1, długości, robots.txt i sitemap.xml. Oczekiwany status 3xx sprawdza przekierowanie i opcjonalnie jego cel; „Bez noindex” czyta też X-Robots-Tag.", "Zaznacz kontrole w scenariuszu albo dodaj zestaw do wszystkich przez „Import testów SEO”.", None, "W suite’ach zapisanych przed dodaniem kontroli błędów są one na starcie wyłączone. Wykrywanie frameworków ma charakter informacyjny."),
          ("Errors and SEO checks", "JavaScript errors, console errors and failed requests (4xx/5xx) fail a scenario by default. SEO: title, description, canonical, hreflang, robots, lang attribute, H1, lengths, robots.txt and sitemap.xml. A 3xx expected status tests the redirect and optionally its target; the no-noindex check also reads X-Robots-Tag.", "Tick the checks in a scenario or add a set to all of them via the SEO test import.", None, "In suites saved before the error checks existed they start switched off. Framework detection is informational.")),
        S("przebiegi", ["smoke-result", "schedule"],
          ("Przebiegi i harmonogram", "Każdy przebieg jest porównywany z poprzednim (nowe błędy). Przy błędzie zapisywane są HAR, trace i zrzut ekranu. Harmonogram uruchamia zapisany suite co 15 min, 1 h, 6 h lub 24 h.", "Wybierz częstotliwość w polu „Uruchamiaj w tle”; po nieudanym przebiegu na ikonie pojawi się „!”.", "alarms.", "Harmonogram jest domyślnie wyłączony i działa tylko przy uruchomionym Chrome."),
          ("Runs and schedule", "Each run is compared with the previous one (new failures). Failures keep a HAR, trace and screenshot. The schedule runs a saved suite every 15 min, 1 h, 6 h or 24 h.", "Pick the frequency under “Run in the background”; after a failed run the icon shows “!”.", "alarms.", "The schedule is off by default and works only while Chrome is running.")),
    ]),
]

PERMS = [
    ("sidePanel", "Interfejs w panelu bocznym", "The interface in the side panel"),
    ("storage", "Ustawienia, postęp testu, harmonogram", "Settings, test progress, schedule"),
    ("tabs, windows", "Karty testowe i osobne okno", "Test tabs and the separate window"),
    ("debugger", "Emulacja sieci i CPU, żądania, błędy i trace", "Network and CPU emulation, requests, errors and traces"),
    ("scripting", "Metryki, sprawdzanie strony, akcje i wskaźnik elementów", "Metrics, page checks, actions and element picker"),
    ("downloads", "Zapis raportów i eksportów", "Saving reports and exports"),
    ("alarms", "Harmonogram i wznawianie testu", "Schedule and resuming a test"),
    ("&lt;all_urls&gt;", "Testowanie dowolnej strony, także staging i localhost", "Testing any site, including staging and localhost"),
]


def images(lang):
    (OUT / "img").mkdir(parents=True, exist_ok=True)
    tags = {}
    for section in SECTIONS:
        for s in section[3]:
            for name in s["shots"]:
                im = Image.open(SHOTS / f"{lang}-2x" / f"{name}.png").convert("RGB")
                file = f"dql-pomoc-{name}-{lang}.webp"
                im.save(OUT / "img" / file, quality=88)
                alt = f"Deploy Quality Lab: {s[lang][0]}"
                tags[name] = f'<figure class="ix-shot"><a href="img/{file}"><img src="img/{file}" width="{im.width}" height="{im.height}" alt="{alt}" loading="lazy" decoding="async"></a></figure>'
    return tags


def content(lang):
    t, img, n = L[lang], images(lang), 1 if lang == "pl" else 2
    h = [f"<style>{CONTENT_CSS}</style>", '<div class="ionseo-project" id="pomoc">', f"<p>{t['intro']}</p>", f'<p><a href="{t["page"]}">{t["back"]}</a></p>',
         f"<h2>{t['toc']}</h2>", '<ul class="ix-toc">']
    priv_h = "Prywatność i uprawnienia" if lang == "pl" else "Privacy and permissions"
    for sec in SECTIONS:
        subs = "".join(f'<li><a href="#{s["id"]}">{s[lang][0]}</a></li>' for s in sec[3])
        h.append(f'<li><a href="#{sec[0]}">{sec[n]}</a><ul>{subs}</ul></li>')
    h.append(f'<li><a href="#prywatnosc">{priv_h}</a></li></ul>')
    for sec in SECTIONS:
        h.append(f'<h2 id="{sec[0]}">{sec[n]}</h2>')
        for s in sec[3]:
            title, what, how, perm, lim = s[lang]
            h.append(f'<h3 id="{s["id"]}">{title}</h3><p>{what}</p><p><strong>{t["how"]}:</strong> {how}</p>')
            meta = "<br>".join(f"<strong>{k}:</strong> {v}" for k, v in ((t["perm"], perm), (t["lim"], lim)) if v)
            if meta:
                h.append(f'<p class="ix-meta">{meta}</p>')
            shots = "".join(img[x] for x in s["shots"])
            h.append(f'<div class="ix-pair">{shots}</div>' if len(s["shots"]) > 1 else shots)
    note = ("Wtyczka nie ma serwera ani konta. Profile, wyniki, HAR-y i suite’y zostają w Twojej przeglądarce. Podczas testu Chrome pokazuje informację o debugowaniu karty — to normalne."
            if lang == "pl" else
            "The extension has no server and no account. Profiles, results, HAR files and suites stay in your browser. During a test Chrome shows a tab-debugging notice — this is expected.")
    head = ("Uprawnienie", "Do czego służy") if lang == "pl" else ("Permission", "What it is for")
    rows = "".join(f"<tr><td><code>{p[0]}</code></td><td>{p[n]}</td></tr>" for p in PERMS)
    h.append(f'<h2 id="prywatnosc">{priv_h}</h2><p class="ix-note">{note}</p><div class="ix-table"><table><thead><tr><th>{head[0]}</th><th>{head[1]}</th></tr></thead><tbody>{rows}</tbody></table></div>')
    h.append(f'<p><a href="https://github.com/nocnystroz/deploy-quality-lab/blob/main/PRIVACY.md">{t["privacy"]}</a> · <a href="https://github.com/nocnystroz/deploy-quality-lab/issues">GitHub Issues</a></p></div>')
    return "\n".join(h)


for lang in ("pl", "en"):
    t, body = L[lang], content(lang)
    (OUT / f"{lang}-wp.html").write_text(body + "\n", encoding="utf-8")
    other = "en" if lang == "pl" else "pl"
    (OUT / f"{lang}.html").write_text(f"""<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{t['title']}</title><meta name="description" content="{t['lead']}">
<style>{PAGE_CSS}</style></head><body>
<header class="bar"><a href="https://ion301.com"><img src="../../assets/ion301-logo-dark-bg.svg" alt="ion301"></a></header>
<section class="hero"><p class="label">{t['label']}</p><h1>{t['h1']}</h1><p class="lead">{t['lead']}</p></section>
<main><div class="offer-content">
{body}
</div></main>
<footer><a href="{other}.html">{other.upper()}</a> · <a href="https://ion301.com">ion301.com</a></footer>
</body></html>
""", encoding="utf-8")
    ids = set(re.findall(r'id="([^"]+)"', body))
    assert set(re.findall(r'href="#([^"]+)"', body)) <= ids, "martwa kotwica"
    print(lang, len(body), "ok")
