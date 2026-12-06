// ROTA — 포르투나의 물레.
//
// 검은 호수에 청동 물레가 반쯤 잠겨 멈춰 있다. 수면 아래에는 그 물레의 거울 쌍둥이가 있다.
// 하늘에서 빛 한 방울이 맨 위 칸에 떨어지고, 그 무게로 물레가 돌기 시작한다.
// 칸이 꼭대기를 넘으면 빛이 쏟아진다(운명의 바퀴에서 꼭대기에 오른 것은 떨어진다).
// 떨어진 빛은 사라지지 않는다. 수면을 뚫고 저편 물레의 칸에 담겨 그 물레를 돌린다.
// 저편에서 쏟아진 빛은 거꾸로 떨어져 이편의 칸을 채운다. 빛은 그 세계의 색을 띤다.
// 빛이 수면을 지날 때마다 물 위에 빛의 물길이 하나씩 난다. 끝에 호수는 물길의 지도가 된다.
//
// 시간은 프레임 번호로만 흐른다. renderAt(t) 는 어떤 t 든 같은 그림을 그린다.

import * as THREE from '../vendor/three.module.min.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';

THREE.ColorManagement.enabled = false;

const params = new URLSearchParams(location.search);
const W = Number(params.get('w')) || 1920;
const H = Number(params.get('h')) || 1080;
const DURATION = 64;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 무대 ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, W / H, 0.02, 500);
const ABOVE = 1;
const BELOW = 2;

const MOON = new THREE.Vector3(-0.5, 0.2, -0.84).normalize();
const shared = {
  uTime: { value: 0 },
  uMoon: { value: MOON },
  uCam: { value: new THREE.Vector3() },
  uSide: { value: 1 }, // 지금 그리는 세계 (+1 위, -1 아래)
  uPx: { value: H / (2 * Math.tan((38 * Math.PI) / 360)) },
};

// ---------- 하늘: 위아래가 같은 하늘 ----------
const SKY = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  float starLayer(vec3 d, float scale, float keep, float t) {
    vec2 sp = vec2(atan(d.z, d.x + 1e-5), asin(clamp(d.y, -1.0, 1.0))) * scale;
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5 - (vec2(h21(cell + 3.1), h21(cell + 7.7)) - 0.5) * 0.7;
    float r = h21(cell);
    float tw = 0.7 + 0.3 * sin(t * (0.5 + r * 2.0) + r * 61.0);
    return step(keep, r) * exp(-dot(f, f) * 110.0) * tw * (0.35 + 0.65 * fract(r * 13.7));
  }
  vec3 skyColor(vec3 d, vec3 moon, float t) {
    d.y = abs(d.y);
    float h = d.y;
    vec3 zen = vec3(0.004, 0.006, 0.016);
    vec3 hor = vec3(0.03, 0.036, 0.06);
    vec3 col = mix(hor, zen, pow(clamp(h, 0.0, 1.0), 0.45));
    vec3 bandN = normalize(vec3(0.35, 0.55, -0.75));
    float band = exp(-pow(dot(d, bandN) / 0.2, 2.0));
    vec2 bp = vec2(atan(d.z, d.x + 1e-5) * 3.0, d.y * 5.0);
    float dust = fbm(bp * 1.6);
    col += band * (vec3(0.05, 0.055, 0.08) * dust + vec3(0.02, 0.018, 0.03)) * (0.4 + 0.8 * smoothstep(0.35, 0.8, dust));
    col -= band * 0.03 * smoothstep(0.55, 0.75, fbm(bp * 3.1 + 4.0));
    float s = starLayer(d, 140.0, 0.82, t) * 1.2 + starLayer(d, 320.0, 0.9, t) * 0.7 + starLayer(d, 60.0, 0.97, t) * 2.4;
    s *= 0.4 + 1.4 * band + smoothstep(0.0, 0.25, h);
    col += vec3(0.85, 0.9, 1.0) * s;
    float c = dot(d, moon);
    float ang = acos(clamp(c, -1.0, 1.0));
    float disc = 1.0 - smoothstep(0.0158, 0.0172, ang);
    vec3 tang = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
    vec3 bit = cross(tang, moon);
    vec2 mp = vec2(dot(d, tang), dot(d, bit)) / 0.0165;
    float mare = fbm(mp * 1.8 + 3.0);
    col += disc * vec3(1.0, 0.97, 0.9) * (1.15 - 0.45 * smoothstep(0.45, 0.7, mare));
    col += vec3(0.55, 0.6, 0.75) * exp(-ang * 22.0) * 0.12 + vec3(0.25, 0.3, 0.4) * exp(-ang * 4.0) * 0.035;
    col += vec3(0.04, 0.05, 0.075) * exp(-h * 18.0);
    return max(col, 0.0);
  }
`;
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(300, 96, 48),
  new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime; uniform vec3 uMoon; varying vec3 vDir; ${SKY}
      void main() { gl_FragColor = vec4(skyColor(normalize(vDir), uMoon, uTime), 1.0); }`,
  })
);
sky.layers.set(ABOVE);
sky.layers.enable(BELOW);
sky.frustumCulled = false;
scene.add(sky);

// ---------- 물레의 움직임 ----------
// 물레는 xy 평면에 서 있고 굴대는 z 축이다. 칸 k 의 각 φ 는 꼭대기에서 0, 시계 방향(오른쪽이 내려감)으로 는다.
// 이편 칸의 자리: (R sinφ, C + R cosφ). 저편은 그 거울: (R sinφ, -(C + R cosφ)).
const R = 2.0; // 칸이 놓인 반지름
const C = 1.45; // 굴대 높이
const N = 12; // 칸 수
const ZW = 0.42; // 두 옆판 사이 반폭
const T_HIT = 4.2; // 첫 방울이 꼭대기 칸에 닿는 시각
const PHI_S = 0.55; // 칸이 이 각을 넘으면 빛을 쏟는다
const FALL = 1.65; // 쏟아진 빛이 저편 칸에 닿기까지

function omega(t) {
  if (t < T_HIT) return 0;
  // 첫 방울의 무게에 덜컥 움직이고, 빛이 늘수록 빨라진다
  const kick = 0.18 * Math.exp(-(t - T_HIT) * 1.6) * clamp01((t - T_HIT) * 8);
  return kick + 0.42 * ease(clamp01((t - T_HIT) / 4)) + 0.62 * ease(clamp01((t - 14) / 24));
}
const DT = 1 / 240;
const ANG = new Float32Array(Math.ceil((DURATION + 4) / DT) + 2);
for (let i = 1; i < ANG.length; i++) ANG[i] = ANG[i - 1] + omega((i - 0.5) * DT) * DT;
function angleAt(t) {
  const x = Math.max(0, t) / DT;
  const i = Math.min(ANG.length - 2, Math.floor(x));
  return ANG[i] + (ANG[i + 1] - ANG[i]) * (x - i);
}
const phiOf = (k, t) => angleAt(t) + (2 * Math.PI * k) / N;
function bucketPos(k, t, side, r = R - 0.06) {
  const p = phiOf(k, t);
  return V(r * Math.sin(p), side * (C + r * Math.cos(p)), 0);
}
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));

// ---------- 빛의 오고 감 (미리 계산) ----------
const events = [];
const lit = { 1: new Array(N).fill(Infinity), '-1': new Array(N).fill(Infinity) };
lit[1][0] = T_HIT;
const falls = []; // { side, t0, dur, p0, c, p1, mode }
const crossings = []; // { t, x, z, side }  side: 떨어진 빛이 온 세계
const flashes = []; // { p, t, size, side }
const R0 = rng(4242);
// 첫 방울: 하늘에서 곧장
falls.push({ side: 1, t0: T_HIT - 2.6, dur: 2.6, p0: V(0, 10.5, 0), c: V(0, 8, 0), p1: bucketPos(0, T_HIT, 1), mode: 1 });
flashes.push({ p: bucketPos(0, T_HIT, 1), t: T_HIT, size: 2.4, side: 1 });
events.push({ t: T_HIT - 2.6, kind: 'fallstart' }, { t: T_HIT, kind: 'hit' });
{
  const lastPhi = { 1: new Array(N).fill(-1), '-1': new Array(N).fill(-1) };
  for (let t = T_HIT; t < DURATION - 1.2; t += DT) {
    for (const side of [1, -1]) {
      for (let k = 0; k < N; k++) {
        const ph = phiOf(k, t);
        const prev = lastPhi[side][k];
        lastPhi[side][k] = ph;
        if (prev < 0) continue;
        // φs 를 막 넘었는가 (한 바퀴마다)
        const n0 = Math.floor((prev - PHI_S) / (2 * Math.PI));
        const n1 = Math.floor((ph - PHI_S) / (2 * Math.PI));
        if (n1 === n0 || lit[side][k] > t) continue;
        const tl = t + FALL;
        // 받는 칸: 저편에서 바닥(저편의 꼭대기) 근처에 막 이른 칸
        let best = 0;
        let bd = 1e9;
        for (let j = 0; j < N; j++) {
          const d = Math.abs(wrap(phiOf(j, tl) + 0.06));
          if (d < bd) { bd = d; best = j; }
        }
        const p0 = bucketPos(k, t, side);
        const p1 = bucketPos(best, tl, -side);
        const zc = side * (0.45 + R0() * 0.55);
        const c = V(4.3 + R0() * 0.7, 0, zc);
        falls.push({ side, t0: t, dur: FALL, p0, c, p1, mode: 0 });
        if (lit[-side][best] > tl) lit[-side][best] = tl;
        flashes.push({ p: p1.clone(), t: tl, size: 1.2, side: -side });
        events.push({ t, kind: 'spill', side }, { t: tl, kind: 'land', side: -side });
        // 수면을 지나는 자리와 시각
        let s0 = 0;
        for (let i = 1; i <= 400; i++) {
          const s = i / 400;
          const y = (1 - s) * (1 - s) * p0.y + 2 * (1 - s) * s * c.y + s * s * p1.y;
          if (Math.sign(y) !== Math.sign(p0.y)) { s0 = s; break; }
        }
        // s = smoothstep(u) 의 역
        let u = 0.5;
        for (let it = 0; it < 30; it++) u -= (u * u * (3 - 2 * u) - s0) / Math.max(6 * u * (1 - u), 1e-3);
        const tc = t + u * FALL;
        const q = (a, b, cc) => (1 - s0) * (1 - s0) * a + 2 * (1 - s0) * s0 * b + s0 * s0 * cc;
        crossings.push({ t: tc, x: q(p0.x, c.x, p1.x), z: q(p0.z, c.z, p1.z), side });
        events.push({ t: tc, kind: 'cross', side });
      }
    }
  }
}

// ---------- 청동 ----------
const LIGHTS = 24;
const lightU = Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, -100, 0, 0));
function bronzeMaterial(clip, tint) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uL: { value: lightU }, uClip: { value: clip }, uTint: { value: tint }, uGlow: { value: 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vP; varying vec3 vLN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vP = position; vLN = normal;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon;
      uniform vec4 uL[${LIGHTS}];
      uniform float uClip; uniform vec3 uTint; uniform float uGlow;
      varying vec3 vW; varying vec3 vN; varying vec3 vP; varying vec3 vLN;
      ${SKY}
      void main() {
        if (vW.y * uClip < 0.0) discard;
        vec3 n = normalize(vN);
        vec3 v = normalize(uCam - vW);
        if (dot(n, v) < 0.0) n = -n;
        // 청동: 닳은 곳은 밝고, 오목한 곳에는 녹청
        float pat = fbm(vP.xy * 4.0 + vP.z * 3.0);
        float wear = fbm(vP.xy * 11.0 + 5.0);
        vec3 base = mix(vec3(0.62, 0.40, 0.19), vec3(0.78, 0.56, 0.30), smoothstep(0.5, 0.75, wear)) * uTint;
        float verd = smoothstep(0.58, 0.78, pat);
        base = mix(base, vec3(0.16, 0.30, 0.26), verd * 0.55);
        float rough = 0.22 + 0.45 * verd + 0.15 * (1.0 - wear);
        vec3 r = reflect(-v, n);
        float nv = max(dot(n, v), 0.0);
        vec3 F = base + (1.0 - base) * pow(1.0 - nv, 5.0);
        // 하늘을 비춘다 (거칠수록 뭉개진 하늘)
        vec3 env = mix(skyColor(r, uMoon, uTime), vec3(0.03, 0.04, 0.07) + vec3(0.2, 0.22, 0.3) * pow(max(dot(r, uMoon), 0.0), 6.0) * 0.4, rough);
        vec3 col = env * F * (1.0 - verd * 0.6);
        // 달빛
        float md = max(dot(n, uMoon), 0.0);
        col += base * md * vec3(0.55, 0.6, 0.75) * 0.45 * (0.6 + verd);
        col += base * vec3(0.05, 0.06, 0.09) * (0.5 + 0.5 * n.y);
        col += F * vec3(1.0, 0.95, 0.85) * pow(max(dot(r, uMoon), 0.0), mix(400.0, 30.0, rough)) * 1.6;
        // 칸에 담긴 빛들
        for (int i = 0; i < ${LIGHTS}; i++) {
          vec4 L = uL[i];
          if (L.w <= 0.0) continue;
          vec3 lc = i < ${LIGHTS / 2} ? vec3(1.0, 0.62, 0.24) : vec3(0.55, 0.75, 1.0);
          if (L.y * uClip < 0.0) lc *= 0.35;
          vec3 d = L.xyz - vW;
          float dd = dot(d, d);
          vec3 l = d * inversesqrt(dd);
          float att = L.w / (1.0 + dd * 5.0);
          col += base * lc * max(dot(n, l), 0.0) * att * 1.4;
          col += F * lc * pow(max(dot(r, l), 0.0), mix(120.0, 14.0, rough)) * att * 2.5;
        }
        // 옆판에 새긴 무늬: 물레가 빛을 품을수록 금빛으로 깨어난다
        float face = smoothstep(0.85, 0.95, abs(vLN.z));
        float rr = length(vP.xy);
        float an = atan(vP.y, vP.x + 1e-5);
        float ring = exp(-pow((rr - 2.108) / 0.005, 2.0)) + exp(-pow((rr - 2.158) / 0.005, 2.0)) + exp(-pow((rr - 1.768) / 0.006, 2.0));
        float vine = exp(-pow((rr - 2.133 - 0.014 * sin(an * 48.0)) / 0.004, 2.0)) + exp(-pow((rr - 1.768 - 0.02 * sin(an * 36.0 + 1.0)) / 0.004, 2.0)) * 0.6;
        float dots = 1.0 - smoothstep(0.006, 0.012, length(vec2(rr - 2.133, (fract(an * 48.0 / 6.2832 + 0.25) - 0.5) * 0.28)));
        float inner = exp(-pow((rr - 0.38 - 0.025 * sin(an * 12.0)) / 0.006, 2.0)) + exp(-pow((rr - 0.415) / 0.004, 2.0)) + exp(-pow((rr - 1.02) / 0.006, 2.0)) * 0.5;
        float engr = min(face * (ring + vine * 0.9 + dots + inner * 0.8), 1.0);
        col *= 1.0 - engr * 0.35;
        col += engr * uGlow * vec3(1.0, 0.66, 0.3) * (0.9 + 0.3 * sin(an * 3.0 - uTime * 2.0));
        // 수면 가까이는 물에 젖어 어둡다
        col *= 0.55 + 0.45 * smoothstep(0.0, 0.25, abs(vW.y));
        // 거리 안개
        float dist = length(uCam - vW);
        col = mix(col, vec3(0.02, 0.025, 0.04), smoothstep(25.0, 90.0, dist));
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }`,
  });
}

// 물레 한 채 (굴대 중심이 원점, xy 평면)
function buildWheel(mat) {
  const g = new THREE.Group();
  const RO = R + 0.17;
  const RI = R - 0.27;
  // 옆판: 바깥 고리와 안 고리, 칸마다 그 둘을 잇는 살. 사이는 비어 있어 칸의 빛이 보인다.
  const ringShape = (r0, r1) => {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, r1, 0, Math.PI * 2, false);
    const ho = new THREE.Path();
    ho.absarc(0, 0, r0, 0, Math.PI * 2, true);
    sh.holes.push(ho);
    return new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 200 });
  };
  const outer = ringShape(RO - 0.075, RO);
  const innerR = ringShape(RI, RI + 0.075);
  for (const z of [ZW, -ZW - 0.05]) {
    for (const geo of [outer, innerR]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.z = z;
      g.add(m);
    }
    for (let k = 0; k < N; k++) {
      const a = ((k + 0.5) / N) * Math.PI * 2;
      const st = new THREE.BoxGeometry(0.045, RO - RI - 0.1, 0.05);
      st.translate(0, (RO + RI) / 2, 0.025);
      st.rotateZ(-a);
      const m = new THREE.Mesh(st, mat);
      m.position.z = z;
      g.add(m);
      // 살 끝의 둥근 못
      const rv = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mat);
      rv.position.set(Math.sin(a) * (RO - 0.037), Math.cos(a) * (RO - 0.037), z + (z > 0 ? 0.06 : -0.01));
      g.add(rv);
    }
  }
  // 바깥 테 (옆판을 잇는 띠)
  const band = new THREE.CylinderGeometry(RI + 0.02, RI + 0.02, 2 * ZW, 160, 1, true).rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(band, mat));
  // 칸: 굽은 판
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI * 2;
    const pts = [];
    const S = 14;
    const curve = (s) => {
      const r = RI + 0.02 + (RO - RI - 0.03) * s;
      const a = a0 + 0.2 - 0.26 * s + 0.12 * Math.sin(s * Math.PI);
      return [Math.sin(a) * r, Math.cos(a) * r];
    };
    for (let i = 0; i <= S; i++) pts.push(curve(i / S));
    const th = 0.022;
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= S; i++) sh.lineTo(pts[i][0], pts[i][1]);
    for (let i = S; i >= 0; i--) {
      const [x, y] = pts[i];
      const r = Math.hypot(x, y);
      const ang = Math.atan2(x, y) + th / r;
      sh.lineTo(Math.sin(ang) * r, Math.cos(ang) * r);
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 2 * ZW, bevelEnabled: false });
    geo.translate(0, 0, -ZW);
    g.add(new THREE.Mesh(geo, mat));
  }
  // 바퀴살: 앞뒤 여섯씩, 굵다가 가늘어진다
  for (const z of [ZW - 0.06, -ZW + 0.06]) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      const len = RI - 0.25;
      const sp = new THREE.CylinderGeometry(0.03, 0.05, len, 10, 1);
      sp.translate(0, 0.25 + len / 2, 0);
      sp.rotateZ(-a);
      const m = new THREE.Mesh(sp, mat);
      m.position.z = z;
      g.add(m);
    }
    const t1 = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.028, 10, 120), mat);
    t1.position.z = z;
    g.add(t1);
  }
  // 굴통과 굴대
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2 * ZW + 0.1, 48).rotateX(Math.PI / 2), mat));
  for (const z of [ZW + 0.07, -ZW - 0.07]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 64).rotateX(Math.PI / 2), mat);
    f.position.z = z;
    g.add(f);
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2 * ZW + 1.6, 24).rotateX(Math.PI / 2), mat));
  for (const z of [ZW + 0.82, -ZW - 0.82]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 16), mat);
    cap.position.z = z;
    g.add(cap);
  }
  // 닫힌 호의 겹친 점에서 생기는 망가진 법선을 고친다
  const seen = new Set();
  g.traverse((o) => {
    if (!o.geometry || seen.has(o.geometry)) return;
    seen.add(o.geometry);
    const nm = o.geometry.attributes.normal;
    const ps = o.geometry.attributes.position;
    for (let i = 0; i < nm.count; i++) {
      const x = nm.getX(i), y = nm.getY(i), z = nm.getZ(i);
      const l = Math.hypot(x, y, z);
      if (!(l > 1e-6) || !Number.isFinite(l)) {
        const px = ps.getX(i), py = ps.getY(i);
        const r = Math.hypot(px, py) || 1;
        nm.setXYZ(i, px / r, py / r, 0);
      }
    }
  });
  return g;
}
const goldMat = bronzeMaterial(1, new THREE.Color(1, 1, 1));
const silverMat = bronzeMaterial(-1, new THREE.Color(0.82, 0.92, 1.05));
const wheelA = buildWheel(goldMat);
const wheelB = buildWheel(silverMat);
const holderA = new THREE.Group();
holderA.add(wheelA);
holderA.position.y = C;
const holderB = new THREE.Group();
holderB.add(wheelB);
holderB.position.y = -C;
holderB.scale.y = -1; // 거울
for (const [h, l] of [[holderA, ABOVE], [holderB, BELOW]]) {
  h.traverse((o) => {
    o.layers.set(l);
    o.frustumCulled = false;
  });
  scene.add(h);
}

// ---------- 빛 ----------
function pointsMaterial(vertex) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vC;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = (exp(-r * r * 6.0) + 0.3 * exp(-r * 16.0)) * vA;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vC * a, a);
      }`,
  });
}
function addBoth(obj) {
  obj.layers.set(ABOVE);
  obj.layers.enable(BELOW);
  obj.frustumCulled = false;
  scene.add(obj);
}
const GOLD = 'vec3(1.0, 0.66, 0.28)';
const SILV = 'vec3(0.58, 0.78, 1.0)';

// 칸에 담긴 빛: 한 칸에 셋 (칸을 가로질러 고인 빛)
const pools = {};
for (const side of [1, -1]) {
  const n = N * 5;
  const kk = new Float32Array(n);
  const zz = new Float32Array(n);
  const lt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / 5);
    kk[i] = k;
    zz[i] = ((i % 5) - 2) * 0.17;
    lt[i] = Math.min(lit[side][k], 1e4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aK', new THREE.BufferAttribute(kk, 1));
  g.setAttribute('aZ', new THREE.BufferAttribute(zz, 1));
  g.setAttribute('aLit', new THREE.BufferAttribute(lt, 1));
  const m = pointsMaterial(/* glsl */ `
    attribute float aK; attribute float aZ; attribute float aLit;
    uniform float uTime; uniform float uPx; uniform float uSide; uniform float uA;
    varying float vA; varying vec3 vC;
    void main() {
      float ph = uA + aK * ${((2 * Math.PI) / N).toFixed(6)};
      float r = ${(R - 0.08).toFixed(3)};
      vec3 p = vec3(r * sin(ph), ${side.toFixed(1)} * (${C.toFixed(3)} + r * cos(ph)), aZ);
      float age = max(uTime - aLit, -1.0);
      float on = step(0.0, age);
      float flick = 0.85 + 0.15 * sin(uTime * 7.0 + aK * 3.1 + aZ * 20.0);
      vA = on * (min(age * 3.0, 1.0) * 1.05 * flick + 1.6 * exp(-age * 2.5)) * (abs(aZ) > 0.3 ? 0.55 : 1.0);
      vA *= step(0.0, p.y * uSide);
      vC = p.y > 0.0 ? ${GOLD} : ${SILV};
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = on * 0.36 * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`);
  m.uniforms = { ...shared, uA: { value: 0 } };
  const pts = new THREE.Points(g, m);
  addBoth(pts);
  pools[side] = m;
}

// 떨어지는 빛: 꼬리를 끈다. 지나는 세계의 색을 띤다.
{
  const TAIL = 26;
  const n = falls.length * TAIL;
  const a0 = new Float32Array(n * 3), ac = new Float32Array(n * 3), a1 = new Float32Array(n * 3);
  const t0 = new Float32Array(n), dur = new Float32Array(n), lag = new Float32Array(n), mode = new Float32Array(n);
  falls.forEach((f, i) => {
    for (let j = 0; j < TAIL; j++) {
      const q = i * TAIL + j;
      a0.set([f.p0.x, f.p0.y, f.p0.z], q * 3);
      ac.set([f.c.x, f.c.y, f.c.z], q * 3);
      a1.set([f.p1.x, f.p1.y, f.p1.z], q * 3);
      t0[q] = f.t0;
      dur[q] = f.dur;
      lag[q] = j * (f.mode ? 0.012 : 0.009);
      mode[q] = f.mode;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a0, 3));
  g.setAttribute('aC', new THREE.BufferAttribute(ac, 3));
  g.setAttribute('aP1', new THREE.BufferAttribute(a1, 3));
  g.setAttribute('aT0', new THREE.BufferAttribute(t0, 1));
  g.setAttribute('aDur', new THREE.BufferAttribute(dur, 1));
  g.setAttribute('aLag', new THREE.BufferAttribute(lag, 1));
  g.setAttribute('aMode', new THREE.BufferAttribute(mode, 1));
  addBoth(new THREE.Points(g, pointsMaterial(/* glsl */ `
    attribute vec3 aC; attribute vec3 aP1; attribute float aT0; attribute float aDur; attribute float aLag; attribute float aMode;
    uniform float uTime; uniform float uPx; uniform float uSide;
    varying float vA; varying vec3 vC;
    void main() {
      float u = (uTime - aT0 - aLag) / aDur;
      float on = step(0.0, u) * step(u, 1.0);
      u = clamp(u, 0.0, 1.0);
      float s = aMode > 0.5 ? u * u : u * u * (3.0 - 2.0 * u);
      vec3 p = (1.0 - s) * (1.0 - s) * position + 2.0 * (1.0 - s) * s * aC + s * s * aP1;
      float k = aLag / 0.009;
      vA = on * max(1.0 - k / 26.0, 0.0) * (k < 1.0 ? 1.8 : 0.9);
      vA *= step(0.0, p.y * uSide);
      vC = p.y > 0.0 ? ${GOLD} : ${SILV};
      vC = mix(vC, vec3(1.0), k < 1.0 ? 0.35 : 0.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = on * (aMode > 0.5 ? 0.55 : 0.24) * max(1.0 - k / 30.0, 0.2) * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`)));
}

// 번쩍임: 빛이 칸에 닿을 때, 수면을 지날 때
for (const c of crossings) flashes.push({ p: V(c.x, 0.02 * c.side, c.z), t: c.t, size: 0.8, side: 0 });
{
  const n = flashes.length;
  const pos = new Float32Array(n * 3), t = new Float32Array(n), sz = new Float32Array(n);
  flashes.forEach((f, i) => {
    pos.set([f.p.x, f.p.y, f.p.z], i * 3);
    t[i] = f.t;
    sz[i] = f.size;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
  g.setAttribute('aS', new THREE.BufferAttribute(sz, 1));
  addBoth(new THREE.Points(g, pointsMaterial(/* glsl */ `
    attribute float aT; attribute float aS;
    uniform float uTime; uniform float uPx; uniform float uSide;
    varying float vA; varying vec3 vC;
    void main() {
      float age = clamp(uTime - aT, -1.0, 3.0);
      float on = step(0.0, age) * step(age, 2.0);
      vA = on * exp(-age * 4.0) * 1.1;
      vA *= step(0.0, position.y * uSide + 0.001);
      vC = mix(position.y >= 0.0 ? ${GOLD} : ${SILV}, vec3(1.0), 0.4);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = on * aS * (0.25 + 0.5 * (1.0 - exp(-age * 6.0))) * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`)));
}

// 수면 위 물보라: 수면을 지날 때 사방으로 튀는 작은 빛
{
  const PER = 14;
  const rr = rng(99);
  const n = crossings.length * PER;
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), t = new Float32Array(n);
  crossings.forEach((c, i) => {
    for (let j = 0; j < PER; j++) {
      const q = i * PER + j;
      const a = rr() * Math.PI * 2;
      const sp = 0.4 + rr() * 0.9;
      pos.set([c.x, 0, c.z], q * 3);
      vel.set([Math.cos(a) * sp, (0.8 + rr() * 1.6) * (rr() < 0.5 ? 1 : -1), Math.sin(a) * sp], q * 3);
      t[q] = c.t;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aV', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
  addBoth(new THREE.Points(g, pointsMaterial(/* glsl */ `
    attribute vec3 aV; attribute float aT;
    uniform float uTime; uniform float uPx; uniform float uSide;
    varying float vA; varying vec3 vC;
    void main() {
      float age = uTime - aT;
      float on = step(0.0, age) * step(age, 1.2);
      float g = -sign(aV.y) * 4.5;
      vec3 p = position + aV * age + vec3(0.0, 0.5 * g * age * age, 0.0);
      if (p.y * sign(aV.y) < 0.0) on = 0.0;
      vA = on * (1.0 - age / 1.2) * 0.9;
      vA *= step(0.0, p.y * uSide);
      vC = p.y > 0.0 ? ${GOLD} : ${SILV};
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = on * 0.06 * uPx / -mv.z + on;
      gl_Position = projectionMatrix * mv;
    }`)));
}

// ---------- 물길 ----------
// 빛이 수면을 지난 자리에서 빛의 물길이 흘러 나간다. 갈라지고 굽이치며 호수를 덮는다.
const rivers = []; // 물길 하나 = 점들의 목록 { x, z, w, birth, s, hue }
{
  const rr = rng(777);
  let count = 0;
  for (const c of crossings) {
    if (count++ >= 30) break;
    const hue = c.side > 0 ? 0 : 1; // 위에서 떨어진 빛은 금빛 물길
    const ang0 = (count % 2 ? 1 : -1) * (0.15 + 2.6 * Math.pow(rr(), 1.2));
    grow(c.x, c.z, ang0, c.t, 0, hue, 14 + rr() * 22, 0);
  }
  function grow(x, z, ang, t, depth, hue, len, s0) {
    const pts = [];
    const STEP = 0.06;
    // 방향은 크게 벗어나지 않고 굽이친다: 바깥으로 흐르는 강
    let head = ang;
    const ph1 = rr() * 6.28, ph2 = rr() * 6.28;
    const f1 = 0.35 + rr() * 0.35, f2 = 1.1 + rr() * 0.8;
    let s = s0;
    let speed = 2.6 * Math.pow(0.82, depth);
    const steps = Math.floor(len / STEP);
    const w0 = [0.03, 0.02, 0.014, 0.01][depth];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      pts.push({ x, z, w: w0 * (1 - f * 0.6), birth: t, s, hue });
      // 물레를 비켜 흐른다
      const ex = Math.max(Math.abs(x) - 2.4, 0), ez = Math.max(Math.abs(z) - 0.9, 0);
      if (Math.hypot(ex, ez) < 0.8) {
        const away = Math.atan2(z === 0 ? 0.01 : z, x);
        head += wrap(away - head) * 0.06;
      }
      head += (rr() - 0.5) * 0.004;
      const ls = s - s0;
      ang = head + 0.42 * Math.sin(ls * f1 + ph1) * Math.min(1, ls * 0.5) + 0.14 * Math.sin(ls * f2 + ph2);
      x += Math.cos(ang) * STEP;
      z += Math.sin(ang) * STEP;
      s += STEP;
      t += STEP / speed;
      speed *= 0.9993;
      if (depth < 3 && i > 40 && i < steps - 60 && rr() < 0.005) {
        const dir = rr() < 0.5 ? 1 : -1;
        grow(x, z, ang + dir * (0.4 + rr() * 0.45), t, depth + 1, hue, (len - i * STEP) * (0.5 + rr() * 0.4), s);
        head -= dir * 0.12;
      }
    }
    rivers.push(pts);
  }
}
function riverMesh(yy, layer) {
  let nv = 0;
  for (const r of rivers) nv += r.length * 2;
  const perp = new Float32Array(nv * 2);
  const pos = new Float32Array(nv * 3), birth = new Float32Array(nv), sAt = new Float32Array(nv), side = new Float32Array(nv), hue = new Float32Array(nv), wid = new Float32Array(nv);
  const idx = [];
  let v = 0;
  for (const r of rivers) {
    for (let i = 0; i < r.length; i++) {
      const p = r[i];
      const q = r[Math.min(i + 1, r.length - 1)];
      const o = r[Math.max(i - 1, 0)];
      let dx = q.x - o.x, dz = q.z - o.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      for (const sgn of [-1, 1]) {
        pos.set([p.x, yy, p.z], v * 3);
        perp[v * 2] = -dz;
        perp[v * 2 + 1] = dx;
        birth[v] = p.birth;
        sAt[v] = p.s;
        side[v] = sgn;
        hue[v] = p.hue;
        wid[v] = p.w;
        v++;
      }
      if (i < r.length - 1) {
        const a = v - 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aBirth', new THREE.BufferAttribute(birth, 1));
  g.setAttribute('aS', new THREE.BufferAttribute(sAt, 1));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aHue', new THREE.BufferAttribute(hue, 1));
  g.setAttribute('aW', new THREE.BufferAttribute(wid, 1));
  g.setAttribute('aPerp', new THREE.BufferAttribute(perp, 2));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aBirth; attribute float aS; attribute float aSide; attribute float aHue; attribute float aW; attribute vec2 aPerp;
      uniform vec3 uCam; uniform float uPx;
      varying float vBirth; varying float vS; varying float vSide; varying float vHue; varying float vW; varying vec3 vWp;
      void main() {
        vBirth = aBirth; vS = aS; vSide = aSide; vHue = aHue; vW = aW;
        vec4 w = modelMatrix * vec4(position, 1.0);
        float d = length(uCam - w.xyz);
        float hw = max(aW * 3.0, 3.2 * d / uPx); // 멀리서도 두 픽셀은 넘게
        w.xz += aPerp * aSide * hw;
        vWp = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam;
      varying float vBirth; varying float vS; varying float vSide; varying float vHue; varying float vW; varying vec3 vWp;
      void main() {
        float age = uTime - vBirth;
        if (age < 0.0) discard;
        float x = vSide; // -1..1 across (넓이의 3배)
        float core = exp(-x * x * 40.0);
        float halo = exp(-x * x * 6.0) * 0.22;
        vec3 c = mix(vec3(1.0, 0.62, 0.26), vec3(0.5, 0.72, 1.0), vHue);
        float flow = 0.65 + 0.35 * sin(vS * 5.0 - uTime * 2.6);
        float head = exp(-age * 2.5) * 1.3;
        float fade = 0.5 + 0.5 * exp(-age * 0.12);
        float a = (core * 1.9 + halo * 1.4) * (flow * fade + head) * smoothstep(0.0, 0.08, age);
        float dist = length(uCam - vWp);
        a *= 0.9 / (1.0 + dist * 0.01);
        a *= clamp(vW / 0.02, 0.45, 1.0);
        gl_FragColor = vec4(c * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  scene.add(mesh);
}
riverMesh(0.004, ABOVE);
riverMesh(-0.004, BELOW);

// 물 위를 떠도는 작은 빛 (반딧불 대신, 물길 위의 안개 빛)
{
  const n = 340;
  const rr = rng(5);
  const pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rr() * 6.283;
    const d = 3 + Math.pow(rr(), 0.6) * 16;
    const side = i % 2 ? 1 : -1;
    pos.set([Math.cos(a) * d, side * (0.1 + rr() * 3.5), Math.sin(a) * d], i * 3);
    ph[i] = rr() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  addBoth(new THREE.Points(g, pointsMaterial(/* glsl */ `
    attribute float aPh;
    uniform float uTime; uniform float uPx; uniform float uSide;
    varying float vA; varying vec3 vC;
    void main() {
      vec3 p = position;
      p.x += 0.35 * sin(uTime * 0.21 + aPh);
      p.z += 0.35 * cos(uTime * 0.17 + aPh * 1.3);
      p.y += 0.12 * sin(uTime * 0.5 + aPh * 2.0);
      vA = (0.25 + 0.25 * sin(uTime * 1.3 + aPh * 5.0)) * smoothstep(2.0, 8.0, uTime);
      vA *= step(0.0, p.y * uSide);
      vC = p.y > 0.0 ? vec3(1.0, 0.8, 0.55) : vec3(0.65, 0.8, 1.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = 0.05 * uPx / -mv.z + 1.0;
      gl_Position = projectionMatrix * mv;
    }`)));
}

// ---------- 수면: 저편으로 난 창 ----------
const other = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const MAXR = 40;
const ripples = crossings.map((c) => ({ x: c.x, z: c.z, t: c.t, amp: 0.7 }));
const camCross = [];
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600, 1, 1).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      tOther: { value: other.texture },
      uRes: { value: new THREE.Vector2(W, H) },
      uRip: { value: Array.from({ length: MAXR }, () => new THREE.Vector4(0, 0, -100, 0)) },
      uWheel: { value: 0 },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon;
      uniform sampler2D tOther; uniform vec2 uRes;
      uniform vec4 uRip[${MAXR}];
      uniform float uWheel;
      varying vec3 vW;
      ${SKY}
      float height(vec2 p) {
        float h = 0.010 * (vnoise(p * 0.9 + vec2(uTime * 0.12, -uTime * 0.07)) - 0.5);
        h += 0.005 * (vnoise(p * 2.3 - vec2(uTime * 0.2, uTime * 0.11)) - 0.5);
        // 물레가 물을 휘젓는 자리: 두 물레가 수면을 가르는 곳
        float wx = ${Math.sqrt(R * R - C * C).toFixed(3)};
        for (int s = 0; s < 2; s++) {
          vec2 q = p - vec2(s == 0 ? wx : -wx, 0.0);
          float d = length(q * vec2(1.0, 0.8));
          h += uWheel * 0.02 * exp(-d * 1.6) * sin(d * 16.0 - uTime * 7.0) / (1.0 + d * 2.0);
        }
        for (int i = 0; i < ${MAXR}; i++) {
          vec4 r = uRip[i];
          float age = uTime - r.z;
          if (age <= 0.0 || age > 8.0) continue;
          float d = length(p - r.xy);
          float x = d - age * 1.15;
          float env = exp(-x * x * 3.5) * exp(-age * 0.45) / (1.0 + d * 0.8);
          h += r.w * 0.05 * env * sin(x * 13.0);
          float x2 = d - age * 0.7;
          h += r.w * 0.025 * exp(-x2 * x2 * 5.0) * exp(-age * 0.55) / (1.0 + d) * sin(x2 * 19.0);
        }
        return h;
      }
      void main() {
        vec2 p = vW.xz;
        float dist = length(uCam - vW);
        float e = 0.01 + dist * 0.004;
        float h0 = height(p);
        float hx = (height(p + vec2(e, 0.0)) - h0) / e;
        float hz = (height(p + vec2(0.0, e)) - h0) / e;
        float side = uCam.y >= 0.0 ? 1.0 : -1.0;
        vec3 n = normalize(vec3(-hx, 1.0, -hz)) * side;
        vec3 v = normalize(uCam - vW);
        vec2 uv = gl_FragCoord.xy / uRes;
        vec2 off = vec2(hx, hz) * 0.035 * smoothstep(0.3, 3.0, dist) / (1.0 + dist * 0.06);
        vec3 there = texture2D(tOther, uv + off).rgb * vec3(0.8, 0.86, 0.96);
        vec3 r = reflect(-v, n);
        vec3 m = vec3(uMoon.x, abs(uMoon.y), uMoon.z);
        float spec = pow(max(dot(r, m), 0.0), 900.0);
        float glit = pow(max(dot(r, m), 0.0), 60.0) * smoothstep(0.004, 0.03, length(vec2(hx, hz)));
        float fres = pow(1.0 - abs(dot(n, v)), 5.0);
        vec3 col = there + vec3(1.0, 0.95, 0.85) * (spec * 0.35 + glit * 0.22);
        col += vec3(0.015, 0.02, 0.03) * fres;
        col += vec3(0.5, 0.6, 0.75) * smoothstep(0.02, 0.12, length(vec2(hx, hz))) * 0.1 / (1.0 + dist * 0.15);
        col = mix(col, skyColor(normalize(vec3(-v.x, 0.001, -v.z)), uMoon, uTime), smoothstep(50.0, 220.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
);
water.frustumCulled = false;
scene.add(water);

// ---------- 카메라 길 ----------
// [시각, 자리, 바라보는 곳, 화각]
const KEYS = [
  [0.0, [-2.2, 0.32, 12.5], [0.0, 6.0, 0], 34],
  [2.4, [-1.9, 0.38, 11.6], [0.0, 5.6, 0], 34],
  [4.6, [-1.4, 0.45, 10.4], [0.1, 2.5, 0], 34],
  [8.5, [1.8, 0.9, 8.6], [1.6, 1.2, 0], 38],
  [13.5, [6.8, 1.5, 6.4], [2.2, 0.6, 0], 40],
  [19.0, [10.5, 5.5, 1.5], [2.0, 0.0, 0], 42],
  [24.0, [6.5, 2.6, -6.0], [1.6, 0.9, 0], 42],
  [28.0, [5.8, 1.5, -4.4], [2.6, 0.4, 0], 44],
  [30.5, [5.0, 0.4, -2.6], [2.4, -0.6, 0.0], 46],
  [32.2, [4.5, -0.5, -1.6], [1.2, -2.2, 0.2], 48],
  [36.0, [5.5, -1.6, 4.2], [0.6, -1.4, 0], 46],
  [40.5, [-2.5, -2.8, 6.4], [0.4, -1.4, 0], 44],
  [44.5, [-5.8, -1.0, 4.4], [0, -0.2, 0], 42],
  [46.4, [-6.4, -0.25, 4.8], [0, 0.6, 0], 40],
  [48.5, [-7.0, 0.8, 6.0], [0.5, 1.6, 0], 40],
  [52.5, [-3.0, 0.6, 15.5], [0, 0.3, 0], 32],
  [55.5, [0.0, 0.3, 15.8], [0, 0.0, 0], 30],
  [60.5, [0.0, 0.28, 11.2], [0, 0.0, 0], 30],
  [64.0, [0.0, 0.27, 11.0], [0, 0.0, 0], 30],
];
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function camRaw(t) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++;
  const k0 = KEYS[Math.max(0, i - 1)], k1 = KEYS[i], k2 = KEYS[i + 1], k3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const u = clamp01((t - k1[0]) / (k2[0] - k1[0]));
  const pos = [0, 1, 2].map((a) => catmull(k0[1][a], k1[1][a], k2[1][a], k3[1][a], u));
  const tgt = [0, 1, 2].map((a) => catmull(k0[2][a], k1[2][a], k2[2][a], k3[2][a], u));
  return { pos: V(...pos), tgt: V(...tgt), fov: k1[3] + (k2[3] - k1[3]) * ease(u) };
}
{
  let prev = camRaw(0).pos.y;
  for (let t = 0.01; t <= DURATION; t += 0.01) {
    const p = camRaw(t).pos;
    if (Math.sign(p.y) !== Math.sign(prev)) {
      ripples.push({ x: p.x, z: p.z, t, amp: 2.0 });
      camCross.push(t);
      events.push({ t, kind: p.y < 0 ? 'dive' : 'surface' });
    }
    prev = p.y;
  }
}
function cameraAt(t) {
  const c = camRaw(t);
  // 저편에 들어가면 시선 축을 따라 반 바퀴: 저편 물레가 똑바로 선다
  const [d, s] = camCross;
  let roll = Math.PI * (ease(clamp01((t - d + 0.3) / 3.0)) - ease(clamp01((t - s + 1.4) / 2.8)));
  // 끝: 물레와 그 거울이 이룬 8 이 옆으로 누워 ∞ 가 된다
  roll += (Math.PI / 2) * ease(clamp01((t - 55.0) / 5.8));
  return { ...c, roll };
}
ripples.sort((a, b) => a.t - b.t);
events.push({ t: 61.0, kind: 'end' });
events.sort((a, b) => a.t - b.t);

// ---------- 후처리 ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.75, 0.55, 0.62);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFade: { value: 1 }, uTime: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: W / H } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uFade; uniform float uTime; uniform float uFlash; uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float k = dot(c, c);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv - c * k * 0.006).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv + c * k * 0.006).b;
      col = max(col, 0.0);
      col = col / (1.0 + col * 0.18);
      col = pow(col, vec3(0.96));
      vec2 vc = c * vec2(uAspect, 1.0);
      col *= 1.0 - smoothstep(0.35, 1.05, length(vc)) * 0.6;
      col += vec3(0.75, 0.85, 1.0) * uFlash;
      float g = fract(sin(dot(vUv * vec2(1920.0, 1080.0) + floor(uTime * 30.0) * 17.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += g * 0.01;
      gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);
    }`,
});
composer.addPass(grade);

// ---------- 그리기 ----------
const ripU = water.material.uniforms.uRip.value;
const litCount = (t) => [1, -1].reduce((s, side) => s + lit[side].filter((x) => x <= t).length, 0);
function renderAt(t) {
  shared.uTime.value = t;
  const a = angleAt(t);
  // 이편: 회전 -a (φ 가 시계 방향으로 늘도록). 저편은 거울이므로 같은 회전을 거울에 비춘다.
  wheelA.rotation.z = -a;
  wheelB.rotation.z = -a;
  pools[1].uniforms.uA.value = a;
  pools[-1].uniforms.uA.value = a;
  // 칸의 빛이 물레를 비춘다
  for (const [side, off] of [[1, 0], [-1, N]]) {
    for (let k = 0; k < N; k++) {
      const on = lit[side][k] <= t ? Math.min(1, (t - lit[side][k]) * 2) : 0;
      const p = bucketPos(k, t, side);
      lightU[off + k].set(p.x, p.y, p.z, on * 0.55);
    }
  }
  const glow = clamp01(litCount(t) / 18);
  goldMat.uniforms.uGlow.value = 0.25 * glow;
  silverMat.uniforms.uGlow.value = 0.25 * glow;
  water.material.uniforms.uWheel.value = clamp01(omega(t) / 0.5);

  const c = cameraAt(t);
  camera.position.copy(c.pos);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.lookAt(c.tgt);
  camera.rotateZ(c.roll);
  camera.updateMatrixWorld();
  shared.uCam.value.copy(camera.position);

  const live = ripples.filter((r) => t - r.t > -0.05 && t - r.t < 8).slice(-MAXR);
  for (let i = 0; i < MAXR; i++) {
    const r = live[i];
    if (r) ripU[i].set(r.x, r.z, r.t, r.amp);
    else ripU[i].set(0, 0, -100, 0);
  }
  const mine = camera.position.y >= 0 ? ABOVE : BELOW;
  const theirs = mine === ABOVE ? BELOW : ABOVE;
  camera.layers.set(theirs);
  shared.uSide.value = theirs === ABOVE ? 1 : -1;
  water.visible = false;
  renderer.setRenderTarget(other);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  water.visible = true;
  camera.layers.set(0);
  camera.layers.enable(mine);
  shared.uSide.value = mine === ABOVE ? 1 : -1;
  const fadeIn = Math.min(1, t / 2.5);
  const fadeOut = 1 - clamp01((t - 62.0) / 2.0);
  grade.uniforms.uFade.value = ease(fadeIn) * ease(fadeOut);
  grade.uniforms.uTime.value = t;
  let flash = 0;
  for (const x of camCross) flash += 0.1 * Math.exp(-Math.abs(t - x) * 12);
  grade.uniforms.uFlash.value = flash;
  composer.render();
}

window.FILM = { renderAt, DURATION, events, W, H };
const t0 = params.get('t');
if (t0 != null) {
  renderAt(Number(t0));
} else if (params.get('play') != null) {
  const start = performance.now();
  const loop = () => {
    renderAt(((performance.now() - start) / 1000) % DURATION);
    requestAnimationFrame(loop);
  };
  loop();
}
window.FILM_READY = true;
