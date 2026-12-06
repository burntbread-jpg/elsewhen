import sys, asyncio, base64, time
sys.stdout.reconfigure(encoding="utf-8")
from playwright.async_api import async_playwright
OUT = sys.argv[1]; W = int(sys.argv[2]); H = int(sys.argv[3]); TS = [float(x) for x in sys.argv[4].split(",")]
ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await b.new_page(viewport={"width": W, "height": H})
        pg.on("console", lambda m: m.type in ("error", "warning") and print("console", m.text[:400]))
        pg.on("pageerror", lambda e: print("pageerror", e))
        await pg.goto(f"http://127.0.0.1:5173/film/?w={W}&h={H}")
        await pg.wait_for_function("window.FILM_READY === true", timeout=60000)
        print(await pg.evaluate("(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()"))
        for t in TS:
            s = time.time()
            data = await pg.evaluate("(t) => { window.FILM.renderAt(t); return document.getElementById('c').toDataURL('image/jpeg', 0.92); }", t)
            open(f"{OUT}/s_{t:05.1f}.jpg", "wb").write(base64.b64decode(data.split(",")[1]))
            print("t", t, "%.2fs" % (time.time() - s))
        await b.close()
asyncio.run(main())
