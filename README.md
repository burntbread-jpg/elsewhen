# ELSEWHEN

가지 않은 길들에 관한 작업. 게임으로 시작했다가 짧은 영상으로 끝났다.

## 영상 — `film/`

**ROTA** — 글자 없는 64초짜리 영상. 포르투나의 운명의 바퀴를 물레방아로 다시 세웠다.

검은 호수에 청동 물레가 반쯤 잠겨 있고, 수면 아래에는 그 거울 쌍둥이가 있다.
하늘에서 빛 한 방울이 맨 위 칸에 떨어지면 그 무게로 물레가 돌기 시작한다.
꼭대기를 넘은 칸은 빛을 쏟는다. 쏟아진 빛은 사라지지 않고 수면을 뚫고 내려가
저편 물레의 칸을 채우고, 저편에서 쏟아진 빛은 거꾸로 올라와 이편의 칸을 채운다.
놓친 것이 다른 나의 운을 돌리고, 다른 나가 놓친 것이 나의 운을 돌린다.
빛이 수면을 지날 때마다 물 위에 빛의 물길이 나고, 끝에 호수는 그 물길의 지도가 된다.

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
FFMPEG=ffmpeg python film/tools/mix.py out/events.json out/mix.wav film/audio
ffmpeg -framerate 30 -i out/f%05d.jpg -i out/mix.wav -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest elsewhen.mp4
```

## 보관한 게임

`fortuna.html`(백 명의 나), `index.html`, `loom.html`, `wheel.html` 은 더 이상 손대지 않는다.
비주얼은 좋았지만 게임으로서는 끝내 서지 못했다. 영상의 물, 하늘, 실의 셰이더는 여기서 왔다.
