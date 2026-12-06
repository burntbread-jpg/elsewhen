# ELSEWHEN

가지 않은 길들에 관한 작업. 게임으로 시작했다가 짧은 영상으로 끝났다.

## 영상 — `film/`

글자 없는 64초짜리 영상. 밤의 호수 위로 금빛 실 하나가 자란다.
갈림목마다 가지 않은 쪽 가지가 끊어져 물방울로 떨어지고, 그 길들은
수면 아래 거울 세계에서 은빛 숲으로 자란다. 카메라는 물속으로 들어가
뒤집힌 하늘을 지나 다시 올라오고, 마지막에는 가지 않은 길들의 빛이
물을 뚫고 올라가 별이 된다.

- `film/index.html`, `film/film.js` — three.js 장면. `renderAt(t)` 는 어떤 시각이든 같은 그림을 그린다.
  `film/?play` 로 브라우저에서 재생하고, `film/?t=30` 으로 한 장면을 본다.
- `film/tools/frames.py` — Playwright(Chromium, GPU)로 프레임을 JPEG 로 뽑고 `events.json` 을 쓴다.
- `film/tools/mix.py` — `events.json` 의 시각에 맞춰 녹음들을 깔아 소리를 섞는다.
- `film/audio/` — Freesound 의 CC0(퍼블릭 도메인) 녹음들. 출처는 `film/audio/credits.json`.
  코드로 합성한 소리는 쓰지 않았다.

만드는 순서:

```
python tools/serve.py                       # http://127.0.0.1:5173
python film/tools/frames.py out 1920 1080 30 0.95
FFMPEG=ffmpeg python film/tools/mix.py out/events.json out/mix.wav
ffmpeg -framerate 30 -i out/f%05d.jpg -i out/mix.wav -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest elsewhen.mp4
```

## 보관한 게임

`fortuna.html`(백 명의 나), `index.html`, `loom.html`, `wheel.html` 은 더 이상 손대지 않는다.
비주얼은 좋았지만 게임으로서는 끝내 서지 못했다. 영상의 물, 하늘, 실의 셰이더는 여기서 왔다.
