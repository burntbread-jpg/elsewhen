import sys, asyncio, base64, time, os, json
sys.stdout.reconfigure(encoding="utf-8")
from playwright.async_api import async_playwright
OUT = sys.argv[1]; W = int(sys.argv[2]); H = int(sys.argv[3]); FPS = int(sys.argv[4]); Q = float(sys.argv[5]) if len(sys.argv) > 5 else 0.9
ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]
async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await b.new_page(viewport={"width": min(W, 1920), "height": min(H, 1080)})
        pg.on("pageerror", lambda e: print("pageerror", e))
        pg.on("console", lambda m: m.type == "error" and print("console", m.text[:300]))
        await pg.goto(f"http://127.0.0.1:5173/film/?w={W}&h={H}")
        await pg.wait_for_function("window.FILM_READY === true", timeout=60000)
        dur = await pg.evaluate("window.FILM.DURATION")
        json.dump(await pg.evaluate("window.FILM.events"), open(os.path.join(OUT, "events.json"), "w"))
        n = int(dur * FPS); s = time.time()
        for f in range(n):
            data = await pg.evaluate("([t, q]) => { window.FILM.renderAt(t); return document.getElementById('c').toDataURL('image/jpeg', q); }", [f / FPS, Q])
            open(os.path.join(OUT, "f%05d.jpg" % f), "wb").write(base64.b64decode(data.split(",")[1]))
            if f % 300 == 0: print(f, "/", n, "%.0fs" % (time.time() - s), flush=True)
        await b.close()
asyncio.run(main())
