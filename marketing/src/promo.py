"""Miniatura filmu (EN, 1280x720), kafle sklepu PL/EN (440x280, 1400x560) i ikona sklepu.

uv run --with playwright --with pillow python marketing/src/promo.py <katalog-zrzutow>
"""
import sys, tempfile
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CAP = Path(sys.argv[1]).resolve()
MARKETING = ROOT / "marketing"
ICON = ROOT / "assets" / "icon-128.png"

TEXT = {
    "pl": dict(small="Testy przed i po wdrożeniu", head="Sprawdź stronę przed i po wdrożeniu", sub="Szybkość, Core Web Vitals, smoke testy i SEO. Lokalnie w przeglądarce.", demo="Dane demonstracyjne"),
    "en": dict(small="Test before and after deploy", head="Check your site before and after a deploy", sub="Speed, Core Web Vitals, smoke and SEO tests. Local, in your browser.", demo="Demo data"),
}


def document(width, height, css, body):
    return f"""<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}body{{width:{width}px;height:{height}px;overflow:hidden;position:relative;color:#fff;font-family:'Noto Sans',sans-serif;
background:radial-gradient(70% 110% at 85% 20%,#14846e 0,transparent 70%),linear-gradient(135deg,#0c5747,#062923 75%)}}
.icon{{display:block;background:#fff;border-radius:22%;padding:8px}}h1{{line-height:1.12;letter-spacing:-.5px;text-wrap:balance}}p{{color:#cfe5df;line-height:1.4;text-wrap:balance}}
.card{{position:absolute;background:#fff;border-radius:16px;padding:10px;box-shadow:0 24px 60px #0009}}.card img{{display:block;width:100%}}
{css}</style><body>{body}</body>"""


def card(cap, name, left, top, width):
    return f'<div class="card" style="left:{left}px;top:{top}px;width:{width}px"><img src="{(cap / f"{name}.png").as_uri()}"></div>'


def small(lang):
    return document(440, 280, "body{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.icon{width:88px;height:88px}h1{font-size:36px;margin:20px 0 10px}p{font-size:21px}",
                    f'<img class="icon" src="{ICON.as_uri()}"><h1>Deploy Quality Lab</h1><p>{TEXT[lang]["small"]}</p>')


def marquee(lang):
    t = TEXT[lang]
    cap = CAP / f"{lang}-3x"
    css = (".copy{position:absolute;left:64px;top:0;bottom:0;width:600px;display:flex;flex-direction:column;justify-content:center}"
           ".brand{display:flex;align-items:center;gap:14px;font-size:24px;font-weight:700}.icon{width:64px;height:64px;padding:6px}"
           "h1{font-size:50px;margin:30px 0 18px}p{font-size:22px}small{position:absolute;left:64px;bottom:20px;font-size:13px;color:#9fc4ba}")
    body = (f'<div class="copy"><div class="brand"><img class="icon" src="{ICON.as_uri()}">Deploy Quality Lab</div><h1>{t["head"]}</h1><p>{t["sub"]}</p></div>'
            f'<small>{t["demo"]}</small>{card(cap, "verdict", 720, 44, 620)}{card(cap, "row-lcp", 752, 400, 556)}{card(cap, "row-inp", 784, 470, 556)}')
    return document(1400, 560, css, body)


def thumbnail():
    cap = CAP / "en-3x"
    css = (".brand{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:18px;font-size:34px;font-weight:700}.icon{width:84px;height:84px}"
           "h1{position:absolute;left:64px;top:194px;width:560px;font-size:76px}p{position:absolute;left:64px;top:588px;font-size:30px;color:#9be3d0}"
           "small{position:absolute;right:40px;bottom:22px;font-size:17px;color:#9fc4ba}")
    body = (f'<div class="brand"><img class="icon" src="{ICON.as_uri()}">Deploy Quality Lab</div><h1>Did your release slow the page?</h1><p>Before → deploy → after</p>'
            f'{card(cap, "verdict", 660, 200, 580)}<small>Demo data</small>')
    return document(1280, 720, css, body)


def store_icon():
    """Znak na białym polu 96x96 z przezroczystym marginesem 16 px (wytyczne ikon sklepu); czytelny też na ciemnym tle."""
    art = Image.open(ICON).convert("RGBA")
    art = art.crop(art.getbbox())
    art.thumbnail((80, 80), Image.LANCZOS)
    disc = Image.new("L", (512, 512))
    ImageDraw.Draw(disc).rounded_rectangle((64, 64, 447, 447), radius=88, fill=255)
    tile = Image.new("RGBA", (128, 128))
    tile.paste((255, 255, 255, 255), (0, 0), disc.resize((128, 128), Image.LANCZOS))
    tile.alpha_composite(art, ((128 - art.width) // 2, (128 - art.height) // 2))
    tile.save(MARKETING / "promo" / "icon-128.png", optimize=True)


with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser = p.chromium.launch(channel="chromium")
    pg = browser.new_page()

    def render(source, width, height, target):
        target.parent.mkdir(parents=True, exist_ok=True)
        html = Path(tmp) / "p.html"
        html.write_text(source, encoding="utf-8")
        pg.set_viewport_size({"width": width, "height": height})
        pg.goto(html.as_uri())
        pg.evaluate("Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())])")
        pg.screenshot(path=str(target))
        Image.open(target).convert("RGB").save(target, optimize=True)
        print(target)

    for lang in TEXT:
        render(small(lang), 440, 280, MARKETING / "promo" / lang / "small-440x280.png")
        render(marquee(lang), 1400, 560, MARKETING / "promo" / lang / "marquee-1400x560.png")
    render(thumbnail(), 1280, 720, MARKETING / "video" / "thumbnail.png")
    store_icon()
    browser.close()
