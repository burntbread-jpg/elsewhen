// 가지 않은 길.
//
// 검은 호수에 빛 한 방울이 떨어지고, 그 자리에서 금빛 실 하나가 솟는다. 지금 사는 삶이다.
// 실은 오르다 갈라진다. 고르지 않은 쪽 가지는 꺾여 물에 떨어지고,
// 떨어진 자리에서 물속으로, 거울 저편으로 은빛 숲이 되어 자란다. 가지 않은 길은 모두 저기서 자란다.
// 카메라는 수면을 뚫고 거울 저편으로 들어가 세상이 뒤집히는 것을 보고, 다시 돌아 나온다.
// 끝에 모든 가지 끝이 씨앗을 놓아 별이 된다.
//
// 시간은 프레임 번호로만 흐른다. renderAt(t) 가 어떤 t 든 같은 그림을 그린다.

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

// ---------- 난수 ----------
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
const R = rng(20261206);

// ---------- 무대 ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, W / H, 0.02, 400);
const ABOVE = 1;
const BELOW = 2;

const MOON = new THREE.Vector3(-0.42, 0.16, -0.89).normalize();
const shared = {
  uTime: { value: 0 },
  uMoon: { value: MOON },
  uCam: { value: new THREE.Vector3() },
  uSeed: { value: 0 },
  uSide: { value: 1 }, // 지금 그리는 쪽 (+1 위, -1 아래) // 씨앗이 풀려나는 정도 0..1
};

// ---------- 하늘 (위아래 같은 하늘: 수면을 축으로 접혀 있다) ----------
const SKY = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  float starLayer(vec3 d, float scale, float keep, float t) {
    vec2 sp = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * scale;
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5 - (vec2(h21(cell + 3.1), h21(cell + 7.7)) - 0.5) * 0.7;
    float r = h21(cell);
    float tw = 0.7 + 0.3 * sin(t * (0.5 + r * 2.0) + r * 61.0);
    return step(keep, r) * exp(-dot(f, f) * 110.0) * tw * (0.35 + 0.65 * fract(r * 13.7));
  }
  vec3 skyColor(vec3 d, vec3 moon, float t) {
    d.y = abs(d.y);
    vec3 m = moon;
    float h = d.y;
    vec3 zen = vec3(0.004, 0.006, 0.016);
    vec3 hor = vec3(0.028, 0.036, 0.062);
    vec3 col = mix(hor, zen, pow(clamp(h, 0.0, 1.0), 0.45));
    // 은하수: 기울어진 띠
    vec3 bandN = normalize(vec3(0.35, 0.55, -0.75));
    float band = exp(-pow(dot(d, bandN) / 0.2, 2.0));
    vec2 bp = vec2(atan(d.z, d.x) * 3.0, d.y * 5.0);
    float dust = fbm(bp * 1.6) ;
    col += band * (vec3(0.05, 0.055, 0.08) * dust + vec3(0.02, 0.018, 0.03)) * (0.4 + 0.8 * smoothstep(0.35, 0.8, dust));
    col -= band * 0.03 * smoothstep(0.55, 0.75, fbm(bp * 3.1 + 4.0));
    float s = starLayer(d, 140.0, 0.82, t) * 1.2 + starLayer(d, 320.0, 0.9, t) * 0.7 + starLayer(d, 60.0, 0.97, t) * 2.4;
    s *= 0.4 + 1.4 * band + smoothstep(0.0, 0.25, h);
    col += vec3(0.85, 0.9, 1.0) * s;
    // 달과 22도 달무리
    float c = dot(d, m);
    float ang = acos(clamp(c, -1.0, 1.0));
    float disc = smoothstep(0.0172, 0.0158, ang);
    vec3 tang = normalize(cross(m, vec3(0.0, 1.0, 0.0)));
    vec3 bit = cross(tang, m);
    vec2 mp = vec2(dot(d, tang), dot(d, bit)) / 0.0165;
    float mare = fbm(mp * 1.8 + 3.0);
    col += disc * vec3(1.0, 0.97, 0.9) * (1.15 - 0.45 * smoothstep(0.45, 0.7, mare));
    col += vec3(0.55, 0.6, 0.75) * exp(-ang * 22.0) * 0.12 + vec3(0.25, 0.3, 0.4) * exp(-ang * 4.0) * 0.035;
    // 수평선의 엷은 안개
    col += vec3(0.04, 0.05, 0.075) * exp(-h * 18.0);
    return col;
  }
`;

const skyMat = new THREE.ShaderMaterial({
  uniforms: shared,
  side: THREE.BackSide,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform vec3 uMoon;
    varying vec3 vDir;
    ${SKY}
    void main() { gl_FragColor = vec4(skyColor(normalize(vDir), uMoon, uTime), 1.0); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 96, 48), skyMat);
sky.layers.set(ABOVE);
sky.layers.enable(BELOW);
sky.frustumCulled = false;
scene.add(sky);

// ---------- 가지 ----------
// 한 가지 = 2차 베지어 곡선 위의 관. 정점마다 자라나는 시각(aBirth)과 사라지는 시각(aDeath)을 갖는다.

const segs = { gold: [], silver: [] };
const sparks = []; // 갈림목의 불꽃 { p, t, kind, size }
const drops = []; // 떨어지는 빛 방울 { p, t0, t1, kind }
const ripples = []; // 물결 { x, z, t, amp }
const tips = []; // 씨앗이 될 가지 끝 { p, t, kind }
const events = []; // 소리를 붙일 자리 { t, kind, x }

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpQ = new THREE.Quaternion();

/** dir 을 dir 에 수직인 축 하나로 ang 만큼 돌린다. spin 은 축을 고르는 각. */
function turn(dir, ang, spin) {
  const a = Math.abs(dir.y) < 0.95 ? V(0, 1, 0) : V(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, a).normalize();
  const v = new THREE.Vector3().crossVectors(dir, u).normalize();
  const axis = u.multiplyScalar(Math.cos(spin)).add(v.multiplyScalar(Math.sin(spin))).normalize();
  tmpQ.setFromAxisAngle(axis, ang);
  return dir.clone().applyQuaternion(tmpQ).normalize();
}

function addSeg(list, s) {
  list.push(s);
  return s;
}

// 금빛 길: 물에서 솟아 아홉 번 갈라진다. 갈라질 때마다 고르지 않은 쪽은 짧게 돋았다 꺾여 떨어진다.
const G_ = 5.2; // 빛 방울의 중력
const RISE = 3.0;
{
  let p = V(0, 0, 0);
  let dir = V(0, 1, 0);
  let t = RISE;
  let path = 0;
  let r = 0.05;
  const FORKS = 9;
  for (let k = 0; k <= FORKS; k++) {
    const L = k === 0 ? 1.25 : 0.95 - k * 0.035;
    const lean = turn(dir, 0.08 + R() * 0.12, R() * 6.283);
    lean.x -= p.x * 0.35;
    lean.z -= p.z * 0.35;
    lean.y = Math.max(lean.y, 0.72);
    lean.normalize();
    const p1 = p.clone().addScaledVector(lean, L);
    const c = p.clone().addScaledVector(dir, L * 0.5);
    const dur = k === 0 ? 2.2 : 1.55 - k * 0.035;
    const r1 = r * 0.9;
    addSeg(segs.gold, { p0: p.clone(), c, p1: p1.clone(), r0: r, r1, t0: t, dur, path0: path, path1: path + L, death: 1e9, kind: 0 });
    path += L;
    t += dur;
    r = r1;
    const endDir = p1.clone().sub(c).normalize();
    if (k === FORKS) {
      tips.push({ p: p1.clone(), t, kind: 0 });
      sparks.push({ p: p1.clone(), t, kind: 0, size: 1.6 });
      break;
    }
    // 갈림목
    sparks.push({ p: p1.clone(), t, kind: 0, size: 1.0 });
    events.push({ t, kind: 'fork', x: p1.x });
    const side = R() * 6.283;
    const stubDir = turn(endDir, 0.62 + R() * 0.2, side);
    stubDir.y = Math.max(stubDir.y, 0.15);
    stubDir.normalize();
    const stubEnd = p1.clone().addScaledVector(stubDir, 0.5);
    const snap = t + 0.75;
    addSeg(segs.gold, { p0: p1.clone(), c: p1.clone().addScaledVector(stubDir, 0.25), p1: stubEnd, r0: r * 0.85, r1: r * 0.5, t0: t, dur: 0.45, path0: path, path1: path + 0.5, death: snap, kind: 0 });
    // 꺾인 가지는 빛 방울이 되어 떨어진다.
    const fall = Math.sqrt((2 * stubEnd.y) / G_);
    drops.push({ p: stubEnd.clone(), t0: snap, t1: snap + fall, kind: 1 });
    sparks.push({ p: stubEnd.clone(), t: snap, kind: 0, size: 1.3 });
    events.push({ t: snap, kind: 'snap', x: stubEnd.x });
    const hit = snap + fall;
    ripples.push({ x: stubEnd.x, z: stubEnd.z, t: hit, amp: 1.0 });
    events.push({ t: hit, kind: 'drop', x: stubEnd.x });
    // 거울 저편에서 고르지 않은 길이 자란다: 꺾인 가지를 수면에 비춘 방향으로.
    const mirror = V(stubDir.x, -stubDir.y, stubDir.z);
    growSilver(V(stubEnd.x, -0.001, stubEnd.z), mirror, hit + 0.1, 0, 6, 1.5 + k * 0.03, 0.02, k * 101);
    dir = turn(endDir, 0.12, side + Math.PI); // 고른 길은 반대쪽으로 조금 휜다
    dir.y = Math.max(dir.y, 0.7);
    dir.normalize();
    p = p1;
  }
}

/**
 * 은빛 숲: 가지 하나는 여러 마디의 부드러운 곡선이고, 끝에서 Y 자로 갈라진다. 아래가 저편의 위다.
 */
function growSilver(p0, dir, t0, depth, maxDepth, L, r, salt) {
  const rr = rng(9000 + salt * 7 + depth * 131 + Math.floor((p0.x + 50) * 1000) + Math.floor((p0.z + 50) * 37));
  const pieces = depth < 2 ? 4 : 3;
  let p = p0.clone();
  let d = dir.clone();
  let t = t0;
  let rad = r;
  const curl = (rr() - 0.5) * 0.5;
  const spin0 = rr() * 6.283;
  for (let k = 0; k < pieces; k++) {
    const len = (L / pieces) * (0.85 + rr() * 0.3);
    // 천천히 휘면서 저편의 하늘(아래)로 끌린다
    let nd = turn(d, 0.12 + Math.abs(curl) * 0.3, spin0 + k * curl * 4);
    nd.y -= 0.18;
    nd.normalize();
    if (nd.y > -0.18) {
      nd.y = -0.18;
      nd.normalize();
    }
    const c = p.clone().addScaledVector(d, len * 0.5);
    const p1 = c.clone().addScaledVector(nd, len * 0.5);
    if (c.y > -0.01) c.y = -0.01;
    if (p1.y > -0.03) p1.y = -0.03;
    const dur = (0.7 * Math.pow(0.84, depth) * len) / Math.max(L / pieces, 0.01) / pieces * 1.6;
    const r1 = Math.max(0.0038, rad * 0.93);
    addSeg(segs.silver, { p0: p.clone(), c, p1, r0: rad, r1, t0: t, dur, path0: depth + k / pieces, path1: depth + (k + 1) / pieces, death: 1e9, kind: 1, depth });
    t += dur;
    rad = r1;
    d = p1.clone().sub(c).normalize();
    p = p1;
  }
  if (depth >= maxDepth) {
    tips.push({ p: p.clone(), t, kind: 1 });
    return;
  }
  sparks.push({ p: p.clone(), t, kind: 1, size: 0.8 * Math.pow(0.8, depth) + 0.15 });
  const spin = rr() * 6.283;
  const spread = 0.32 + rr() * 0.16;
  for (let s2 = 0; s2 < 2; s2++) {
    const nd = turn(d, spread * (s2 ? 1 : 0.8), spin + s2 * Math.PI);
    growSilver(p, nd, t, depth + 1, maxDepth, L * 0.8, rad * 0.82, salt + s2 * 17 + 3);
  }
}

// 여는 방울
drops.push({ p: V(0, 9, 0), t0: 0.9, t1: 0.9 + Math.sqrt((2 * 9) / G_), kind: 0 });
ripples.push({ x: 0, z: 0, t: drops[drops.length - 1].t1, amp: 1.4 });
events.push({ t: drops[drops.length - 1].t1, kind: 'first', x: 0 });

// ---------- 가지를 관으로 ----------
function tubeMesh(list, layer, color, glow) {
  let verts = 0;
  let idx = 0;
  const RS = 6;
  const plan = list.map((s) => {
    const L = s.p0.distanceTo(s.p1);
    const n = Math.min(14, 3 + Math.ceil(L * 9));
    verts += (n + 1) * RS;
    idx += n * RS * 6;
    return n;
  });
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  const birth = new Float32Array(verts);
  const death = new Float32Array(verts);
  const path = new Float32Array(verts);
  const thick = new Float32Array(verts);
  const index = new Uint32Array(idx);
  let v = 0;
  let t = 0;
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N1 = new THREE.Vector3();
  const N2 = new THREE.Vector3();
  list.forEach((s, si) => {
    const n = plan[si];
    const start = v;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const a = (1 - u) * (1 - u);
      const b = 2 * (1 - u) * u;
      const c = u * u;
      P.set(0, 0, 0).addScaledVector(s.p0, a).addScaledVector(s.c, b).addScaledVector(s.p1, c);
      T.copy(s.c).sub(s.p0).multiplyScalar(2 * (1 - u)).addScaledVector(s.p1.clone().sub(s.c), 2 * u).normalize();
      N1.crossVectors(T, Math.abs(T.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
      N2.crossVectors(T, N1);
      const r = s.r0 + (s.r1 - s.r0) * u;
      for (let q = 0; q < RS; q++) {
        const ang = (q / RS) * Math.PI * 2;
        const cx = Math.cos(ang);
        const sy = Math.sin(ang);
        const nx = N1.x * cx + N2.x * sy;
        const ny = N1.y * cx + N2.y * sy;
        const nz = N1.z * cx + N2.z * sy;
        pos[v * 3] = P.x + nx * r;
        pos[v * 3 + 1] = P.y + ny * r;
        pos[v * 3 + 2] = P.z + nz * r;
        nor[v * 3] = nx;
        nor[v * 3 + 1] = ny;
        nor[v * 3 + 2] = nz;
        birth[v] = s.t0 + s.dur * u;
        death[v] = s.death;
        path[v] = s.path0 + (s.path1 - s.path0) * u;
        thick[v] = r;
        if (k < n) {
          const a0 = start + k * RS + q;
          const b0 = start + k * RS + ((q + 1) % RS);
          index[t++] = a0; index[t++] = a0 + RS; index[t++] = b0;
          index[t++] = b0; index[t++] = a0 + RS; index[t++] = b0 + RS;
        }
        v++;
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aBirth', new THREE.BufferAttribute(birth, 1));
  g.setAttribute('aDeath', new THREE.BufferAttribute(death, 1));
  g.setAttribute('aPath', new THREE.BufferAttribute(path, 1));
  g.setAttribute('aThick', new THREE.BufferAttribute(thick, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, uColor: { value: color }, uGlow: { value: glow } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aBirth; attribute float aDeath; attribute float aPath; attribute float aThick;
      uniform float uTime;
      varying vec3 vN; varying vec3 vW; varying float vBirth; varying float vDeath; varying float vPath; varying float vThick;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        // 아직 자라지 않은 부분은 자라는 끝으로 모인다
        vW = w.xyz;
        vBirth = aBirth; vDeath = aDeath; vPath = aPath; vThick = aThick;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon; uniform vec3 uColor; uniform float uGlow; uniform float uSeed;
      varying vec3 vN; varying vec3 vW; varying float vBirth; varying float vDeath; varying float vPath; varying float vThick;
      void main() {
        if (uTime < vBirth) discard;
        float gone = uTime - vDeath;
        if (gone > 0.0) discard;
        vec3 n = normalize(vN);
        vec3 v = normalize(uCam - vW);
        float facing = abs(dot(n, v));
        float rim = pow(1.0 - facing, 2.2);
        float core = pow(facing, 1.5);
        float age = uTime - vBirth;
        // 자라는 끝의 흰 불꽃
        float tip = exp(-age * 7.0) * 2.2;
        // 뿌리에서 끝으로 흘러가는 빛
        float flow = pow(0.5 + 0.5 * sin(vPath * 5.0 - uTime * 2.4), 6.0) * 0.55;
        float lit = 0.45 + 0.55 * max(dot(n, uMoon), 0.0);
        vec3 col = uColor * (core * 0.9 * lit + rim * 0.6 + flow) * uGlow;
        col += mix(uColor, vec3(1.0), 0.6) * tip;
        // 씨앗을 놓은 뒤 가지는 천천히 어두워진다
        col *= 1.0 - 0.35 * uSeed;
        float fog = 1.0 - exp(-max(length(uCam - vW) - 18.0, 0.0) * 0.035);
        col = mix(col, vec3(0.03, 0.04, 0.065), fog);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

tubeMesh(segs.gold, ABOVE, new THREE.Color(1.0, 0.64, 0.26), 1.45);
tubeMesh(segs.silver, BELOW, new THREE.Color(0.5, 0.72, 1.0), 0.95);

// 금빛 길을 감는 두 가닥: 한 삶을 꼰 실
{
  const strands = [];
  for (const s of segs.gold) {
    if (s.death < 1e8) continue;
    strands.push(s);
  }
  const helix = [];
  const STEPS = 18;
  for (let h = 0; h < 2; h++) {
    for (const s of strands) {
      for (let k = 0; k < STEPS; k++) {
        const u0 = k / STEPS;
        const u1 = (k + 1) / STEPS;
        const at = (u) => {
          const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
          return V(0, 0, 0).addScaledVector(s.p0, a).addScaledVector(s.c, b).addScaledVector(s.p1, c);
        };
        const off = (u) => {
          const path = s.path0 + (s.path1 - s.path0) * u;
          const ang = path * 7.0 + h * Math.PI;
          const rad = 0.1 * (1 - path / 14);
          return V(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
        };
        const a = at(u0).add(off(u0));
        const b = at(u1).add(off(u1));
        helix.push({ p0: a, c: a.clone().lerp(b, 0.5), p1: b, r0: 0.008, r1: 0.008, t0: s.t0 + s.dur * u0 + 0.12, dur: s.dur / STEPS, path0: 0, path1: 0, death: 1e9, kind: 0 });
      }
    }
  }
  tubeMesh(helix, ABOVE, new THREE.Color(1.0, 0.85, 0.6), 0.9);
}

// ---------- 빛점들: 갈림목 불꽃, 떨어지는 방울, 씨앗, 반딧불 ----------
function pointsMaterial(vertex, fragmentColor) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uPx: { value: H / (2 * Math.tan((38 * Math.PI) / 360)) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vC;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = (exp(-r * r * 6.0) + 0.35 * exp(-r * 18.0)) * vA;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vC * a, a);
      }`,
  });
}

function sparkPoints(list, layer) {
  const pos = new Float32Array(list.length * 3);
  const t = new Float32Array(list.length);
  const size = new Float32Array(list.length);
  const kind = new Float32Array(list.length);
  list.forEach((s, i) => {
    pos.set([s.p.x, s.p.y, s.p.z], i * 3);
    t[i] = s.t;
    size[i] = s.size;
    kind[i] = s.kind;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const m = pointsMaterial(/* glsl */ `
    attribute float aT; attribute float aSize; attribute float aKind;
    uniform float uTime; uniform float uPx; uniform float uSeed;
    varying float vA; varying vec3 vC;
    void main() {
      float age = uTime - aT;
      float on = step(0.0, age);
      float flash = exp(-age * 2.2) * 3.5;
      vA = on * (flash + 0.32 + 0.12 * sin(uTime * 2.0 + aT * 7.0)) * (1.0 - 0.6 * uSeed);
      vC = aKind < 0.5 ? vec3(1.0, 0.72, 0.36) : vec3(0.6, 0.8, 1.0);
      vC = mix(vC, vec3(1.0), clamp(flash * 0.25, 0.0, 0.8));
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = on * aSize * (0.07 + 0.16 * exp(-age * 1.5)) * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`);
  const p = new THREE.Points(g, m);
  p.layers.set(layer);
  p.frustumCulled = false;
  scene.add(p);
}
sparkPoints(sparks.filter((s) => s.kind === 0), ABOVE);
sparkPoints(sparks.filter((s) => s.kind === 1), BELOW);

// 떨어지는 방울: 꼬리를 끌며 떨어진다 (한 방울을 여러 점으로)
{
  const TAIL = 22;
  const n = drops.length * TAIL;
  const pos = new Float32Array(n * 3);
  const t0 = new Float32Array(n);
  const t1 = new Float32Array(n);
  const lag = new Float32Array(n);
  const kind = new Float32Array(n);
  drops.forEach((d, i) => {
    for (let k = 0; k < TAIL; k++) {
      const j = i * TAIL + k;
      pos.set([d.p.x, d.p.y, d.p.z], j * 3);
      t0[j] = d.t0;
      t1[j] = d.t1;
      lag[j] = k * 0.012;
      kind[j] = d.kind;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT0', new THREE.BufferAttribute(t0, 1));
  g.setAttribute('aT1', new THREE.BufferAttribute(t1, 1));
  g.setAttribute('aLag', new THREE.BufferAttribute(lag, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const m = pointsMaterial(/* glsl */ `
    attribute float aT0; attribute float aT1; attribute float aLag; attribute float aKind;
    uniform float uTime; uniform float uPx;
    varying float vA; varying vec3 vC;
    void main() {
      float t = uTime - aLag;
      float s = clamp(t - aT0, 0.0, aT1 - aT0);
      vec3 p = position;
      p.y -= 0.5 * ${G_.toFixed(2)} * s * s;
      float on = step(aT0, t) * step(t, aT1) * step(0.0, p.y);
      vA = on * max(1.0 - aLag * 38.0, 0.0) * 1.8;
      vC = aKind < 0.5 ? vec3(1.0, 0.95, 0.85) : vec3(1.0, 0.75, 0.42);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = on * (aKind < 0.5 ? 0.2 : 0.17) * max(1.0 - aLag * 30.0, 0.15) * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`);
  const pts = new THREE.Points(g, m);
  pts.layers.set(ABOVE);
  pts.frustumCulled = false;
  scene.add(pts);
}

// 씨앗: 끝이 놓아 준 빛이 하늘(저편은 아래)로 올라 별이 된다.
const SEED_T = 49.5;
{
  const PER = 6;
  const n = tips.length * PER;
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  const delay = new Float32Array(n);
  const kind = new Float32Array(n);
  const rr = rng(77);
  tips.forEach((tp, i) => {
    for (let k = 0; k < PER; k++) {
      const j = i * PER + k;
      pos.set([tp.p.x, tp.p.y, tp.p.z], j * 3);
      const up = 1; // 가지 않은 길의 빛도 물을 뚫고 하늘로 오른다
      const out = V(tp.p.x, 0, tp.p.z).normalize();
      vel.set([out.x * (0.2 + rr() * 0.5) + (rr() - 0.5) * 0.4, up * (0.5 + rr() * 1.3), out.z * (0.2 + rr() * 0.5) + (rr() - 0.5) * 0.4], j * 3);
      delay[j] = rr() * 3.5 + Math.abs(tp.p.y) * 0.08;
      kind[j] = tp.kind;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const vs = /* glsl */ `
    attribute vec3 aVel; attribute float aDelay; attribute float aKind;
    uniform float uTime; uniform float uPx; uniform float uSide;
    varying float vA; varying vec3 vC;
    void main() {
      float s = max(uTime - ${SEED_T.toFixed(2)} - aDelay, 0.0);
      float on = step(0.0001, s);
      vec3 p = position + aVel * (s + 0.25 * s * s);
      p.x += 0.18 * sin(s * 1.3 + aDelay * 9.0) * s;
      p.z += 0.18 * cos(s * 1.1 + aDelay * 7.0) * s;
      vA = on * min(s * 2.0, 1.0) * (0.6 + 0.4 * sin(uTime * 3.0 + aDelay * 40.0)) * 1.6 * (1.0 - 0.6 * smoothstep(6.0, 14.0, s));
      vA *= step(0.0, p.y * uSide);
      vC = aKind < 0.5 ? vec3(1.0, 0.8, 0.5) : vec3(0.7, 0.85, 1.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = on * 0.13 * uPx / -mv.z + on * 1.5;
      gl_Position = projectionMatrix * mv;
    }`;
  const up = new THREE.Points(g, pointsMaterial(vs));
  up.layers.set(ABOVE);
  up.layers.enable(BELOW);
  up.frustumCulled = false;
  scene.add(up);
}

// 반딧불: 수면 위아래로 천천히 떠돈다.
{
  const n = 260;
  const pos = new Float32Array(n * 3);
  const ph = new Float32Array(n);
  const rr = rng(5);
  for (let i = 0; i < n; i++) {
    const a = rr() * 6.283;
    const d = 1.5 + Math.pow(rr(), 0.7) * 9;
    const side = i % 2 ? 1 : -1;
    pos.set([Math.cos(a) * d, side * (0.15 + rr() * 4.5), Math.sin(a) * d], i * 3);
    ph[i] = rr() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const vs = /* glsl */ `
    attribute float aPh;
    uniform float uTime; uniform float uPx;
    varying float vA; varying vec3 vC;
    void main() {
      vec3 p = position;
      p.x += 0.35 * sin(uTime * 0.21 + aPh) + 0.12 * sin(uTime * 0.9 + aPh * 3.0);
      p.z += 0.35 * cos(uTime * 0.17 + aPh * 1.3);
      p.y += 0.2 * sin(uTime * 0.33 + aPh * 2.0);
      float blink = pow(0.5 + 0.5 * sin(uTime * (0.6 + fract(aPh) * 0.8) + aPh), 5.0);
      vA = blink * 0.9 * smoothstep(3.0, 7.0, uTime);
      vC = position.y > 0.0 ? vec3(1.0, 0.82, 0.5) : vec3(0.65, 0.85, 1.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = 0.05 * uPx / -mv.z + 1.0;
      gl_Position = projectionMatrix * mv;
    }`;
  for (const [layer, sign] of [[ABOVE, 1], [BELOW, -1]]) {
    const sub = new Float32Array(pos.length);
    let m = 0;
    const subPh = [];
    for (let i = 0; i < n; i++) {
      if (Math.sign(pos[i * 3 + 1]) !== sign) continue;
      sub.set(pos.subarray(i * 3, i * 3 + 3), m * 3);
      subPh.push(ph[i]);
      m++;
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(sub.slice(0, m * 3), 3));
    gg.setAttribute('aPh', new THREE.BufferAttribute(new Float32Array(subPh), 1));
    const p = new THREE.Points(gg, pointsMaterial(vs));
    p.layers.set(layer);
    p.frustumCulled = false;
    scene.add(p);
  }
}

// ---------- 수면: 저편으로 난 창 ----------
// 저편 세상을 같은 카메라로 따로 그려 두고, 수면은 그 그림을 물결만큼 일그러뜨려 보여 준다.
// 하늘은 위아래가 같으므로, 저편의 그림이 곧 거울에 비친 하늘이다.
// 다만 이 거울에는 고른 길이 비치지 않는다. 비치는 것은 가지 않은 길뿐이다.

const other = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const MAXR = 24;
const camCross = []; // 카메라가 수면을 뚫는 자리
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400, 1, 1).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      tOther: { value: other.texture },
      uRes: { value: new THREE.Vector2(W, H) },
      uRip: { value: Array.from({ length: MAXR }, () => new THREE.Vector4(0, 0, -100, 0)) },
      uCalm: { value: 1 },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon;
      uniform sampler2D tOther; uniform vec2 uRes;
      uniform vec4 uRip[${MAXR}];
      varying vec3 vW;
      ${SKY}
      uniform float uCalm;
      float height(vec2 p) {
        float h = 0.0;
        // 잔잔한 물: 멀수록 더 잔잔해 보이도록 거리로 줄인다 (줄무늬가 생기지 않게)
        float far = uCalm;
        h += far * 0.010 * (vnoise(p * 0.9 + vec2(uTime * 0.12, -uTime * 0.07)) - 0.5);
        h += far * 0.005 * (vnoise(p * 2.3 - vec2(uTime * 0.2, uTime * 0.11)) - 0.5);
        for (int i = 0; i < ${MAXR}; i++) {
          vec4 r = uRip[i];
          float age = uTime - r.z;
          if (age <= 0.0 || age > 9.0) continue;
          float d = length(p - r.xy);
          float front = age * 1.15;
          float x = d - front;
          float env = exp(-x * x * 3.5) * exp(-age * 0.42) / (1.0 + d * 0.8);
          h += r.w * 0.05 * env * sin(x * 13.0);
          // 뒤따르는 잔물결
          float x2 = d - front * 0.62;
          h += r.w * 0.025 * exp(-x2 * x2 * 5.0) * exp(-age * 0.55) / (1.0 + d) * sin(x2 * 19.0);
        }
        return h;
      }
      void main() {
        vec2 p = vW.xz;
        float e = 0.01 + length(uCam - vW) * 0.004;
        float h0 = height(p);
        float hx = (height(p + vec2(e, 0.0)) - h0) / e;
        float hz = (height(p + vec2(0.0, e)) - h0) / e;
        float side = uCam.y >= 0.0 ? 1.0 : -1.0;
        vec3 n = normalize(vec3(-hx, 1.0, -hz)) * side;
        vec3 v = normalize(uCam - vW);
        float dist = length(uCam - vW);
        // 저편의 그림을 물결만큼 민다
        vec2 uv = gl_FragCoord.xy / uRes;
        vec2 off = vec2(hx, hz) * 0.035 * smoothstep(0.3, 3.0, dist) / (1.0 + dist * 0.06);
        vec3 there = texture2D(tOther, uv + off).rgb;
        there *= vec3(0.82, 0.88, 0.97);
        // 수면이 받는 달빛
        vec3 r = reflect(-v, n);
        float spec = pow(max(dot(r, vec3(uMoon.x, abs(uMoon.y), uMoon.z)), 0.0), 900.0);
        float glit = pow(max(dot(r, vec3(uMoon.x, abs(uMoon.y), uMoon.z)), 0.0), 60.0) * smoothstep(0.004, 0.03, length(vec2(hx, hz)));
        float fres = pow(1.0 - abs(dot(n, v)), 5.0);
        vec3 col = there + vec3(1.0, 0.95, 0.85) * (spec * 0.4 + glit * 0.25);
        col += vec3(0.015, 0.02, 0.03) * fres;
        // 물결의 마루가 빛을 받는다
        col += vec3(0.5, 0.6, 0.75) * smoothstep(0.02, 0.12, length(vec2(hx, hz))) * 0.12 / (1.0 + dist * 0.15);
        // 아주 먼 물은 수평선 안개에 묻힌다
        col = mix(col, skyColor(normalize(vec3(-v.x, 0.001, -v.z)), uMoon, uTime), smoothstep(40.0, 160.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
);
water.frustumCulled = false;
scene.add(water); // 층 0

// ---------- 카메라 길 ----------
// [시각, 자리, 바라보는 곳, 위쪽(1 = 하늘, -1 = 저편의 하늘), 화각]
const KEYS = [
  [0.0, [0.0, 0.42, 7.5], [0, 0.9, 0], 1, 34],
  [3.5, [0.3, 0.6, 6.6], [0, 0.8, 0], 1, 34],
  [8.0, [1.6, 1.6, 7.6], [0, 2.2, 0], 1, 36],
  [13.0, [6.6, 3.4, 6.0], [0, 3.6, 0], 1, 38],
  [18.0, [11.0, 6.5, -4.0], [0, 3.6, 0], 1, 40],
  [23.0, [4.5, 11.5, -9.5], [0, 0.4, 0], 1, 42],
  [27.5, [-4.0, 3.0, -8.0], [0, -1.4, 0], 1, 40],
  [30.5, [-2.8, 0.45, -4.4], [0.2, -2.4, 0.2], 1, 42],
  [32.0, [-2.1, -0.45, -3.2], [0.3, -3.2, 0.3], -1, 46],
  [36.0, [1.0, -2.6, -3.9], [0, -3.4, 0.4], -1, 46],
  [40.5, [4.2, -4.6, 0.8], [0, -3.0, 0], -1, 44],
  [44.0, [3.2, -2.4, 5.0], [0, -0.8, 0], -1, 42],
  [46.5, [1.8, -0.4, 7.0], [0, 0.8, 0], -1, 40],
  [48.0, [1.4, 0.5, 9.0], [0, 2.0, 0], 1, 38],
  [53.0, [0.8, 0.7, 12.5], [0, 2.6, 0], 1, 42],
  [59.0, [0.0, 0.9, 21.0], [0, 4.5, 0], 1, 44],
  [64.0, [0.0, 1.0, 29.0], [0, 5.5, 0], 1, 44],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
const ease = (x) => x * x * (3 - 2 * x);

function cameraAt(t) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++;
  const k0 = KEYS[Math.max(0, i - 1)];
  const k1 = KEYS[i];
  const k2 = KEYS[i + 1];
  const k3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const u = Math.min(1, Math.max(0, (t - k1[0]) / (k2[0] - k1[0])));
  const s = u; // 균일한 시간 간격이 아니므로 그대로 쓴다
  const pos = [0, 1, 2].map((a) => catmull(k0[1][a], k1[1][a], k2[1][a], k3[1][a], s));
  const tgt = [0, 1, 2].map((a) => catmull(k0[2][a], k1[2][a], k2[2][a], k3[2][a], s));
  const fov = k1[4] + (k2[4] - k1[4]) * ease(u);
  // 위쪽은 수면을 지나는 동안 시선 축을 따라 반 바퀴 돈다.
  const flipIn = ease(Math.min(1, Math.max(0, (t - 30.6) / 3.2)));
  const flipOut = ease(Math.min(1, Math.max(0, (t - 45.6) / 2.8)));
  const roll = Math.PI * (flipIn - flipOut);
  return { pos: V(...pos), tgt: V(...tgt), fov, roll };
}

// 카메라가 수면을 지나는 시각: 물결을 남긴다.
{
  let prev = cameraAt(0).pos.y;
  for (let t = 0.02; t <= DURATION; t += 0.02) {
    const y = cameraAt(t).pos.y;
    if (Math.sign(y) !== Math.sign(prev)) {
      const p = cameraAt(t).pos;
      ripples.push({ x: p.x, z: p.z, t, amp: 2.2 });
      camCross.push(t);
      events.push({ t, kind: y < 0 ? 'dive' : 'surface', x: p.x });
    }
    prev = y;
  }
}
// 마지막 방울
ripples.push({ x: 0, z: 0, t: 60.6, amp: 1.0 });
drops.length; // (마지막 방울은 빛 없이 물결만)
events.push({ t: 60.6, kind: 'last', x: 0 });
events.push({ t: SEED_T, kind: 'seeds', x: 0 });
events.sort((a, b) => a.t - b.t);
ripples.sort((a, b) => a.t - b.t);

// ---------- 후처리 ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.95, 0.62, 0.55);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFade: { value: 1 }, uTime: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: W / H } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uFade; uniform float uTime; uniform float uFlash; uniform float uAspect;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 0.0) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      // 가장자리로 갈수록 아주 조금 색이 갈라진다 (렌즈)
      float k = dot(c, c);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv - c * k * 0.006).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv + c * k * 0.006).b;
      // 필름 같은 어깨: 밝은 곳이 부드럽게 눕는다
      col = col / (1.0 + col * 0.18);
      col = pow(col, vec3(0.96));
      // 비네트
      vec2 vc = c * vec2(uAspect, 1.0);
      col *= 1.0 - smoothstep(0.35, 1.05, length(vc)) * 0.62;
      col += vec3(0.75, 0.85, 1.0) * uFlash;
      // 입자 (프레임마다 다르게)
      float g = fract(sin(dot(vUv * vec2(1920.0, 1080.0) + floor(uTime * 30.0) * 17.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += g * 0.012;
      gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);
    }`,
});
composer.addPass(grade);

// ---------- 그리기 ----------
const ripU = water.material.uniforms.uRip.value;
function renderAt(t) {
  shared.uTime.value = t;
  shared.uSeed.value = Math.min(1, Math.max(0, (t - SEED_T) / 6));
  const c = cameraAt(t);
  camera.position.copy(c.pos);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.lookAt(c.tgt);
  camera.rotateZ(c.roll);
  camera.updateMatrixWorld();
  shared.uCam.value.copy(camera.position);
  // 물결: 지금 살아 있는 것 가운데 가장 최근 것들
  const live = ripples.filter((r) => t - r.t > -0.1 && t - r.t < 9).slice(-MAXR);
  for (let i = 0; i < MAXR; i++) {
    const r = live[i];
    if (r) ripU[i].set(r.x, r.z, r.t, r.amp);
    else ripU[i].set(0, 0, -100, 0);
  }
  const mine = camera.position.y >= 0 ? ABOVE : BELOW;
  const theirs = mine === ABOVE ? BELOW : ABOVE;
  // 저편
  camera.layers.set(theirs);
  shared.uSide.value = theirs === ABOVE ? 1 : -1;
  water.visible = false;
  renderer.setRenderTarget(other);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  // 이편 + 수면
  water.visible = true;
  camera.layers.set(0);
  camera.layers.enable(mine);
  shared.uSide.value = mine === ABOVE ? 1 : -1;
  const fadeIn = Math.min(1, t / 2.2);
  const fadeOut = 1 - Math.min(1, Math.max(0, (t - 61.2) / 2.6));
  grade.uniforms.uFade.value = ease(fadeIn) * ease(fadeOut);
  grade.uniforms.uTime.value = t;
  let flash = 0;
  for (const x of camCross) flash += 0.12 * Math.exp(-Math.abs(t - x) * 12);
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
