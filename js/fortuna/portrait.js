// 한 나의 얼굴.
// 태어나서 죽을 때까지의 연대기가 아니다. 백 명이 모두 오늘까지는 같은 사람이므로,
// 한 나를 알아보는 길은 다른 아흔아홉과 어디서 갈라졌고 무엇이 그 나에게만 있었는가뿐이다.

import { CAUSE_LABEL, josa } from '../narrative.js';

const KO = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const count = (n) => (KO[n] || String(n)) + ' ';

/** 오늘 이후에 일어난 일만 */
function after(life, A0) {
  const out = [];
  for (const e of life.log) if (e.age > A0) for (const ev of e.events) out.push({ age: e.age, ev });
  return out;
}

/**
 * 그 나에게 있었던 일 가운데, 다른 나들과 견줄 수 있는 것들.
 * 각각 { key, has, text } — key 가 같은 것끼리 몇 명이 그랬는지 센다.
 */
function traits(life, A0) {
  const evs = after(life, A0);
  const of = (t) => evs.filter((x) => x.ev.t === t);
  const out = [];
  const kids = of('child');
  if (kids.length) out.push({ key: 'kids' + Math.min(kids.length, 3), text: kids.length === 1 ? `${kids[0].age}세에 아이가 하나 더 태어났다` : `아이가 ${count(kids.length)}명 더 태어났다` });
  const grand = of('grandchild');
  if (grand.length) out.push({ key: 'grand' + Math.min(grand.length, 4), text: `손주를 ${['', '하나', '둘', '셋', '넷 넘게'][Math.min(grand.length, 4)]} 보았다` });
  const marry = of('marry');
  if (marry.length) out.push({ key: 'marry', text: `${marry[0].age}세에 ${marry[0].ev.n > 1 ? '다시 ' : ''}결혼했다` });
  const div = of('divorce');
  if (div.length) out.push({ key: 'divorce', text: `${div[0].age}세에 ${div[0].ev.years}년을 함께한 사람과 헤어졌다` });
  const wid = of('widowed');
  if (wid.length) out.push({ key: 'widowed' + (wid[0].age < 70 ? 'early' : ''), text: `${wid[0].age}세에 배우자를 먼저 보냈다` });
  const mig = of('migrate');
  if (mig.length) out.push({ key: 'migrate', text: `${mig[0].age}세에 ${josa(life.world.name(mig[0].ev.to), '로')} 떠났다` });
  const shop = of('business_ok').concat(of('business_hard'));
  if (shop.length) out.push({ key: 'shop', text: `${shop[0].age}세에 제 가게를 열었다` });
  const lost = of('unemployed');
  if (lost.length >= 2) out.push({ key: 'jobless2', text: `일을 ${count(lost.length).trim()} 번 잃었다` });
  else if (lost.length) out.push({ key: 'jobless', text: `${lost[0].age}세에 일을 잃었다` });
  const kidDied = of('child_died');
  if (kidDied.length) out.push({ key: 'childdied', text: '아이를 먼저 보냈다' });
  const ill = of('illness').length + of('accident').length;
  if (!ill && life.death.age >= 75) out.push({ key: 'neverill', text: `${life.death.age - 1}세까지 한 번도 크게 앓지 않았다` });
  if (ill >= 3) out.push({ key: 'ill3', text: `${count(ill).trim()} 번 크게 앓거나 다쳤다` });
  const ret = of('retire');
  if (ret.length && ret[0].age >= 68) out.push({ key: 'lateretire', text: `${ret[0].age}세까지 일했다` });
  return out;
}

/** 백 명 모두의 특징을 한 번에 센다. */
export function census(lives, A0) {
  const all = lives.map((l) => traits(l, A0));
  const tally = new Map();
  for (const list of all) for (const t of new Set(list.map((x) => x.key))) tally.set(t, (tally.get(t) || 0) + 1);
  const ages = lives.map((l) => l.death.age).sort((a, b) => b - a);
  return { all, tally, ages };
}

/** 그 나에게만, 또는 드물게 있었던 일 하나 */
function rarest(i, lives, c) {
  const list = c.all[i];
  const N = lives.length;
  const d = lives[i].death.age;
  const older = c.ages.filter((a) => a > d).length;
  const same = c.ages.filter((a) => a === d).length;
  // 가장 오래 산 나, 가장 먼저 떠난 나는 그것만으로 얼굴이 된다.
  if (older === 0 && same <= 3) return { n: same, text: same === 1 ? `가장 오래, ${d}세까지 살았다` : `${d}세까지 살았다. 누구보다 오래` };
  if (older + same === N && same <= 3) return { n: same, text: same === 1 ? '가장 먼저 떠났다' : `${d}세에 떠났다. 누구보다 먼저` };
  let best = null;
  for (const t of list) {
    const n = c.tally.get(t.key);
    if (!best || n < best.n) best = { n, text: t.text };
  }
  if (best && best.n <= N * 0.3) return best;
  return null;
}

/**
 * 갈림목: 이 나가 큰 무리에서 떨어져 나온 해들. 이 나 자신에게 일이 일어난 해만 센다.
 * lay 는 layout() 의 결과, questions 는 플레이어가 답한 질문들.
 */
function forks(i, life, lay, A0, defs) {
  const out = [];
  const size = lay.size[i];
  const what = lay.hist[i].what;
  const byAge = new Map(life.log.map((e) => [e.age, e]));
  for (let k = 1; k <= lay.K; k++) {
    if (size[k] >= size[k - 1]) continue;
    let text = what[k];
    if (!text) {
      const e = byAge.get(A0 + k);
      if (e && e.choice) {
        const def = defs.choices.find((c) => c.id === e.choice.id);
        const opt = def && def.options.find((o) => o.id === e.choice.option);
        if (opt) text = opt.label;
      }
    }
    if (!text || text === '세상을 떠났다') continue;
    if (size[k] > size[k - 1] * 0.6) continue; // 무리 대부분이 간 길은 갈림목이 아니다
    out.push({ age: A0 + k, text, from: size[k - 1], to: size[k] });
  }
  // 가장 크게 갈라진 다섯 곳만, 나이 순으로.
  return out
    .sort((a, b) => a.to / a.from - b.to / b.from)
    .slice(0, 5)
    .sort((a, b) => a.age - b.age);
}

/** 한 나의 얼굴: 드문 일 하나, 갈림목들, 끝. */
export function portrait(i, lives, lay, A0, defs, c = census(lives, A0)) {
  const life = lives[i];
  const N = lives.length;
  const d = life.death;
  const r = rarest(i, lives, c);
  const only = r
    ? r.n === 1
      ? `백 명의 나 가운데 이 나만 ${r.text}.`
      : `백 명 가운데 ${r.n}명만 ${r.text}.`
    : '백 명 가운데 가장 흔한 길을 걸었다. 큰일 없이, 무리 한가운데서.';
  const rank = c.ages.filter((a) => a > d.age).length + 1;
  const end = `${d.age}세 · ${CAUSE_LABEL[d.cause]} · 백 명 가운데 ${rank === 1 ? '가장' : `${rank}번째로`} 오래 살았다`;
  return { i, only, forks: forks(i, life, lay, A0, defs), end, age: d.age };
}

/** 같은 실의 두 삶(고른 답 / 고르지 않은 답)이 어디서 달라지는가 */
export function contrast(a, b, A0) {
  const ta = new Set(traits(a, A0).map((t) => t.text));
  const tb = traits(b, A0).filter((t) => !ta.has(t.text));
  const end = (l) => `${l.death.age}세 · ${CAUSE_LABEL[l.death.cause]}`;
  return { here: end(a), there: end(b), thereOnly: tb.length ? tb[0].text : null };
}

const NUM = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const RECENT = {
  child: '아이가 태어났다',
  grandchild: '손주가 태어났다',
  marry: '결혼했다',
  divorce: '헤어졌다',
  widowed: '배우자를 먼저 보냈다',
  illness: '병을 얻었다',
  accident: '크게 다쳤다',
  unemployed: '일을 잃었다',
  retire: '일을 내려놓았다',
  business_ok: '제 가게를 열었다',
  business_hard: '제 가게를 열었다',
  child_died: '아이를 먼저 보냈다',
  migrate: '먼 나라로 떠났다',
};

/**
 * 그 나이에 그 나는 어떻게 살고 있는가. 두 줄: 최근의 일(없으면 null), 지금의 형편.
 * profile 은 오늘의 나(아이 수, 배우자)다. 오늘 이후의 일만 기록에서 더한다.
 */
export function nowLine(life, age, A0, profile) {
  let kids = profile.children || 0;
  let partner = !!profile.partner;
  let grand = 0;
  let recent = null;
  for (const e of life.log) {
    if (e.age <= A0 || e.age > age) continue;
    for (const ev of e.events) {
      if (ev.t === 'child') kids++;
      if (ev.t === 'child_died') kids = Math.max(0, kids - 1);
      if (ev.t === 'grandchild') grand++;
      if (ev.t === 'marry') partner = true;
      if (ev.t === 'divorce' || ev.t === 'widowed') partner = false;
      if (RECENT[ev.t] && age - e.age <= 4) recent = { ago: Math.floor(age) - e.age, text: RECENT[ev.t] };
    }
  }
  const parts = [partner ? '배우자와 산다' : '혼자 산다'];
  if (grand) parts.push(`손주 ${NUM[grand] || grand}`);
  else if (kids) parts.push(`아이 ${NUM[kids] || kids}`);
  const when = recent ? (recent.ago <= 0 ? '올해 ' : `${recent.ago}년 전 `) : '';
  return { recent: recent ? when + recent.text : null, state: parts.join(' · '), stake: kids + grand + (partner ? 1 : 0) };
}
