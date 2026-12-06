# ROTA 소리: events.json 의 시각에 맞춰 Freesound CC0 녹음을 깔고 섞는다. 합성음 없음.
import sys, json, subprocess, os
sys.stdout.reconfigure(encoding="utf-8")
FF = os.environ.get("FFMPEG", "ffmpeg")
EV, OUT, SND = sys.argv[1], sys.argv[2], sys.argv[3]
S = SND.rstrip("/") + "/"
D = 64.0
ev = json.load(open(EV))
T = lambda k: [e["t"] for e in ev if e["kind"] == k]
hit, dive, surf = T("hit")[0], T("dive")[0], T("surface")[0]
spills, crosses = T("spill"), T("cross")
inputs, chains = [], []
def add(path, at, gain_db, ss=0.0, dur=None, fin=0.0, fout=0.0, rate=1.0, pan=0.0, extra=""):
    i = len(inputs); inputs.append(S + path)
    f = [f"atrim=start={ss}" + (f":duration={dur}" if dur else ""), "asetpts=PTS-STARTPTS", "aformat=sample_rates=48000:channel_layouts=stereo"]
    if rate != 1.0: f += [f"asetrate={int(48000*rate)}", "aresample=48000"]
    if dur and fout: f.append(f"afade=t=out:st={max(dur/rate-fout,0):.3f}:d={fout}")
    if fin: f.append(f"afade=t=in:st=0:d={fin}")
    if pan: f.append(f"pan=stereo|c0={1-max(pan,0):.2f}*c0|c1={1+min(pan,0):.2f}*c1")
    if extra: f.append(extra)
    f += [f"volume={gain_db}dB", f"adelay={int(max(at,0)*1000)}:all=1"]
    chains.append(f"[{i}:a]" + ",".join(f) + f"[a{i}]")
# 밤 호수와 낮은 울림
add("lake_night.mp3", 0, -12, ss=10, dur=dive + 0.3, fin=3, fout=0.6, extra="highpass=f=120")
add("lake_night.mp3", surf - 0.4, -12, ss=60, dur=D - surf + 0.4, fin=1.2, fout=4)
add("bed_glacial.mp3", 0, -21, ss=8, dur=D, fin=6, fout=5)
# 첫 방울: 유리의 숨이 차오르다 종이 울리고, 물레가 덜컥 움직인다
add("revglass.mp3", hit - 2.45, -14)
add("bell_conical.mp3", hit, -11, dur=22, fout=8)
add("drop_a.mp3", hit - 0.03, -6)
add("creak_single.mp3", hit + 0.15, -10, rate=0.8)
# 물레가 도는 소리: 빨라질수록 커진다 (물속에서는 먹먹하게)
add("wheel_ww2.mp3", hit + 0.3, -20, ss=2, dur=dive - hit, fin=6, fout=0.5)
add("wheel_forest.mp3", 14, -14, ss=5, dur=dive - 14 + 0.2, fin=10, fout=0.5)
add("wheel_ww1.mp3", dive, -26, ss=3, dur=surf - dive, fin=0.5, fout=1.5, extra="lowpass=f=700")
add("wheel_ww2.mp3", surf - 0.3, -17, ss=8, dur=D - surf + 0.3, fin=1.0, fout=6)
add("wheel_forest.mp3", surf - 0.3, -15, ss=30, dur=D - surf + 0.3, fin=1.0, fout=6)
# 빛이 쏟아질 때마다 작은 종 (처음 몇 번은 또렷이, 점점 겹쳐 비가 된다)
steps = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 1.682, 1.498, 1.26, 1.122, 1.0, 0.891]
for k, t in enumerate(spills[:26]):
    if dive - 0.5 < t < surf: continue
    g = -9 - min(k, 12) * 0.6
    add("temple_kyoto.mp3", t, g, dur=4.5, fout=2.5, rate=steps[k % len(steps)] * 0.9, pan=(0.3 if k % 2 else -0.15))
# 수면을 지날 때 물방울
for k, t in enumerate(crosses[:22]):
    add(("drop_b.mp3" if k % 2 else "drop_a.mp3"), t - 0.04, -10 - min(k, 14) * 0.4, rate=1.0 + 0.05 * (k % 3), pan=0.35)
# 물길이 흐르는 소리
add("trickle.mp3", 10, -22, ss=5, dur=dive - 10 + 0.2, fin=8, fout=0.5)
add("falling_stones.mp3", 20, -24, ss=1, dur=dive - 20 + 0.2, fin=8, fout=0.5)
add("trickle.mp3", surf - 0.3, -20, ss=40, dur=D - surf + 0.3, fin=1.5, fout=6)
# 잠수
add("boom_sub.mp3", dive - 0.5, -16)
add("splash_lake.mp3", dive - 0.3, -9, ss=3.1, dur=1.6, fout=0.6)
add("uw_felix.mp3", dive - 0.2, -26, ss=2, dur=surf - dive + 0.6, fin=0.4, fout=0.8, extra="lowpass=f=1800")
add("bowl_a.mp3", dive + 1.0, -28, ss=20, dur=surf - dive - 0.5, fin=3, fout=2.5, extra="lowpass=f=2500")
add("crystal_bb.mp3", dive + 3, -29, ss=1, dur=surf - dive - 3, fin=3, fout=3)
# 떠오름
add("revcym.mp3", surf - 2.0, -12, dur=6, fout=3.5)
add("splash_lake.mp3", surf - 0.35, -8, ss=13.1, dur=1.6, fout=0.6)
# 끝: 높이 오르며 큰 종이 한 번
add("tib_center.mp3", 54.5, -12, dur=9.5, fout=5)
add("crystal_g.mp3", 52, -24, ss=1.5, dur=11, fin=3, fout=5)
n = len(inputs)
fc = ";".join(chains) + ";" + "".join(f"[a{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0:dropout_transition=0,atrim=duration={D},afade=t=in:d=1.5,afade=t=out:st={D-2.6}:d=2.6,alimiter=limit=0.89:level=false,aresample=48000[out]"
cmd = [FF, "-y", "-v", "error"]
for p in inputs: cmd += ["-i", p]
cmd += ["-filter_complex", fc, "-map", "[out]", "-c:a", "pcm_s16le", OUT]
subprocess.run(cmd, check=True); print("ok", n, "layers")
