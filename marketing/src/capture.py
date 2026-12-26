"""Zrzuty prawdziwego UI wtyczki z dist/ na lokalnej stronie demo (http://shop.example -> 127.0.0.1).

uv run --with playwright python marketing/src/capture.py <katalog-wyjsciowy> [dpr=3]
Wymaga wcześniejszego `npm run build` (ładuje dist/).
Pomiary są prawdziwe (silnik wtyczki), opóźnienia strony demo sztuczne. Daty serii są
po pomiarach rozkładane na ostatnie dwa tygodnie, żeby historia i trend były czytelne.
"""
import asyncio, datetime as dt, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = str(ROOT / "dist")
OUT = Path(sys.argv[1])
PORT = 8791
BASE = "http://shop.example"

# ttfb, css, js, hero (s), baner przesuwający układ, czas obsługi kliknięcia (ms), noindex na produkcie
REL = dict(ttfb=.11, css=.05, js=.08, hero=.55, banner=False, click=24, noindex=False)


def release(**kw):
    REL.update(dict(ttfb=.11, css=.05, js=.08, hero=.55, banner=False, click=24, noindex=False) | kw)


PAGES = {
    "/": ("Demo Shop — trail running gear", "Lightweight trail running shoes and apparel. Free returns for 30 days on every order placed in our demo shop.", "Run further on any trail"),
    "/product": ("Trail Runner 2 shoes — Demo Shop", "Trail Runner 2: grippy outsole, breathable upper and a cushioned midsole for long days outside in any weather.", "Trail Runner 2"),
    "/cart": ("Your cart — Demo Shop checkout", "Review the items in your cart, choose a delivery method and finish your order in the Demo Shop checkout.", "Your cart"),
}


class Shop(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, body, kind="text/html; charset=utf-8", code=200):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/style.css":
            time.sleep(REL["css"])
            return self.reply("body{margin:0;font:18px sans-serif;color:#222}header,main{padding:24px 48px}img{display:block;width:900px;height:420px}button{font-size:18px;padding:12px 28px}", "text/css")
        if path == "/app.js":
            time.sleep(REL["js"])
            banner = "setTimeout(()=>{const b=document.createElement('div');b.textContent='Autumn sale';b.style.cssText='height:96px;background:#fc3';document.body.prepend(b)},900);" if REL["banner"] else ""
            return self.reply(banner + "document.addEventListener('click',e=>{if(e.target.id!=='add')return;const t=performance.now();while(performance.now()-t<%d);e.target.textContent='Added'})" % REL["click"], "text/javascript")
        if path == "/hero.svg":
            time.sleep(REL["hero"])
            return self.reply("<svg xmlns='http://www.w3.org/2000/svg' width='900' height='420'><rect width='900' height='420' fill='#dbe9e4'/><path d='M0 420L260 150l150 160 140-200 350 310z' fill='#2f7d68'/><circle cx='760' cy='90' r='46' fill='#f4b740'/></svg>", "image/svg+xml")
        if path == "/robots.txt":
            return self.reply(f"User-agent: *\nAllow: /\nSitemap: {BASE}/sitemap.xml\n", "text/plain")
        if path == "/sitemap.xml":
            return self.reply("<?xml version='1.0' encoding='UTF-8'?><urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'>" + "".join(f"<url><loc>{BASE}{p}</loc></url>" for p in PAGES) + "</urlset>", "application/xml")
        if path not in PAGES:
            return self.reply("Not found", code=404)
        title, desc, h1 = PAGES[path]
        time.sleep(REL["ttfb"])
        robots = "noindex, follow" if REL["noindex"] and path == "/product" else "index, follow"
        url = BASE + path
        self.reply(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>
<meta name="description" content="{desc}"><meta name="robots" content="{robots}">
<link rel="canonical" href="{url}"><link rel="alternate" hreflang="en" href="{url}"><link rel="alternate" hreflang="x-default" href="{url}">
<meta name="viewport" content="width=device-width"><link rel="icon" href="data:,"><link rel="stylesheet" href="/style.css"><script src="/app.js"></script></head>
<body><header><b>Demo Shop</b></header><main id="content"><h1>{h1}</h1><img src="/hero.svg" alt=""><p><button id="add">Add to cart</button></p></main></body></html>""")


T = {
    "pl": dict(profile="Sklep demo — strona główna", suite="Sklep demo — krytyczne ścieżki", weekly="Kontrola tygodniowa", before="Przed wdrożeniem 2.4", after="Po wdrożeniu 2.4", fix="Po poprawce 2.4.1", cases=["Strona główna", "Strona produktu", "Koszyk"], compare="Porównaj", results="Wyniki"),
    "en": dict(profile="Demo shop — home page", suite="Demo shop — critical paths", weekly="Weekly check", before="Before release 2.4", after="After release 2.4", fix="After hotfix 2.4.1", cases=["Home page", "Product page", "Cart"], compare="Compare", results="Results"),
}

PUT = """async ([store, rows]) => { const d = await new Promise(r=>{const q=indexedDB.open('deploy-speed-tester');q.onsuccess=()=>r(q.result)});
  await new Promise(r=>{const t=d.transaction(store,'readwrite');rows.forEach(x=>t.objectStore(store).put(x));t.oncomplete=r}); d.close() }"""
ALL = """async store => { const d = await new Promise(r=>{const q=indexedDB.open('deploy-speed-tester');q.onsuccess=()=>r(q.result)});
  const rows = await new Promise(r=>{const q=d.transaction(store).objectStore(store).getAll();q.onsuccess=()=>r(q.result)}); d.close(); return rows }"""


async def run(p, lang, dpr):
    t = T[lang]
    out = OUT / f"{lang}-{dpr}x"
    out.mkdir(parents=True, exist_ok=True)
    ctx = await p.chromium.launch_persistent_context(
        tempfile.mkdtemp(), channel="chromium", headless=True, device_scale_factor=dpr,
        viewport={"width": 480, "height": 900}, locale={"pl": "pl-PL", "en": "en-GB"}[lang], timezone_id="Europe/Warsaw",
        args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", f"--host-resolver-rules=MAP shop.example:80 127.0.0.1:{PORT}"])
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(f"chrome-extension://{sw.url.split('/')[2]}/src/sidepanel/index.html")
    await pg.evaluate("l => chrome.storage.local.set({deployQualityDisclaimerAccepted:true,language:l})", lang)
    now = "2026-12-26T10:00:00.000Z"
    profile = {"id": "demo", "name": t["profile"], "urls": [BASE + "/"], "engine": "browser", "runs": 5, "aggregate": "p50", "disableCache": True,
               "blockedPatterns": [], "actions": [{"type": "click", "selector": "#add", "timeoutMs": 1500}], "warmupRuns": 0, "runIntervalMs": 200, "requestTimeoutMs": 15000,
               "thresholds": {"lcpMs": 1500, "regressionPercent": 10}, "cpuSlowdown": 1, "network": {"downloadKbps": 0, "uploadKbps": 0, "latencyMs": 0},
               "viewport": {"width": 1366, "height": 768, "deviceScaleFactor": 1, "mobile": False}, "createdAt": now, "updatedAt": now}
    checks = ["title", "metaDescription", "canonical", "robots", "htmlLang", "h1", "indexable", "canonicalSelf", "hreflangXDefault", "titleLength", "metaDescriptionLength", "robotsTxt", "sitemapXml"]
    cases = [{"id": f"c{i}", "name": n, "path": path, "expectedStatus": 200, "expectedSelector": "#content", "expectedText": PAGES[path][2], "actions": [], "seoChecks": checks}
             for i, (n, path) in enumerate(zip(t["cases"], PAGES))]
    suite = {"id": "suite", "name": t["suite"], "baseUrl": BASE, "blockedPatterns": [], "requestTimeoutMs": 15000, "createdAt": now, "updatedAt": now,
             "seoRules": {"titleMinLength": 10, "titleMaxLength": 60, "descriptionMinLength": 70, "descriptionMaxLength": 160}, "cases": cases}
    await pg.evaluate(PUT, ["profiles", [profile]])
    await pg.evaluate(PUT, ["smokeSuites", [suite]])
    send = lambda m: pg.evaluate("m => chrome.runtime.sendMessage(m)", m)

    async def job(req):
        r = await send({"type": "job-start", "request": req | {"lang": lang}})
        assert r["ok"], r
        for _ in range(1200):
            if await send({"type": "job-status"}) is None:
                return
            await asyncio.sleep(.25)
        raise RuntimeError("job stuck")

    async def series(kind, label, smoke=False):
        req = {"type": "series", "profile": profile, "kind": kind, "label": label}
        if smoke:
            req["suite"] = suite
        await job(req)

    for i, hero in enumerate([.82, .74, .9, .66, .7], 1):
        release(hero=hero, ttfb=.09 + hero / 20)
        await series("custom", f"{t['weekly']} {i}")
    release()
    await series("before", t["before"], smoke=True)
    release(ttfb=.29, js=.42, hero=1.45, banner=True, click=190, noindex=True)
    await series("after", t["after"], smoke=True)
    release(hero=.5, ttfb=.1)
    await series("custom", t["fix"])

    # rozłożenie dat serii demo; same pomiary bez zmian
    rows = sorted(await pg.evaluate(ALL, "series"), key=lambda r: r["createdAt"])
    when = ["12-01T09:10", "12-07T09:05", "12-11T09:12", "12-15T09:02", "12-18T09:08", "12-22T08:41", "12-22T11:17", "12-23T10:03"]
    smoke = {r["id"]: r for r in await pg.evaluate(ALL, "smokeRuns")}
    for row, w in zip(rows, when):
        row["createdAt"] = f"2026-{w}:00.000Z"
        if row.get("smokeRunId") in smoke:
            smoke[row["smokeRunId"]]["createdAt"] = row["createdAt"]
    await pg.evaluate(PUT, ["series", rows])
    await pg.evaluate(PUT, ["smokeRuns", list(smoke.values())])
    for r in rows:
        print(lang, r["label"], {k: round(v, 3) for k, v in r["summary"].items() if k in ("totalMs", "ttfbMs", "lcpMs", "cls", "inpMs")}, [x.get("error") for x in r["runs"] if x.get("error")])

    static = ".workspace nav{position:static!important} .toasts{display:none!important} .field-help::after{display:none!important} *{scrollbar-width:none}"

    async def fresh(scheme="light", tab=0):
        await pg.emulate_media(color_scheme=scheme)
        await pg.reload()
        await pg.wait_for_selector(".workspace nav")
        await pg.add_style_tag(content=static)
        await pg.locator(".workspace nav button").nth(tab).click()
        await asyncio.sleep(.7)

    async def shot(name, loc):
        await loc.screenshot(path=str(out / f"{name}.png"))

    for scheme in ("light", "dark"):
        s = "" if scheme == "light" else "-dark"
        # wyniki
        await fresh(scheme, 1)
        await shot("header" + s, pg.locator(".app-header"))
        after = pg.locator("article.result").filter(has=pg.locator(".result-heading strong", has_text=t["after"]))
        fix = pg.locator("article.result").filter(has=pg.locator(".result-heading strong", has_text=t["fix"]))
        before = pg.locator("article.result").filter(has=pg.locator(".result-heading strong", has_text=t["before"]))
        await shot("head" + s, after.locator(":scope > div").first)
        await shot("verdict" + s, after.locator(".verdict-result"))
        await shot("table" + s, after.locator(".comparison-table"))
        for i, key in ((0, "total"), (6, "lcp"), (7, "cls"), (8, "inp")):
            await shot(f"row-{key}{s}", after.locator(".comparison-table tbody tr").nth(i))
        await shot("spread" + s, after.locator(".run-spread"))
        await shot("actions" + s, after.locator(":scope > .button-row"))
        await shot("trend" + s, pg.locator(".history-trend"))
        await pg.locator(".history-trend select").select_option("lcpMs")
        await shot("trend-lcp" + s, pg.locator(".history-trend"))
        await shot("export" + s, pg.locator(".history-export"))
        await shot("filters" + s, pg.locator(".history-controls"))
        await after.locator("summary", has_text="Waterfall").click()
        await asyncio.sleep(.3)
        await shot("waterfall" + s, after.locator(".waterfall"))
        await before.get_by_role("button", name=t["compare"]).click()
        await after.get_by_role("button", name=t["compare"]).click()
        await shot("compare" + s, pg.locator(".comparison-workbench"))
        await pg.set_viewport_size({"width": 480, "height": 900})
        await after.evaluate("e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 8)")
        await pg.screenshot(path=str(out / f"panel-results{s}.png"))
        # smoke
        await fresh(scheme, 2)
        await pg.locator("details > summary", has_text="(1)").last.click()
        await pg.locator(".saved-suite .profile-link").click()
        await asyncio.sleep(.3)
        await pg.evaluate("scrollTo(0,0)")
        await pg.screenshot(path=str(out / f"panel-smoke{s}.png"))
        await shot("schedule-off" + s, pg.locator(".schedule"))
        card = pg.locator(".content > .smoke-card").nth(1)
        await card.locator("summary", has_text="SEO").click()
        await shot("seo" + s, card)
        newest = pg.locator("article.result").first
        for d in await newest.locator("details > summary").all():
            await d.click()
        await shot("smoke-result" + s, newest)
        await shot("smoke-run" + s, pg.locator(".run-box"))
        # harmonogram włączony tylko na czas zrzutu
        await pg.locator(".schedule select").select_option("60")
        await asyncio.sleep(.6)
        await shot("schedule" + s, pg.locator(".schedule"))
        await pg.locator(".schedule select").select_option("0")
        await asyncio.sleep(.4)
        # profil
        await fresh(scheme, 0)
        await pg.locator("details > summary").last.click()
        await pg.locator(".profile-link", has_text=t["profile"]).click()
        await pg.locator(".run-box select").first.select_option("after")
        await asyncio.sleep(.3)
        await pg.evaluate("scrollTo(0,0)")
        await pg.screenshot(path=str(out / f"panel-profile{s}.png"))
        await shot("runbox" + s, pg.locator(".run-box"))
    print(lang, dpr, "page errors", errors)
    await ctx.close()


async def main():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Shop)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        for lang in ("pl", "en"):
            await run(p, lang, int(sys.argv[2]) if len(sys.argv) > 2 else 3)


asyncio.run(main())
