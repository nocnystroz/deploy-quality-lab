"""Film promocyjny EN 1920x1080/30 fps: scena HTML+CSS 3D sterowana czasem, klatki z Playwright -> ffmpeg.

uv run --with playwright python marketing/src/video.py <katalog-zrzutow> [--stills DIR t1 t2 ...]
--stills zapisuje tylko wybrane klatki (podgląd) zamiast renderować film. Bez dźwięku.
"""
import json, subprocess, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CAP = Path(sys.argv[1]).resolve() / "en-3x"
OUT = ROOT / "marketing" / "video" / "promo-en.mp4"
FPS, DURATION = 30, 40.0
K = 2.5 / 3  # px płaszczyzny na piksel zrzutu (DPR 3)


def png_width(path):
    return int.from_bytes(path.read_bytes()[16:20], "big")


def card(name, x, y, z=0, pop=None, scale=1.0, dark=False):
    path = CAP / f"{name}.png"
    w = png_width(path) * K * scale
    pop_attr = f' data-pop="{pop}"' if pop is not None else ""
    return (f'<div class="card{" dark" if dark else ""}" data-z="{z}"{pop_attr} style="left:{x}px;top:{y}px">'
            f'<img src="{path.as_uri()}" style="width:{w}px"></div>')


# Kadr: [ułamek sceny, fx, fy, skala, rotX, rotY, rotZ]; (fx, fy) = punkt płaszczyzny na środku kadru.
SCENES = [
    dict(t=(3.5, 9.5), title="Measure before you deploy", sub="Pick URLs, runs, throttling and thresholds",
         cards=card("panel-profile", 0, 0) + card("runbox", 1360, 520, z=60),
         cam=[[0, 700, 560, .56, 10, -24, 2], [.4, 600, 620, .86, 3, -10, 0], [.55, 620, 640, .9, 2, -8, 0], [.86, 1930, 925, .96, 3, 11, 0], [1, 1930, 925, 1.01, 2, 8, 0]]),
    dict(t=(9.5, 16.3), title="Deploy. Measure again. Get a verdict.", sub="Before and after, judged against noise and your limits",
         cards=card("verdict", 0, 0, z=50) + card("table", 0, 580),
         cam=[[0, 537, 420, .66, 12, 26, -2], [.3, 537, 260, 1.2, 2, 6, 0], [.52, 500, 250, 1.3, 1, 2, 0], [.8, 537, 990, .92, 7, -11, 0], [1, 560, 1020, .97, 5, -8, 0]]),
    dict(t=(16.3, 21.7), title="Core Web Vitals, side by side", sub="LCP, CLS, INP and more, with the exact difference",
         cards=card("table", 0, 0) + card("row-lcp", 600, 300, z=150, pop=.18, scale=1.15) + card("row-cls", 650, 440, z=190, pop=.3, scale=1.15) + card("row-inp", 700, 580, z=230, pop=.42, scale=1.15),
         cam=[[0, 700, 440, .74, 8, 24, 0], [.45, 940, 470, .82, 5, -12, 0], [1, 980, 480, .85, 2, -6, 0]]),
    dict(t=(21.7, 28.2), title="Catch a stray noindex", sub="Smoke tests with HTTP, content, error and SEO checks",
         cards=card("smoke-result", 0, 0, z=40) + card("seo", 1260, -200),
         cam=[[0, 650, 420, .7, 9, -23, 1], [.3, 540, 330, 1.2, 2, -6, 0], [.55, 540, 345, 1.25, 1, -3, 0], [.84, 1830, 1100, .84, 4, 15, 0], [1, 1830, 1150, .88, 3, 11, 0]]),
    dict(t=(28.2, 33.3), title="See the trend. Export the proof.", sub="History, filters, CSV, XLSX, HTML and PDF",
         cards=card("trend-lcp", 0, 0, z=30) + card("export", 0, 690),
         cam=[[0, 570, 420, .75, 14, 20, -2], [.38, 500, 330, 1.22, 3, 6, 0], [.52, 510, 340, 1.25, 2, 4, 0], [.82, 570, 1070, 1.0, 6, -12, 0], [1, 570, 1090, 1.03, 4, -9, 0]]),
    dict(t=(33.3, 37.3), title="Runs locally. Even on a schedule.", sub="Scheduled checks run while Chrome is open · data stays in your browser",
         cards=card("panel-results-dark", 0, 0, dark=True) + card("schedule-dark", 1330, 430, z=80, dark=True),
         cam=[[0, 700, 520, .6, 8, 26, 0], [.35, 900, 540, .68, 4, 8, 0], [.8, 1900, 590, .98, 3, -12, 0], [1, 1900, 590, 1.02, 2, -9, 0]]),
]


# Napisy: te same czasy i hasła co w scenie; angielskie teksty scen pochodzą z SCENES.
INTRO = ((0.2, 3.4), {"en": "Deploy Quality Lab\nKnow what your release changed", "pl": "Deploy Quality Lab\nSprawdź, co zmieniło Twoje wdrożenie"})
OUTRO = ((37.5, DURATION), {"en": "Before → deploy → after\nA browser extension that runs locally · demo data shown",
                            "pl": "Przed → wdrożenie → po\nRozszerzenie działające lokalnie · dane demonstracyjne"})
PL = [
    "Zmierz przed wdrożeniem\nWybierz adresy, runy, ograniczenia i progi",
    "Wdróż. Zmierz ponownie. Odczytaj werdykt.\nPrzed i po, z uwzględnieniem szumu i Twoich progów",
    "Core Web Vitals obok siebie\nLCP, CLS, INP i inne, z dokładną różnicą",
    "Wyłap przypadkowy noindex\nSmoke testy: HTTP, treść, błędy i kontrole SEO",
    "Zobacz trend. Wyeksportuj dowody.\nHistoria, filtry, CSV, XLSX, HTML i PDF",
    "Działa lokalnie. Także z harmonogramu.\nHarmonogram działa przy otwartym Chrome · dane zostają w przeglądarce",
]


def captions():
    def stamp(t):
        ms = round(t * 1000)
        return f"00:{ms // 60000:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"

    for lang in ("en", "pl"):
        texts = PL if lang == "pl" else [f'{s["title"]}\n{s["sub"]}' for s in SCENES]
        cues = [(INTRO[0], INTRO[1][lang])]
        cues += [((s["t"][0] + .25, s["t"][1] - .1), text) for s, text in zip(SCENES, texts, strict=True)]
        cues += [(OUTRO[0], OUTRO[1][lang])]
        body = "\n".join(f"{n}\n{stamp(a)} --> {stamp(b)}\n{text}\n" for n, ((a, b), text) in enumerate(cues, 1))
        (OUT.parent / f"captions-{lang}.srt").write_text(body, encoding="utf-8")


def page():
    logo = (ROOT / "assets" / "ion301-logo-dark-bg.svg").as_uri()
    icon = (ROOT / "assets" / "icon-128.png").as_uri()
    scenes = "".join(
        f'<section class="scene"><div class="world"><div class="plane">{s["cards"]}</div></div>'
        f'<div class="scrim"></div><div class="cap"><h2>{s["title"]}</h2><p>{s["sub"]}</p></div></section>' for s in SCENES)
    meta = json.dumps([{"t": s["t"], "cam": s["cam"]} for s in SCENES])
    return f"""<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0;padding:0}}body{{width:1920px;height:1080px;overflow:hidden;background:#062923;color:#fff;font-family:'Noto Sans',sans-serif}}
.bg,.scene,.end,.scrim{{position:absolute;inset:0}}
.bg{{background:radial-gradient(1400px 1000px at 75% 35%,#14846e 0,transparent 70%),linear-gradient(135deg,#0c5747,#062923 75%)}}
.grid{{position:absolute;inset:-100px;background-image:linear-gradient(#ffffff0c 1px,transparent 1px),linear-gradient(90deg,#ffffff0c 1px,transparent 1px);background-size:60px 60px}}
.world{{position:absolute;left:960px;top:655px;perspective:2400px}}.plane{{position:absolute;left:0;top:0;transform-origin:0 0;transform-style:preserve-3d}}
.card{{position:absolute;padding:22px;background:#fff;border-radius:22px;box-shadow:0 50px 110px #000a,0 8px 24px #0006}}.card.dark{{background:#17211f}}.card img{{display:block}}
.card[data-pop]{{outline:6px solid #3CB538}}
.scrim{{background:linear-gradient(#062923 0,#062923f2 190px,#06292300 310px)}}
.cap{{position:absolute;left:0;right:0;top:54px;text-align:center}}
h2{{font-size:68px;letter-spacing:-1.5px;line-height:1.2}}.cap p{{font-size:31px;color:#9be3d0;margin-top:8px}}
.end{{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}}
.end .icon{{width:184px;height:184px;padding:28px;background:#fff;border-radius:42px;box-shadow:0 30px 70px #0007;margin-bottom:34px}}.end h1{{font-size:104px;letter-spacing:-3px;line-height:1.15}}
.end p{{font-size:40px;color:#9be3d0;margin-top:18px}}.end .logo{{height:60px;margin-top:64px}}.end small{{font-size:26px;color:#9fc4ba;margin-top:28px}}
</style><body><div class="bg"></div><div class="grid"></div>{scenes}
<div class="end" id="intro"><img class="icon" src="{icon}"><h1>Deploy Quality Lab</h1><p>Know what your release changed</p><img class="logo" src="{logo}"></div>
<div class="end" id="outro"><img class="icon" src="{icon}"><h1>Deploy Quality Lab</h1><p>Before → deploy → after</p><img class="logo" src="{logo}"><small>A browser extension that runs locally · demo data shown</small></div>
<script>
const S={meta}, D={DURATION};
const clamp=x=>Math.max(0,Math.min(1,x)), ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2, out=x=>1-Math.pow(1-x,3);
const scenes=[...document.querySelectorAll('.scene')];
function camera(k,p){{let i=0;while(i<k.length-2&&p>k[i+1][0])i++;const a=k[i],b=k[i+1],u=ease(clamp((p-a[0])/(b[0]-a[0])));return a.map((v,j)=>v+(b[j]-v)*u)}}
function end(el,t,from,to,fadeIn,fadeOut){{const o=Math.min(fadeIn?clamp((t-from)/fadeIn):1,fadeOut?clamp((to-t)/fadeOut):1);
  el.style.opacity=o;el.style.visibility=o>0?'visible':'hidden';
  [...el.children].forEach((c,i)=>{{const u=out(clamp((t-from-.15-i*.18)/.9));c.style.opacity=u;c.style.transform=`perspective(1200px) translateY(${{(1-u)*60}}px) rotateX(${{(1-u)*35}}deg) scale(${{1+(t-from)*.006}})`}})}}
window.render=t=>{{
  document.querySelector('.grid').style.transform=`translate(${{-(t*9)%60}}px,${{-(t*6)%60}}px)`;
  S.forEach((s,n)=>{{const el=scenes[n],[from,to]=s.t,o=Math.min(clamp((t-from)/.3),clamp((to-t)/.25));
    el.style.opacity=o;el.style.visibility=o>0?'visible':'hidden';if(!o)return;
    const p=clamp((t-from)/(to-from)),[,fx,fy,sc,rx,ry,rz]=camera(s.cam,p);
    const push=1-.12*(1-out(clamp((t-from)/.8)));
    el.querySelector('.plane').style.transform=`rotateX(${{rx}}deg) rotateY(${{ry}}deg) rotateZ(${{rz}}deg) scale(${{sc*push}}) translate(${{-fx}}px,${{-fy}}px)`;
    el.querySelectorAll('.card').forEach(c=>{{let z=+c.dataset.z,a=1;if(c.dataset.pop){{a=out(clamp((p-c.dataset.pop)/.14));z*=a}}c.style.opacity=a;c.style.transform=`translateZ(${{z}}px)`}});
    const c=out(clamp((t-from-.25)/.6)),cap=el.querySelector('.cap');cap.style.opacity=c;cap.style.transform=`translateY(${{(1-c)*28}}px)`;
  }});
  end(document.getElementById('intro'),t,0,3.5,0,.35);
  end(document.getElementById('outro'),t,37.3,D+1,.35,0);
}};
</script></body>"""


with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    html = Path(tmp) / "video.html"
    html.write_text(page(), encoding="utf-8")
    browser = p.chromium.launch(channel="chromium")
    pg = browser.new_page(viewport={"width": 1920, "height": 1080})
    pg.goto(html.as_uri())
    pg.evaluate("Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())])")

    def frame(t):
        pg.evaluate("t => new Promise(r => { render(t); requestAnimationFrame(() => r()) })", t)
        return pg.screenshot(type="jpeg", quality=95)

    if "--stills" in sys.argv:
        rest = sys.argv[sys.argv.index("--stills") + 1:]
        for t in rest[1:]:
            (Path(rest[0]) / f"t{float(t):05.1f}.jpg").write_bytes(frame(float(t)))
    else:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        captions()
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                               "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
                               "-movflags", "+faststart", str(OUT)], stdin=subprocess.PIPE)
        for n in range(int(DURATION * FPS)):
            ff.stdin.write(frame(n / FPS))
        ff.stdin.close()
        assert ff.wait() == 0
        print(OUT)
    browser.close()
