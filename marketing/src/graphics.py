"""Grafiki Chrome Web Store 1280x800 (PNG RGB) ze zrzutów z capture.py.

uv run --with playwright --with pillow python marketing/src/graphics.py <katalog-zrzutow>
"""
import sys, tempfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CAP = Path(sys.argv[1]).resolve()
OUT = ROOT / "marketing" / "screenshots"
DPR = 3  # DPR zrzutów: rozmiar CSS = piksele / DPR

TEXT = {
    "pl": [
        ("Werdykt przed / po", "Czy wdrożenie spowolniło stronę?", "Zmierz przed i po. Wynik uwzględnia Twoje progi, szum pomiaru i smoke testy."),
        ("Metryki i Core Web Vitals", "Widzisz, co dokładnie się pogorszyło", "TTFB, FCP, LCP, CLS, INP i czas ładowania obok siebie, z różnicą w ms i procentach."),
        ("Smoke testy i SEO", "Noindex po wdrożeniu? Wyłap go od razu", "Status HTTP, treść, selektory, błędy JavaScript i 15 kontroli SEO w zapisanych scenariuszach."),
        ("Historia i eksport", "Każde wdrożenie zostawia ślad", "Trend kolejnych serii, filtry historii i eksport do CSV, XLSX, HTML oraz PDF."),
        ("Lokalnie w przeglądarce", "Twoje pomiary zostają u Ciebie", "Bez serwera i dodatkowych aplikacji. Harmonogram smoke testów (przy uruchomionym Chrome) i tryb ciemny."),
    ],
    "en": [
        ("Before / after verdict", "Did your release slow the page down?", "Measure before and after. The verdict weighs your limits, run-to-run noise and smoke tests."),
        ("Metrics and Core Web Vitals", "See exactly what got worse", "TTFB, FCP, LCP, CLS, INP and load time side by side, with the difference in ms and percent."),
        ("Smoke tests and SEO", "Shipped a noindex? Catch it right away", "HTTP status, content, selectors, JavaScript errors and 15 SEO checks in saved scenarios."),
        ("History and export", "Every release leaves a trace", "Trend across series, history filters and export to CSV, XLSX, HTML and PDF."),
        ("Local, in your browser", "Your measurements stay with you", "No server, no extra apps. Scheduled smoke tests (while Chrome is running) and dark mode."),
    ],
}
FILES = ["1-verdict", "2-metrics", "3-smoke-seo", "4-history-export", "5-local"]


def size(path):
    w, h = Image.open(path).size
    return w / DPR, h / DPR


def card(d, name, x, y, width, crop=None, pad=10, dark=False, tilt=0, z=1, ring=False, top=0):
    """Karta ze zrzutem; crop = wysokość widocznej części w px CSS zrzutu."""
    path = d / f"{name}.png"
    w, h = size(path)
    k = (width - 2 * pad) / w
    vh = (crop or h) * k
    bg = "#17211f" if dark else "#fff"
    extra = "outline:4px solid #3CB538;" if ring else ""
    t = f"transform:perspective(2400px) rotateY({tilt}deg);" if tilt else ""
    return (f'<div class="card" style="left:{x}px;top:{y}px;width:{width}px;padding:{pad}px;background:{bg};z-index:{z};{t}{extra}">'
            f'<div style="height:{vh}px;overflow:hidden"><img src="{path.as_uri()}" style="width:{width - 2 * pad}px;margin-top:{-top * k}px"></div></div>')


def scene(d, i):
    if i == 0:
        return card(d, "verdict", 556, 46, 672) + card(d, "table", 600, 378, 584, crop=290, z=2)
    if i == 1:
        return (card(d, "table", 650, 40, 560, crop=356, tilt=-4)
                + card(d, "row-lcp", 530, 540, 640, z=3, ring=True)
                + card(d, "row-cls", 560, 616, 640, z=4, ring=True)
                + card(d, "row-inp", 590, 692, 640, z=5, ring=True))
    if i == 2:
        return (card(d, "seo", 640, 32, 560, top=423, crop=298, pad=14, tilt=-4)
                + card(d, "smoke-result", 540, 420, 660, crop=206, z=3, pad=18, ring=True))
    if i == 3:
        return card(d, "trend-lcp", 570, 46, 650) + card(d, "export", 646, 422, 500, z=3, crop=322)
    return (card(d, "panel-results-dark", 556, 44, 430, crop=800, dark=True, pad=6, tilt=4)
            + card(d, "trend-dark", 900, 90, 340, dark=True, pad=8, z=2)
            + card(d, "schedule-dark", 770, 500, 476, dark=True, z=3, ring=True))


def page(lang, i, d):
    tag, head, sub = TEXT[lang][i]
    logo = (ROOT / "assets" / "ion301-logo-dark-bg.svg").as_uri()
    icon = (ROOT / "assets" / "icon-128.png").as_uri()
    note = "Dane demonstracyjne" if lang == "pl" else "Demo data"
    return f"""<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}body{{width:1280px;height:800px;overflow:hidden;position:relative;color:#fff;
font-family:'Noto Sans',sans-serif;background:radial-gradient(900px 700px at 85% 20%,#14846e 0,transparent 70%),linear-gradient(135deg,#0c5747,#062923 75%)}}
body::before{{content:'';position:absolute;inset:0;background-image:linear-gradient(#ffffff0a 1px,transparent 1px),linear-gradient(90deg,#ffffff0a 1px,transparent 1px);background-size:40px 40px}}
.copy{{position:absolute;left:56px;top:56px;width:440px;height:688px;display:flex;flex-direction:column;z-index:9}}
.brand{{display:flex;align-items:center;gap:14px;font-size:19px;font-weight:700}}.brand img{{height:26px}}.brand .app{{height:44px;width:44px;padding:4px;background:#fff;border-radius:11px}}.brand i{{width:1px;height:24px;background:#ffffff55}}
.mid{{margin:auto 0}}.tag{{display:inline-block;padding:6px 14px;border-radius:99px;background:#4cc3a526;color:#7dd9c1;font-size:16px;font-weight:700}}
h1{{font-size:50px;line-height:1.12;letter-spacing:-1px;margin:22px 0;text-wrap:balance}}p{{font-size:21px;line-height:1.5;color:#cfe5df}}
small{{font-size:13px;color:#9fc4ba}}
.card{{position:absolute;border-radius:14px;box-shadow:0 30px 70px #0009,0 4px 14px #0006}}.card img{{display:block}}
</style><body><div class="copy"><div class="brand"><img class="app" src="{icon}">Deploy Quality Lab<i></i><img src="{logo}"></div>
<div class="mid"><span class="tag">{tag}</span><h1>{head}</h1><p>{sub}</p></div><small>{note}</small></div>{scene(d, i)}</body>"""


with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser = p.chromium.launch(channel="chromium")
    pg = browser.new_page(viewport={"width": 1280, "height": 800})
    for lang in TEXT:
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        for i, name in enumerate(FILES):
            html = Path(tmp) / "g.html"
            html.write_text(page(lang, i, CAP / f"{lang}-{DPR}x"), encoding="utf-8")
            pg.goto(html.as_uri())
            pg.evaluate("Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())])")
            target = OUT / lang / f"{name}.png"
            pg.screenshot(path=str(target))
            Image.open(target).convert("RGB").save(target, optimize=True)
            print(target)
    browser.close()
