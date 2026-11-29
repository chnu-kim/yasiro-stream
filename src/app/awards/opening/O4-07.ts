// 오프닝 O4-07 "계단 신전: 단을 오르며 한 층씩"(4차 후보, research4/synthesis.md O4-07).
// 입장 대기 자리에서 계단 아래로 내려가 올려다본다 → 무대 조명이 내려가고 단 금선도 꺼진다 → 금선이 아래 단부터 한 단씩
// 가운데에서 양옆으로 그어지고, 3·5·7단 금선이 끝에 닿으면 그 층 양옆 석상 한 쌍이 림을 받는다(원인 → 결과, 입장의 '붓끝이 지나간 자리에 빛').
// 카메라는 그 사이 계단을 따라 크레인업 → 꼭대기 받침 '2026' 띠에 붙고 → 비틀린 기둥을 돌며 머리까지 오른다(뒤 객석 92편이 아래 줄부터 켜짐)
// → 머리에서 물러나 객석·단·석상이 한 화면(92편 전부) → 객석 앞줄 가운데 두 판(첫 판 두 편)이 카드 자리로 내려온다.
// 품질 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 석상 비트 노출 −0.5EV, 석상마다 색 하나(둘째 림은 따뜻한 흰빛 쪽으로),
// 파편 끔, 와이드 바닥 반사 0.15, 화면 안 광원 없음, 2D 오버레이 없음, 사람형 석상은 정면 키를 낮게(실루엣 + 림).
import * as THREE from 'three';
import { CameraPath, EASE, layoutAmphitheater, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import type { Opening, OpeningRun } from './registry';

type V = [number, number, number];

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** 단 금선: 아래 단(0)부터 이 간격으로 그어진다. 한 줄은 가운데에서 양 끝까지 DRAW초 */
const LINE_T0 = 2.0;
const LINE_GAP = 0.62;
const LINE_DRAW = 0.5;
const lineAt = (i: number) => LINE_T0 + i * LINE_GAP;
/** 석상 층: 이 단 금선이 끝에 닿으면 그 층 한 쌍이 깨어난다(3·5·7단) */
const TIERS: { step: number; ids: [StatueId, StatueId] }[] = [
  { step: 2, ids: ['illaoi', 'marine'] },
  { step: 4, ids: ['magnus', 'eve'] },
  { step: 6, ids: ['steve', 'spelunky'] },
];
const tierAt = (k: number) => lineAt(TIERS[k].step) + LINE_DRAW * 0.8;
const TIER_OF = new Map<StatueId, number>(TIERS.flatMap((tr, k) => tr.ids.map((id) => [id, k] as [StatueId, number])));

/** 시간표(초) */
const T = {
  descend: 1.7, // 계단 아래 도착
  dim: [0.4, 2.0] as const, // 무대 조명이 내려간다
  topLit: lineAt(7) + LINE_DRAW, // 꼭대기 금선이 다 그어짐 → 트로피에 빛
  cut1: 7.6, // 컷: 꼭대기 받침 '2026' 띠(옆으로 미끄러짐)
  cut2: 9.2, // 컷: 비틀린 기둥을 아래에서 올려다보며 머리까지
  macroIn: [7.55, 7.6] as const, // 컷 순간에 바뀐다(보이지 않게)
  postersOn: 9.3, // 객석 92편이 아래 줄부터
  head: 11.0, // 머리
  macroOut: [10.95, 11.8] as const,
  wide: 12.6, // 물러난 와이드 도착
  pairFrom: 12.4, // 첫 판 두 판이 내려오기 시작
  handoff: 14.0,
};

/** 가로 화면 배치: 계단 양옆에 늘어선 수호상(신전 참배로). 뒤 층일수록 바깥·위로 벌려(부채꼴) 정면에서 앞 쌍에 가리지 않는다.
 *  앞 쌍은 1단, 가운데 쌍은 2단 끝, 뒤 쌍은 무대 밖 떠 있는 바위. 트로피와 키가 비슷해 '트로피를 지키는 석상'으로 읽히고,
 *  머리는 객석(92편, 높은 관중석) 아래에 머문다(판을 가리지 않게) */
const PLACE_WIDE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-4.2, 0.4, 4.2], scale: 0.92, plinth: 0.42, base: 'pedestal' },
  marine: { pos: [4.2, 0.4, 4.2], scale: 1.0, plinth: 0.42, base: 'pedestal' },
  magnus: { pos: [-7.8, 0.6, 1.0], scale: 0.92, plinth: 0.42, base: 'pedestal' },
  eve: { pos: [7.8, 0.6, 1.0], scale: 1.04, plinth: 0.42, base: 'pedestal' },
  steve: { pos: [-11.4, 1.0, -2.2], scale: 0.95, plinth: 1.3 },
  spelunky: { pos: [11.4, 1.0, -2.2], scale: 1.05, plinth: 1.3 },
};
/** 세로 화면 배치: 좁은 화면에서 세 층이 위로 쌓인다(앞 쌍은 아래 계단 옆, 가운데 쌍·뒤 쌍은 점점 높이 뜬 바위).
 *  계단 아래에서 올려다보면 층마다 화면 위쪽으로 한 단씩 올라간다 */
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-2.7, 0.4, 4.5], scale: 0.62, plinth: 0.35, base: 'pedestal' },
  marine: { pos: [2.7, 0.4, 4.5], scale: 0.68, plinth: 0.35, base: 'pedestal' },
  magnus: { pos: [-3.4, 2.4, 0.6], scale: 0.6, plinth: 0.9 },
  eve: { pos: [3.4, 2.4, 0.6], scale: 0.7, plinth: 0.9 },
  steve: { pos: [-3.9, 5.2, -3.0], scale: 0.62, plinth: 1.1 },
  spelunky: { pos: [3.9, 5.2, -3.0], scale: 0.7, plinth: 1.1 },
};

/** 객석(92편): 트로피 뒤 위로 높은 원형 관중석. 맨 아래 줄이 석상 머리·트로피 위에서 시작해 무대를 내려다본다 */
function amphitheater(n: number, portrait: boolean): Slot[] {
  return jitter(amphitheaterBase(n, portrait), 0.22, 0.035);
}
const hash = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** 판마다 깊이(±depth m)·기울기(±tilt rad)를 흔들어 평평한 격자(웹 카탈로그)로 보이지 않게 */
function jitter(slots: Slot[], depth: number, tilt: number): Slot[] {
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const fwd = new THREE.Vector3();
  return slots.map((s, i) => {
    fwd.set(0, 0, 1).applyQuaternion(s.q);
    e.set((hash(i, 1) - 0.5) * 2 * tilt, (hash(i, 2) - 0.5) * 2 * tilt, (hash(i, 3) - 0.5) * tilt);
    return { p: s.p.clone().addScaledVector(fwd, (hash(i, 4) - 0.5) * 2 * depth), q: s.q.clone().multiply(q.setFromEuler(e)), s: s.s };
  });
}
function amphitheaterBase(n: number, portrait: boolean): Slot[] {
  return portrait
    ? layoutAmphitheater(n, { center: new THREE.Vector3(0, 0, 37), rows: 11, r0: 44, rowGap: 0.0, rise: 1.93, y0: 9.4, arc: 0.32, size: 1.3, look: new THREE.Vector3(0, 9, 24) })
    : layoutAmphitheater(n, { center: new THREE.Vector3(0, 0, 37), rows: 5, r0: 44, rowGap: 0.8, rise: 2.4, y0: 8.4, arc: 0.84, size: 1.66, look: new THREE.Vector3(0, 5, 24) });
}

/** 객석 앞줄(가장 낮은 줄) 가운데 두 칸(왼쪽, 오른쪽) */
function frontPairSlots(slots: readonly Slot[]): [number, number] {
  let yMin = Infinity;
  for (const s of slots) yMin = Math.min(yMin, s.p.y);
  const front = slots.map((s, i) => ({ s, i })).filter(({ s }) => s.p.y < yMin + 0.3);
  const left = front.filter(({ s }) => s.p.x < 0).sort((a, b) => b.s.p.x - a.s.p.x)[0];
  const right = front.filter(({ s }) => s.p.x >= 0).sort((a, b) => a.s.p.x - b.s.p.x)[0];
  return [left?.i ?? 0, right?.i ?? 1];
}

/** 첫 판 두 편이 앞줄 가운데에 앉도록 자리를 바꾼 배치 */
function seatPair(slots: Slot[], pair: [number, number]): Slot[] {
  const out = slots.slice();
  const [fl, fr] = frontPairSlots(slots);
  const swap = (a: number, b: number) => {
    const x = out[a];
    out[a] = out[b];
    out[b] = x;
  };
  // pair[0] → 왼쪽 칸. 그다음 pair[1] → 오른쪽 칸(pair[1]이 방금 옮긴 칸이면 그 자리에서)
  swap(pair[0], fl);
  if (pair[1] !== pair[0]) swap(pair[1], fr);
  return out;
}

// 카메라 경로(가로·세로). 첫 키(입장 대기 자리)는 run.from에서
const CAM = {
  wide: {
    low: { pos: [0, 1.0, 20.5], look: [0, 3.3, 0], fov: 38 } as Omit<CamKey, 't'>,
    crane: { pos: [0, 2.9, 13.0], look: [0, 4.4, 0], fov: 40 } as Omit<CamKey, 't'>,
    wide: { pos: [0, 8.1, 20.6], look: [0, 7.35, -7], fov: 52 } as Omit<CamKey, 't'>,
    drift: { pos: [0, 8.15, 21.0], look: [0, 7.35, -7], fov: 52 } as Omit<CamKey, 't'>,
    late: { pos: [0, 8.25, 21.8], look: [0, 7.35, -7], fov: 52 } as Omit<CamKey, 't'>,
  },
  tall: {
    low: { pos: [0, 0.9, 20.5], look: [0, 4.6, 0], fov: 62 } as Omit<CamKey, 't'>,
    crane: { pos: [0, 3.3, 15.0], look: [0, 5.6, 0], fov: 60 } as Omit<CamKey, 't'>,
    wide: { pos: [0, 13.0, 16.5], look: [0, 13.0, -6], fov: 76 } as Omit<CamKey, 't'>,
    drift: { pos: [0, 13.05, 16.9], look: [0, 13.0, -6], fov: 76 } as Omit<CamKey, 't'>,
    late: { pos: [0, 13.1, 17.6], look: [0, 13.0, -6], fov: 76 } as Omit<CamKey, 't'>,
  },
};
/** 받침 둘레 '2026' 띠를 비스듬히, 띠를 따라 옆으로 미끄러진다(키트 데모 MACRO1 → MACRO1_END를 오른쪽으로 0.15rad 돌려
 *  매크로 1의 초점 밖 반사를 피한다). k = 0(컷 직후) ~ 1 */
function bandKey(t: number, k: number, portrait: boolean, cut = false): CamKey {
  const a = 0.83 + 0.2 * k;
  const r = 2.26 - 0.1 * k;
  return {
    t,
    pos: [Math.sin(a) * r, 1.9 + 0.03 * k, Math.cos(a) * r],
    look: [Math.sin(a - 0.42) * 1.2, 1.75, Math.cos(a - 0.42) * 1.2],
    fov: portrait ? 40 : 28,
    focus: 1.12,
    aperture: 0.0012,
    ease: EASE.drift,
    cut,
  };
}
/** 비틀린 기둥을 아래에서 올려다보며 머리까지(반사띠가 나선을 따라 흐른다): 각도·반지름·높이·바라볼 높이 */
const CLIMB: { t: number; a: number; r: number; y: number; ly: number }[] = [
  { t: T.cut2, a: 0.85, r: 1.9, y: 2.9, ly: 4.8 },
  { t: 10.1, a: 0.5, r: 1.85, y: 4.2, ly: 6.1 },
  { t: T.head, a: 0.15, r: 2.3, y: 6.0, ly: 7.0 },
];

let cache: { kit: OpeningKit; from: OpeningRun['from']; portrait: boolean; path: CameraPath } | null = null;

function buildPath(kit: OpeningKit, run: OpeningRun): CameraPath {
  if (cache && cache.kit === kit && cache.from === run.from && cache.portrait === run.portrait) return cache.path;
  const c = run.portrait ? CAM.tall : CAM.wide;
  const keys: CamKey[] = [
    { t: 0, pos: run.from.pos.clone(), look: run.from.look.clone(), fov: run.from.fov, aperture: 0 },
    { t: T.descend, ...c.low, ease: EASE.inOut },
    // 계단을 다 오르면(꼭대기 금선 → 트로피에 빛) 컷: 받침 띠 → 컷: 기둥을 타고 머리까지
    { t: T.cut1, ...c.crane, ease: EASE.inOut },
    bandKey(T.cut1, 0, run.portrait, true),
    bandKey(T.cut2 - 0.001, 1, run.portrait),
    ...CLIMB.map((k, i) => ({
      t: k.t,
      pos: [Math.sin(k.a) * k.r, k.y, Math.cos(k.a) * k.r] as V,
      look: [0, k.ly, 0] as V,
      fov: run.portrait ? 50 : 36,
      focus: k.r + 0.6,
      aperture: 0.0012,
      ease: EASE.linear,
      cut: i === 0,
    })),
    { t: T.wide, ...c.wide, focus: 20, aperture: 0, ease: EASE.inOut },
    { t: T.handoff, ...c.drift, ease: EASE.drift },
    // 대진이 늦으면 시계가 느려진 채 아주 천천히 다가간다
    { t: T.handoff + 8, ...c.late, ease: EASE.drift },
  ];
  const path = new CameraPath(keys);
  cache = { kit, from: run.from, portrait: run.portrait, path };
  return path;
}

/** 석상 메시·받침만 숨긴다(림·키 조명은 장면에 남겨 광원 수가 바뀌지 않게: 바뀌면 셰이더를 다시 컴파일한다) */
function showStatue(kit: OpeningKit, id: StatueId, on: boolean) {
  const s = kit.statues[id];
  if (!s) return;
  s.group.visible = true;
  for (const ch of s.group.children) if (!(ch as THREE.Light).isLight && !(ch as THREE.Object3D).type.endsWith('Object3D')) ch.visible = on;
}

const tint = new THREE.Color(0xfff0dc);
let rimTuned = new WeakSet<OpeningKit>();

/** 석상마다 색 하나: 둘째 림을 첫 림 색과 따뜻한 흰빛 반반쯤으로(r3 심사 8: 분홍+파랑이 제멋대로) */
function tuneRims(kit: OpeningKit) {
  if (rimTuned.has(kit)) return;
  rimTuned.add(kit);
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    // 첫 림도 따뜻한 흰빛 쪽으로 조금 더(일라오이 머리가 형광 초록 칠처럼 보였다)
    s.rim.color.lerp(tint, 0.22);
    s.rim2.color.copy(s.rim.color).lerp(tint, 0.4);
    // 림 원뿔이 석상을 지나 바닥·트로피에 색 웅덩이를 만들었다(s2): 석상 너머 1.2m에서 끊는다
    for (const l of [s.rim, s.rim2]) l.distance = l.position.distanceTo(l.target.position) + 1.5;
  }
}

/** 입장 동안: 키트를 모두 숨기고 무대 값을 그대로 둔다 */
function dormant(kit: OpeningKit) {
  const g = kit.ctx.gains;
  g.wall = 1;
  g.beams = 1;
  g.halo = 1;
  g.dust = 1;
  g.haze = 1;
  g.lights = 1;
  g.spin = 1;
  g.stairs.fill(1);
  for (const e of kit.ctx.stairEdges) e.scale.set(1, 1, 1);
  kit.macro = 0;
  kit.exposure = 1;
  kit.macroKeyGain = 1;
  kit.envGain = 1;
  kit.bloomThreshold = null;
  kit.floorReflect = 1;
  kit.stairEdge = 1;
  kit.backdrop.level = 0;
  kit.fill.intensity = 0;
  kit.burst.intensity = 0;
  kit.camera.path = null;
  if (kit.engraving) kit.engraving.visible = false;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  if (kit.posters) kit.posters.group.visible = false;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    showStatue(kit, id, false);
    s.rimLevel = 0;
    s.keyLevel = 0;
    s.glowLevel = 0;
  }
}

/** 이음 전후 포스터 자리 캐시(대진이 정해지면 한 번 다시 짠다) */
let seats: { kit: OpeningKit; key: string; slots: Slot[]; portrait: boolean } | null = null;
function seatsFor(kit: OpeningKit, run: OpeningRun, t: number): Slot[] {
  const f = kit.posters!;
  const key = run.pair ? run.pair.join(',') : '-';
  if (seats && seats.kit === kit && seats.portrait === run.portrait && (seats.key === key || t > T.postersOn - 0.2)) return seats.slots;
  const base = amphitheater(f.count, run.portrait);
  seats = { kit, key, portrait: run.portrait, slots: run.pair ? seatPair(base, run.pair) : base };
  return seats.slots;
}

const tmpSlots: Slot[] = [];

function choreograph(t: number, kit: OpeningKit, run: OpeningRun) {
  const g = kit.ctx.gains;
  tuneRims(kit);
  kit.camera.path = buildPath(kit, run);
  kit.camera.portraitFov = 1;
  // ── 무대: 빛줄기·벽은 처음 1.5초에 걷고, 위 조명은 내려갔다가 꼭대기 금선 뒤 트로피에 돌아온다 ──
  g.wall = 1 - smooth(0.0, 1.4, t);
  g.beams = 1 - smooth(0.0, 1.2, t);
  g.spin = 1 - smooth(0.0, 1.4, t);
  g.dust = lerp(1, 0.25, smooth(0.3, 2.0, t));
  g.haze = lerp(1, 0.45, smooth(0.3, 2.0, t));
  const dim = smooth(T.dim[0], T.dim[1], t);
  const relight = smooth(T.topLit - 0.2, T.topLit + 0.8, t);
  const macroIn = smooth(T.macroIn[0], T.macroIn[1], t);
  const macroOut = smooth(T.macroOut[0], T.macroOut[1], t);
  const macro = macroIn * (1 - macroOut);
  kit.macro = macro;
  const wideK = smooth(T.macroOut[0], T.wide, t);
  // 트로피 조명: 1 → 0.1(조명 내림) → 0.55(꼭대기 금선 뒤) → 매크로 0.03 → 와이드 0.5
  let lights = lerp(1, 0.2, dim);
  lights = lerp(lights, 0.7, relight);
  lights = lerp(lights, 0.03, macroIn);
  lights = lerp(lights, 0.5, macroOut);
  // 세로(모바일)는 바닥 막이 무대 조명을 받아 화면 아래가 베이지로 떴다(키트 남은 차이 4): 낮춘다
  g.lights = run.portrait ? lights * lerp(1, 0.55, dim) : lights;
  // 링(헤일로): 조명과 함께 내려가고, 와이드에서 반쯤 돌아와 입장 무대와 이어진다
  g.halo = lerp(lerp(1, 0, dim), 0.55, wideK) * (1 - macro);
  // ── 단 금선: 내려간 뒤 아래 단부터 한 단씩 가운데에서 양옆으로 ──
  const edges = kit.ctx.stairEdges;
  for (let i = 0; i < edges.length; i++) {
    const at = lineAt(i);
    const draw = EASE.out(clamp01((t - at) / LINE_DRAW));
    // 입장 값(1)에서 꺼졌다가, 그어지는 동안 한 번 밝았다(2.6) 1.6에 머문다
    const off = 1 - dim;
    const on = draw * (1.25 + 1.2 * Math.exp(-Math.pow((t - at - LINE_DRAW * 0.7) / 0.3, 2)));
    g.stairs[i] = t < at ? off : Math.max(on, off * (1 - draw));
    edges[i].scale.x = t < at ? 1 : Math.max(0.001, draw);
    edges[i].scale.y = edges[i].scale.z = lerp(1, 1.7, dim);
  }
  kit.stairEdge = lerp(1, 0, macro) * lerp(1, 0.75, wideK);
  // ── 석상: 층 금선이 끝에 닿으면 그 쌍의 림 ──
  // 무대 조명이 거의 내려간 뒤(1.5초)부터: 바로 켜면 입장 조명 아래 석상이 툭 나타났다(q3)
  const statueOn = (t >= 1.5 && t < T.cut1) || t >= T.macroOut[0] + 0.25;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    showStatue(kit, id, statueOn);
    const k = TIER_OF.get(id) ?? 0;
    const wake = smooth(tierAt(k), tierAt(k) + 0.7, t);
    // 깨어날 때 림이 한 번 차오르고(1.25) 1에 머문다. 정면 키는 낮게(실루엣 + 림, 점토 같은 몸을 비추지 않는다)
    const swell = 1 + 0.25 * Math.exp(-Math.pow((t - tierAt(k) - 0.7) / 0.45, 2));
    // 계단 아래에서 올려다보는 동안은 림을 세게(몸은 어둡게, 윤곽만 색): 점토 같은 몸을 비추지 않는다
    // 해병은 총구 금 끝이 림을 받아 흰 점으로 날았다: 낮춘다
    s.rimLevel = wake * swell * (1 - macro) * lerp(2.1, 1.3, wideK) * (id === 'marine' ? 0.6 : 1);
    s.keyLevel = wake * lerp(0.08, 0.22, wideK) * (1 - macro);
    s.glowLevel = 0;
  }
  kit.fill.intensity = lerp(0.06, 0.3, wideK) * (1 - macro);
  kit.burst.intensity = 0;
  // 뒤 하늘 안개: 올려다본 석상 윤곽이 산다. 매크로에서 끄고 와이드에서 낮게
  kit.backdrop.level = lerp(lerp(0, 1.0, smooth(0.6, 2.2, t)), 0.35, wideK) * (1 - macro);
  kit.floorReflect = lerp(lerp(1, 0.2, dim), 0.15, wideK) * (1 - macro);
  kit.bloomThreshold = 1.05;
  // 석상 비트는 −0.5EV, 매크로·와이드는 키트 값
  kit.exposure = lerp(1, 0.8, smooth(1.5, 3.0, t)) * lerp(1, 1.2, macroIn) * lerp(1, 1.04, macroOut);
  if (kit.engraving) kit.engraving.visible = true;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  // 매크로 키: 띠는 왼쪽 앞 위에서, 기둥은 뒤 위에서
  const mk = kit.macroKey;
  if (t < T.cut2) {
    mk.position.set(-1.53, 3.16, 2.68);
    mk.target.position.set(0.5, 1.76, 1.08);
    kit.macroKeyGain = 0.3;
    kit.envGain = 1;
  } else {
    mk.position.set(0.6, 9.5, -4.5);
    mk.target.position.set(0, 5.4, 0);
    kit.macroKeyGain = 0;
    kit.envGain = 1;
  }
  mk.target.updateMatrixWorld();
  // ── 92편 객석 ──
  const f = kit.posters;
  if (!f) return;
  const seat = seatsFor(kit, run, t);
  f.group.visible = t >= T.postersOn - 0.3;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const s of seat) {
    yMin = Math.min(yMin, s.p.y);
    yMax = Math.max(yMax, s.p.y);
  }
  for (let i = 0; i < f.count; i++) {
    // 아래 줄부터 맨 위 줄까지 1.6초, 줄 안에서는 가운데부터
    const ti = T.postersOn + ((seat[i].p.y - yMin) / Math.max(1e-3, yMax - yMin)) * 1.6 + Math.abs(seat[i].p.x) * 0.018;
    const k = smooth(ti, ti + 0.5, t);
    f.lit[i] = k * (1 + 0.35 * Math.exp(-Math.pow((t - ti - 0.5) / 0.3, 2)));
  }
  f.uniforms.level.value = lerp(0.5, 0.9, wideK);
  f.uniforms.sat.value = lerp(0.55, 0.8, wideK);
  // 트로피 앞 위 점광 하나로 객석을 비춘다(가운데가 밝고 가장자리로 물러난다. 고르게 켠 판은 웹 격자처럼 보였다)
  f.uniforms.keyMix.value = 1;
  f.uniforms.keyPos.value.set(0, run.portrait ? 14 : 9, 3);
  f.uniforms.keyRange.value = run.portrait ? 22 : 19;
  // ── 이음: 앞줄 가운데 두 판이 카드 자리로 ──
  if (tmpSlots.length !== f.count) {
    tmpSlots.length = 0;
    for (let i = 0; i < f.count; i++) tmpSlots.push({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 });
  }
  const to = seat;
  if (run.pair && run.cards) {
    const k = EASE.inOut(clamp01((t - T.pairFrom) / (T.handoff - T.pairFrom)));
    const [a, b] = run.pair;
    for (let i = 0; i < f.count; i++) {
      const tg = i === a ? run.cards[0] : i === b ? run.cards[1] : null;
      const src = seat[i];
      const o = tmpSlots[i];
      if (!tg) {
        o.p.copy(src.p);
        o.q.copy(src.q);
        o.s = src.s;
        continue;
      }
      // 위로 살짝 떠올라 앞으로 나온다(직선보다 호)
      o.p.lerpVectors(src.p, tg.p, k);
      o.p.y += Math.sin(k * Math.PI) * 0.9;
      o.q.slerpQuaternions(src.q, tg.q, EASE.inOut(clamp01(k * 1.25)));
      o.s = lerp(src.s, tg.s, k);
    }
    f.blend(tmpSlots, tmpSlots, 1);
    const pk = smooth(T.pairFrom, T.pairFrom + 0.8, t);
    for (let i = 0; i < f.count; i++) {
      if (i === a || i === b) f.lit[i] = Math.max(f.lit[i], lerp(1, 1.3, pk));
      else f.lit[i] *= lerp(1, 0.6, pk);
    }
    f.uniforms.sat.value = lerp(f.uniforms.sat.value, 1, pk * 0.5);
  } else f.blend(to, to, 1);
}

export const O4_07: Opening = {
  id: 'O4-07',
  handoffAt: T.handoff,
  needKitAt: T.descend + 0.1,
  needPairAt: T.pairFrom - 0.4,
  pairLockAt: T.postersOn - 0.3,
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE_WIDE),
  dormant,
  choreograph,
  path: buildPath,
};

/** 실험용: 캐시 비우기(핫 리로드) */
export function resetO407() {
  cache = null;
  seats = null;
  rimTuned = new WeakSet();
}
