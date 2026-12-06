# 사건(events.json) 시각에 맞춰 CC0 녹음들을 깔고 섞는다. 합성음 없음.
import sys, json, subprocess
sys.stdout.reconfigure(encoding="utf-8")
import os
FF=os.environ.get("FFMPEG","ffmpeg")
EV, OUT = sys.argv[1], sys.argv[2]
A = "assets/audio/"
S = "film/audio/"
D = 64.0
ev = json.load(open(EV))
T = lambda k: [e["t"] for e in ev if e["kind"] == k]
dive, surf, seeds, last, first = T("dive")[0], T("surface")[0], T("seeds")[0], T("last")[0], T("first")[0]
inputs, chains = [], []
def add(path, at, gain_db, ss=0.0, dur=None, fin=0.0, fout=0.0, rate=1.0, pan=0.0, extra=""):
    i = len(inputs); inputs.append(path)
    f = [f"atrim=start={ss}" + (f":duration={dur}" if dur else ""), "asetpts=PTS-STARTPTS", "aformat=sample_rates=48000:channel_layouts=stereo"]
    if rate != 1.0: f += [f"asetrate={int(48000*rate)}", "aresample=48000"]
    if dur:
        d = dur / rate
        if fout: f.append(f"afade=t=out:st={max(d-fout,0):.3f}:d={fout}")
    if fin: f.append(f"afade=t=in:st=0:d={fin}")
    if pan: f.append(f"pan=stereo|c0={1-max(pan,0):.2f}*c0|c1={1+min(pan,0):.2f}*c1")
    if extra: f.append(extra)
    f += [f"volume={gain_db}dB", f"adelay={int(max(at,0)*1000)}:all=1"]
    chains.append(f"[{i}:a]" + ",".join(f) + f"[a{i}]")
# 바탕: 밤 호수 (물속에서는 낮고 먹먹하게)
add(S+"lake_night.mp3", 0, -11, ss=10, dur=dive+0.3, fin=3, fout=0.6, extra="highpass=f=120")
add(S+"lake_night.mp3", surf-0.4, -11, ss=60, dur=D-surf+0.4, fin=1.2, fout=4)
add(S+"bed_glacial.mp3", 0, -20, ss=8, dur=D, fin=6, fout=5)
# 물속: 수중 녹음 + 노래하는 그릇의 긴 울림
add(S+"uw_felix.mp3", dive-0.2, -21, ss=2, dur=surf-dive+0.6, fin=0.4, fout=0.8, extra="lowpass=f=1800")
add(S+"bowl_a.mp3", dive+1.0, -23, ss=20, dur=surf-dive-0.5, fin=3, fout=2.5, extra="lowpass=f=2500")
# 첫 물방울
add(A+"drop_a.mp3", first-0.05, -2)
add(S+"tib4.mp3", first-1.0, -12, dur=16, fout=6)
# 갈림목: 바람종 한 알을 점점 높게, 끊어짐은 잔가지, 떨어짐은 물방울
steps = [1.0, 1.125, 1.25, 1.5, 1.667, 2.0, 2.25, 2.5, 3.0]
for k, t in enumerate(T("fork")):
    add(S+"chime1.mp3", t, 8 - k*0.6, rate=steps[k]*0.75, pan=(0.35 if k%2 else -0.35))
for k, t in enumerate(T("snap")):
    add(A+"twig.mp3", t-0.03, -16, pan=(-0.25 if k%2 else 0.25), extra="highpass=f=900")
for k, t in enumerate(T("drop")):
    add(A+("drop_b.mp3" if k%2 else "drop_a.mp3"), t-0.04, -8 - k*0.3, rate=1.0 + 0.04*(k%3), pan=(0.2 if k%2 else -0.2))
add(S+"crystal_bb.mp3", T("fork")[0]-1.5, -22, ss=1, dur=14, fin=4, fout=5)
# 잠수: 낮은 울림 + 물 깨지는 소리
add(S+"boom_sub.mp3", dive-0.5, -17)
add(S+"splash_lake.mp3", dive-0.3, -9, ss=3.1, dur=1.6, fout=0.6)
# 떠오름: 거꾸로 감은 심벌이 수면에서 터진다
add(S+"revcym.mp3", surf-2.0, -10, dur=6, fout=3.5)
add(S+"splash_lake.mp3", surf-0.35, -6, ss=13.1, dur=1.6, fout=0.6)
# 씨앗: 유리의 숨 → 그릇이 울리고 유리가 길게 노래한다
add(S+"revglass.mp3", seeds-2.45, -12)
add(S+"tib_center.mp3", seeds, -10, dur=14, fout=6)
add(S+"crystal_g.mp3", seeds+0.3, -20, ss=1.5, dur=9.5, fin=2.5, fout=4)
# 마지막 물방울
add(A+"drop_b.mp3", last-0.05, -6)
add(S+"tib4.mp3", last-1.0, -16, dur=D-last+1.0, fout=2.5)
n = len(inputs)
fc = ";".join(chains) + ";" + "".join(f"[a{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0:dropout_transition=0,atrim=duration={D},afade=t=in:d=1.5,afade=t=out:st={D-3}:d=3,alimiter=limit=0.89:level=false,aresample=48000[out]"
cmd = [FF, "-y", "-v", "error"]
for p in inputs: cmd += ["-i", p]
cmd += ["-filter_complex", fc, "-map", "[out]", "-c:a", "pcm_s16le", OUT]
subprocess.run(cmd, check=True); print("ok", n, "layers")
