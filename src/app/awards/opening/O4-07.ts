// 오프닝 O4-07 "계단 신전: 단을 오르며 한 층씩"(4차 후보, research4/synthesis.md O4-07). 손질 판(cand4/O4-07/critique.md 고칠 목록).
// 입장 대기 자리에서 계단 아래로 내려가 올려다본다 → 무대 조명이 내려가고 단 금선도 꺼진다 → 금선이 아래 단부터 두 단씩
// 가운데에서 양옆으로 그어지고, 3·5·7단 금선이 끝에 닿으면 그 층 양옆 석상 한 쌍이 림을 받는다(원인 → 결과).
// 쌍마다 한 석상에 짧게 붙는 컷(상반신이 화면 절반, 림이 차오르는 순간)이 끼어들고, 계단 크레인은 컷 사이로 이어진다.
// 꼭대기 금선 → 트로피에 빛 → 받침 '2026' 띠 → 비틀린 기둥을 돌며 머리까지 → 머리에서 물러나는 동안 뒤 객석 92편이 아래 줄부터 켜진다
// → 낮은 와이드(석상·트로피가 화면 가운데, 객석은 뒤 깊은 호) → 앞줄 가운데 두 판(첫 판 두 편)이 카드 자리로 내려오고 무대는 어두워진다.
// 품질 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 석상마다 색 하나(둘째 림은 중성), 파편 끔, 와이드 바닥 반사 0.15,
// 화면 안 광원 없음, 2D 오버레이 없음.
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

/** 단 금선이 그어지기 시작하는 시각(아래 단 0부터). 크레인 구간마다 두 단씩(가까운 컷 동안에는 그어지지 않는다) */
const LINE_AT = [1.9, 2.32, 2.74, 4.62, 5.04, 6.92, 7.34, 9.2];
const LINE_DRAW = 0.5;
/** 석상 층: 이 단 금선이 끝에 닿으면 그 층 한 쌍이 깨어난다(3·5·7단). hero = 가까운 컷으로 보여 줄 석상 */
/** yaw = 가까운 카메라가 석상 정면에서 바깥쪽으로 돈 각(rad). 안쪽으로 돌면 앞 쌍 석상이 전경을 가렸다(손질 2) */
const TIERS: { step: number; ids: [StatueId, StatueId]; hero: StatueId; close: [number, number]; yaw: number }[] = [
  { step: 2, ids: ['illaoi', 'marine'], hero: 'illaoi', close: [3.22, 4.55], yaw: 0.5 },
  { step: 4, ids: ['magnus', 'eve'], hero: 'eve', close: [5.5, 6.85], yaw: 0.4 },
  { step: 6, ids: ['steve', 'spelunky'], hero: 'spelunky', close: [7.8, 9.15], yaw: 0.35 },
];
const tierAt = (k: number) => LINE_AT[TIERS[k].step] + LINE_DRAW * 0.8;
const TIER_OF = new Map<StatueId, number>(TIERS.flatMap((tr, k) => tr.ids.map((id) => [id, k] as [StatueId, number])));
/** 지금 가까운 컷이면 그 층 번호 */
const closeTier = (t: number) => TIERS.findIndex((tr) => t >= tr.close[0] && t < tr.close[1]);

/** 시간표(초) */
const T = {
  descend: 1.7, // 계단 아래 도착
  dim: [0.4, 2.0] as const, // 무대 조명이 내려간다
  topLit: LINE_AT[7] + LINE_DRAW, // 꼭대기 금선이 다 그어짐 → 트로피에 빛
  cut1: 10.1, // 컷: 꼭대기 받침 '2026' 띠(옆으로 미끄러짐)
  cut2: 11.6, // 컷: 비틀린 기둥을 아래에서 올려다보며 머리까지
  macroIn: [10.05, 10.1] as const,
  head: 13.3, // 머리
  macroOut: [13.25, 14.1] as const,
  postersOn: 13.45, // 머리 공개 뒤 물러나는 동안 객석 92편이 아래 줄부터(기둥 컷에 판이 소품처럼 붙었다)
  postersSweep: 1.0,
  wide: 14.8, // 낮은 와이드 도착
  pairFrom: 15.2, // 첫 판 두 판이 내려오기 시작
  handoff: 16.6,
};

/** 가로 화면 배치: 계단 양옆에 늘어선 수호상(신전 참배로). 뒤 층일수록 바깥·위로 벌려(부채꼴) 정면에서 앞 쌍에 가리지 않는다 */
const PLACE_WIDE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-4.2, 0.4, 4.2], scale: 0.92, plinth: 0.42, base: 'pedestal' },
  marine: { pos: [4.2, 0.4, 4.2], scale: 1.0, plinth: 0.42, base: 'pedestal' },
  magnus: { pos: [-7.8, 0.6, 1.0], scale: 0.92, plinth: 0.42, base: 'pedestal' },
  eve: { pos: [7.8, 0.6, 1.0], scale: 1.04, plinth: 0.42, base: 'pedestal' },
  steve: { pos: [-11.4, 1.0, -2.2], scale: 0.95, plinth: 1.3 },
  spelunky: { pos: [11.4, 1.0, -2.2], scale: 1.05, plinth: 1.3 },
};
/** 세로 화면 배치: 좁은 화면에서 세 층이 위로 쌓인다(앞 쌍은 아래 계단 옆, 가운데 쌍·뒤 쌍은 점점 높이 뜬 바위). 화면 가장자리에 잘리지 않게 안쪽으로 */
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-2.3, 0.4, 4.5], scale: 0.58, plinth: 0.35, base: 'pedestal' },
  marine: { pos: [2.3, 0.4, 4.5], scale: 0.62, plinth: 0.35, base: 'pedestal' },
  magnus: { pos: [-2.9, 2.4, 0.6], scale: 0.56, plinth: 0.9 },
  eve: { pos: [2.9, 2.4, 0.6], scale: 0.66, plinth: 0.9 },
  steve: { pos: [-3.4, 5.2, -3.0], scale: 0.6, plinth: 1.1 },
  spelunky: { pos: [3.4, 5.2, -3.0], scale: 0.68, plinth: 1.1 },
};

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
/** 객석(92편). 가로: 트로피 뒤 깊은 호(옆이 앞으로 감싸 들어온다), 맨 아래 줄이 석상 머리 위에서 시작한다.
 *  세로: 화면을 채우는 높은 벽(좁은 화면에서 판을 키우려면 거의 빈틈없이 채워야 한다) */
function amphitheaterBase(n: number, portrait: boolean): Slot[] {
  return portrait
    ? layoutAmphitheater(n, { center: new THREE.Vector3(0, 0, 24), rows: 12, r0: 30, rowGap: 0.0, rise: 1.3, y0: 8.2, arc: 0.3, size: 0.92, look: new THREE.Vector3(0, 14, 30) })
    : layoutAmphitheater(n, { center: new THREE.Vector3(0, 0, 10), rows: 5, r0: 16, rowGap: 1.1, rise: 2.0, y0: 8.3, arc: 2.32, size: 1.62, look: new THREE.Vector3(0, 6, 22) });
}

/** 현장 사진(야시로 방송 썸네일)은 비슷한 그림이 이어 붙으면 반복 무늬로 읽힌다(비평 4): 자리를 고르게 흩는다.
 *  슬롯은 줄 순서. 사진 P장을 전체 N칸에 같은 간격으로, 줄마다 반 칸씩 엇갈려 놓는다 */
function spreadPhotos(slots: Slot[], photo: readonly boolean[]): Slot[] {
  const n = slots.length;
  const photos = photo.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const others = photo.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  if (photos.length === 0 || photos.length === n) return slots;
  const step = n / photos.length;
  const photoSlot = new Set<number>();
  photos.forEach((_, k) => {
    let s = Math.min(n - 1, Math.floor((k + 0.5 + (Math.floor(k / 4) % 2) * 0.45) * step));
    while (photoSlot.has(s)) s = (s + 1) % n;
    photoSlot.add(s);
  });
  const out: Slot[] = new Array(n);
  let pi = 0;
  let oi = 0;
  for (let s = 0; s < n; s++) {
    const item = photoSlot.has(s) ? photos[pi++] : others[oi++];
    out[item] = slots[s];
  }
  return out;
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
  swap(pair[0], fl);
  if (pair[1] !== pair[0]) swap(pair[1], fr);
  return out;
}

type Pose = Omit<CamKey, 't'>;
// 카메라(가로·세로). 첫 키(입장 대기 자리)는 run.from에서
const CAM: Record<'wide' | 'tall', { low: Pose; top: Pose; wide: Pose; drift: Pose; late: Pose }> = {
  wide: {
    low: { pos: [0, 1.0, 20.5], look: [0, 3.3, 0], fov: 38 },
    top: { pos: [0, 3.1, 12.2], look: [0, 4.6, 0], fov: 40 },
    // 낮은 와이드: 석상·트로피가 화면 가운데 높이, 객석은 그 위 뒤로 깊은 호(위 60%를 차지한 웹 격자였다)
    wide: { pos: [0, 4.5, 21.5], look: [0, 6.6, -6], fov: 50 },
    drift: { pos: [0, 4.52, 21.0], look: [0, 6.6, -6], fov: 50 },
    late: { pos: [0, 4.56, 20.2], look: [0, 6.6, -6], fov: 50 },
  },
  tall: {
    low: { pos: [0, 1.0, 16.5], look: [0, 4.2, 0], fov: 62 },
    top: { pos: [0, 2.8, 13.0], look: [0, 5.0, 0], fov: 60 },
    wide: { pos: [0, 13.5, 13.4], look: [0, 13.5, -6], fov: 58 },
    drift: { pos: [0, 13.5, 13.1], look: [0, 13.5, -6], fov: 58 },
    late: { pos: [0, 13.5, 12.6], look: [0, 13.5, -6], fov: 58 },
  },
};
/** 계단 크레인(1.7 → 띠 컷): 가까운 컷 사이로 이어지는 하나의 오름 */
function craneAt(c: (typeof CAM)['wide'], t: number): Pose {
  const k = EASE.inOut(clamp01((t - T.descend) / (T.cut1 - T.descend)));
  const a = c.low;
  const b = c.top;
  const p = (u: V | readonly number[], w: V | readonly number[]) => [lerp(u[0], w[0], k), lerp(u[1], w[1], k), lerp(u[2], w[2], k)] as V;
  return { pos: p(a.pos as V, b.pos as V), look: p(a.look as V, b.look as V), fov: lerp(a.fov ?? 38, b.fov ?? 40, k) };
}

/** 받침 둘레 '2026' 띠를 비스듬히, 띠를 따라 옆으로 미끄러진다. k = 0(컷 직후) ~ 1 */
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
  { t: 12.45, a: 0.5, r: 1.85, y: 4.2, ly: 6.1 },
  { t: T.head, a: 0.15, r: 2.3, y: 6.0, ly: 7.0 },
];

/** 쌍마다 한 석상 가까이(상반신이 화면 절반): 석상 앞 안쪽 아래에서 올려다보며 천천히 다가간다. 뒤는 하늘 안개 */
function closeKeys(kit: OpeningKit, k: number, portrait: boolean): CamKey[] {
  const tr = TIERS[k];
  const s = kit.statues[tr.hero];
  const [t0, t1] = tr.close;
  if (!s) return [];
  s.group.updateMatrixWorld();
  const scale = (portrait ? PLACE_TALL : PLACE_WIDE)[tr.hero].scale ?? 1;
  const H = s.def.height * scale;
  // 바라볼 점: 상반신 가운데(받침 위 키의 62%)
  const look = new THREE.Vector3(0, s.plinthTop + H * 0.62, 0).applyMatrix4(s.group.matrixWorld);
  // 석상이 보는 방향에서 계단 가운데 쪽으로 30° 돌린 쪽에 선다
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(s.group.matrixWorld);
  fwd.y = 0;
  fwd.normalize();
  const side = Math.sign(s.group.position.x) || 1;
  fwd.applyAxisAngle(new THREE.Vector3(0, 1, 0), side * tr.yaw * (portrait ? 0.6 : 1));
  const fov = portrait ? 34 : 24;
  // 상반신(키의 절반)이 화면 높이 절반 → 거리
  const d = (0.5 * H) / Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (portrait ? 1.3 : 1);
  const at = (dist: number, lift: number) => look.clone().addScaledVector(fwd, dist).add(new THREE.Vector3(0, -H * lift, 0));
  // 프레임 가운데에서 석상이 바라보는 쪽으로 여백을 두게 조금 비켜 본다
  const lookOff = (u: number) => look.clone().add(new THREE.Vector3(side * H * 0.05 * u, 0, 0));
  return [
    { t: t0, pos: at(d * 1.08, 0.2), look: lookOff(1), fov, focus: d * 1.08, aperture: 0.0003, cut: true },
    { t: t1 - 0.001, pos: at(d * 0.96, 0.14), look: lookOff(0.6), fov, focus: d * 0.96, aperture: 0.0003, ease: EASE.linear },
  ];
}

let cache: { kit: OpeningKit; from: OpeningRun['from']; portrait: boolean; path: CameraPath } | null = null;

function buildPath(kit: OpeningKit, run: OpeningRun): CameraPath {
  if (cache && cache.kit === kit && cache.from === run.from && cache.portrait === run.portrait) return cache.path;
  const c = run.portrait ? CAM.tall : CAM.wide;
  const crane = (t: number, cut = false): CamKey => ({ t, ...craneAt(c, t), ease: EASE.linear, cut });
  const keys: CamKey[] = [
    { t: 0, pos: run.from.pos.clone(), look: run.from.look.clone(), fov: run.from.fov, aperture: 0 },
    { t: T.descend, ...c.low, ease: EASE.inOut },
  ];
  // 크레인 구간 ↔ 가까운 컷
  let from = T.descend;
  TIERS.forEach((tr, k) => {
    keys.push(crane(tr.close[0] - 0.001));
    keys.push(...closeKeys(kit, k, run.portrait));
    from = tr.close[1];
    keys.push(crane(from, true));
  });
  keys.push(crane(T.cut1 - 0.001));
  keys.push(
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
    // 와이드: 트로피에 초점, 객석은 조금 흐리게(깊이)
    { t: T.wide, ...c.wide, focus: run.portrait ? 30 : 21.5, aperture: 0, ease: EASE.inOut },
    { t: T.handoff, ...c.drift, ease: EASE.drift },
    // 대진이 늦으면 시계가 느려진 채 아주 천천히 다가간다
    { t: T.handoff + 8, ...c.late, ease: EASE.drift },
  );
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

const neutral = new THREE.Color(0xfff0dc);
/** 석상마다 림 색 하나(WCS 문법): 첫 림은 석상 색 그대로(흰빛을 섞으면 민트·분홍 파스텔 발광으로 읽혔다), 둘째 림은 중성 흰빛 약하게 */
const RIM: Partial<Record<StatueId, number>> = {
  illaoi: 0x1a7a78, // 짙은 청록(민트 파스텔 → 깊은 바닷빛. 가는 땋은 머리가 림을 통째로 받아 밝은 청록 띠가 됐다)
  marine: 0x3f7cff,
  magnus: 0xff5a2e,
  eve: 0xc25cff,
  steve: 0x5bd04a,
  spelunky: 0xffa040,
};
let rimTuned = new WeakSet<OpeningKit>();
function tuneRims(kit: OpeningKit) {
  if (rimTuned.has(kit)) return;
  rimTuned.add(kit);
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.rim.color.set(RIM[id] ?? s.def.rim);
    s.rim2.color.copy(neutral);
    // 림 원뿔이 석상을 지나 바닥·트로피에 색 웅덩이를 만들었다: 석상 너머 1.5m에서 끊는다
    for (const l of [s.rim, s.rim2]) l.distance = l.position.distanceTo(l.target.position) + 1.5;
    // 정면 키: 따뜻한 흰빛, 옆에서 비껴(결이 선다)
    s.key.color.set(0xffe2bf);
  }
}
/** 석상마다 림 세기 보정(평평한 면이 많은 석상은 낮게, 어둠에 묻힌 뒤 쌍은 높게) */
const RIM_GAIN: Record<StatueId, number> = { illaoi: 0.3, marine: 0.5, magnus: 0.7, eve: 0.45, steve: 2.4, spelunky: 1.5 };
const KEY_GAIN: Record<StatueId, number> = { illaoi: 0.7, marine: 1.0, magnus: 1.3, eve: 1.3, steve: 1.8, spelunky: 1.6 };

/** 매크로 동안 계단·바닥 대리석의 환경 반사를 끈다(띠 아래 회색 세로 번짐 = 라이트 카드가 대리석에 비친 것) */
type EnvRec = { m: THREE.MeshStandardMaterial; envI: number; rough: number; cc: number };
let stageMats: { kit: OpeningKit; list: EnvRec[] } | null = null;
function stageMarble(kit: OpeningKit): EnvRec[] {
  if (stageMats && stageMats.kit === kit) return stageMats.list;
  const list: EnvRec[] = [];
  const seen = new Set<THREE.Material>();
  const kitRoot = kit.ctx.scene.getObjectByName('opening-kit');
  for (const o of kit.ctx.scene.children) {
    if (o === kitRoot || o === kit.ctx.trophy) continue;
    o.traverse((x) => {
      const mesh = x as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        const s = m as THREE.MeshStandardMaterial;
        if (seen.has(m) || !s.isMeshStandardMaterial || s.metalness > 0.5) continue;
        seen.add(m);
        list.push({ m: s, envI: s.envMapIntensity, rough: s.roughness, cc: (s as THREE.MeshPhysicalMaterial).clearcoat ?? 0 });
      }
    });
  }
  stageMats = { kit, list };
  return list;
}

/** 매크로(k)에서 대리석을 덜 매끈하게: 매크로 키가 매끈한 단 윗면에 길게 비친 회색 세로 번짐을 넓고 흐린 빛 웅덩이로.
 *  clearcoat는 0으로 내리지 않는다(정의가 바뀌어 셰이더를 다시 만든다) */
function setMarble(r: EnvRec, k: number) {
  r.m.envMapIntensity = r.envI * (1 - 0.95 * k);
  r.m.roughness = lerp(r.rough, Math.max(r.rough, 0.42), k);
  if (r.cc > 0) (r.m as THREE.MeshPhysicalMaterial).clearcoat = lerp(r.cc, r.cc * 0.02, k);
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
  for (const r of stageMarble(kit)) setMarble(r, 0);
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
  const base = spreadPhotos(jitter(amphitheaterBase(f.count, run.portrait), run.portrait ? 0.12 : 0.28, 0.04), f.items.map((it) => !!it.photo));
  seats = { kit, key, portrait: run.portrait, slots: run.pair ? seatPair(base, run.pair) : base };
  return seats.slots;
}

const tmpSlots: Slot[] = [];

function choreograph(t: number, kit: OpeningKit, run: OpeningRun) {
  const g = kit.ctx.gains;
  tuneRims(kit);
  kit.camera.path = buildPath(kit, run);
  kit.camera.portraitFov = 1;
  const ct = closeTier(t);
  const inClose = ct >= 0;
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
  // 이음 직전 무대가 물러난다(대결 화면 바탕처럼 어둡게): 두 판만 남아 카드 자리로
  const exitK = smooth(T.handoff - 1.1, T.handoff - 0.05, t);
  // 트로피 조명: 1 → 0.2(조명 내림) → 0.7(꼭대기 금선 뒤) → 매크로 0.03 → 와이드 0.5
  let lights = lerp(1, 0.2, dim);
  lights = lerp(lights, 0.7, relight);
  lights = lerp(lights, 0.03, macroIn);
  lights = lerp(lights, 0.5, macroOut);
  // 가까운 컷: 트로피 위 조명이 석상 뒤 하늘에 번지지 않게 낮춘다
  if (inClose) lights *= 0.5;
  g.lights = run.portrait ? lights * lerp(1, 0.55, dim) : lights;
  g.halo = lerp(lerp(1, 0, dim), 0.55, wideK) * (1 - macro);
  // ── 단 금선: 내려간 뒤 아래 단부터 가운데에서 양옆으로 ──
  const edges = kit.ctx.stairEdges;
  for (let i = 0; i < edges.length; i++) {
    const at = LINE_AT[i] ?? LINE_AT[LINE_AT.length - 1];
    const draw = EASE.out(clamp01((t - at) / LINE_DRAW));
    const off = 1 - dim;
    // 그어지는 동안 한 번 밝았다(2.45) 1.25에 머문다
    const on = draw * (1.25 + 1.2 * Math.exp(-Math.pow((t - at - LINE_DRAW * 0.7) / 0.3, 2)));
    g.stairs[i] = t < at ? off : Math.max(on, off * (1 - draw));
    edges[i].scale.x = t < at ? 1 : Math.max(0.001, draw);
    edges[i].scale.y = edges[i].scale.z = lerp(1, 1.7, dim);
  }
  kit.stairEdge = lerp(1, 0, macro) * lerp(1, 0.75, wideK) * (1 - exitK);
  // ── 석상: 층 금선이 끝에 닿으면 그 쌍의 림 ──
  const statueOn = (t >= 1.5 && t < T.cut1) || t >= T.macroOut[0] + 0.25;
  // 가까운 컷에서는 카메라와 주인공 사이에 든 석상을 숨긴다(컷이라 사라지는 순간은 보이지 않는다. 앞 쌍 어깨가 전경을 가렸다)
  const camAt = inClose ? buildPath(kit, run).sample(t).pos : null;
  const heroDist = camAt ? kit.statues[TIERS[ct].hero]?.group.position.distanceTo(camAt) ?? Infinity : Infinity;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    const blocks = camAt !== null && id !== TIERS[ct].hero && s.group.position.distanceTo(camAt) < heroDist;
    showStatue(kit, id, statueOn && !blocks);
    const k = TIER_OF.get(id) ?? 0;
    const wake = smooth(tierAt(k), tierAt(k) + 0.7, t);
    // 깨어날 때 림이 한 번 차오르고(1.3) 1에 머문다
    const swell = 1 + 0.3 * Math.exp(-Math.pow((t - tierAt(k) - 0.7) / 0.45, 2));
    const hero = inClose && TIERS[ct].hero === id;
    // 크레인(올려다봄): 림 세게, 키 낮게(윤곽 + 어둡지만 결이 보이는 몸). 가까운 컷: 결이 서게 옆 키를 올린다. 와이드: 둘 다 중간
    const rimMul = hero ? 1.5 : lerp(1.9, 1.3, wideK);
    const keyMul = hero ? 0.6 : lerp(0.2, 0.34, wideK);
    s.rimLevel = wake * swell * (1 - macro) * rimMul * RIM_GAIN[id] * (1 - exitK * 0.85);
    s.keyLevel = wake * keyMul * KEY_GAIN[id] * (1 - macro) * (1 - exitK * 0.85);
    s.glowLevel = 0;
  }
  kit.fill.intensity = lerp(0.1, 0.3, wideK) * (1 - macro) * (inClose ? 0.4 : 1) * (1 - exitK);
  // 역광 한 번(WCS): 기둥을 타고 오르는 동안 트로피 뒤 위에서. 거울 같은 기둥 대부분이 검었다(비평 7)
  const climbK = smooth(T.cut2, T.cut2 + 0.4, t) * (1 - smooth(T.head - 0.2, T.head + 0.5, t));
  kit.burst.position.set(0.8, 9.5, -7.5);
  kit.burst.target.position.set(0, 5.2, 0);
  kit.burst.target.updateMatrixWorld();
  // 세게 켜면 거울 같은 기둥에 점 하이라이트가 하얗게 날았다(d5): 아주 약하게, 윤곽만
  kit.burst.intensity = 40 * climbK;
  // 뒤 하늘 안개: 올려다본 석상 윤곽이 산다. 매크로에서 끄고 와이드에서 낮게
  kit.backdrop.level = lerp(lerp(0, 1.0, smooth(0.6, 2.2, t)), 0.4, wideK) * (1 - macro) * (1 - exitK);
  kit.floorReflect = lerp(lerp(1, run.portrait ? 0.06 : 0.2, dim), run.portrait ? 0.06 : 0.15, wideK) * (1 - macro);
  kit.bloomThreshold = 1.05;
  kit.exposure = lerp(1, 0.82, smooth(1.5, 3.0, t)) * lerp(1, 1.2, macroIn) * lerp(1, 1.04, macroOut) * lerp(1, 0.55, exitK);
  if (kit.engraving) kit.engraving.visible = true;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  // 매크로 동안 대리석 환경 반사를 끈다(띠 아래 회색 세로 번짐)
  for (const r of stageMarble(kit)) setMarble(r, macro);
  // 매크로 키: 띠는 왼쪽 앞 위에서, 기둥은 뒤 옆 위에서 약하게(기둥 대부분이 검었다)
  const mk = kit.macroKey;
  if (t < T.cut2) {
    mk.position.set(-1.53, 3.16, 2.68);
    mk.target.position.set(0.5, 1.76, 1.08);
    kit.macroKeyGain = 0.3;
    kit.envGain = 1;
  } else {
    mk.position.set(-3.2, 8.5, -2.6);
    mk.target.position.set(0, 4.6, 0);
    kit.macroKeyGain = 0;
    kit.envGain = 2.0;
  }
  mk.target.updateMatrixWorld();
  // ── 92편 객석 ──
  const f = kit.posters;
  if (!f) return;
  const seat = seatsFor(kit, run, t);
  f.group.visible = t >= T.postersOn - 0.05;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const s of seat) {
    yMin = Math.min(yMin, s.p.y);
    yMax = Math.max(yMax, s.p.y);
  }
  for (let i = 0; i < f.count; i++) {
    // 아래 줄부터 맨 위 줄까지, 줄 안에서는 가운데부터
    const ti = T.postersOn + ((seat[i].p.y - yMin) / Math.max(1e-3, yMax - yMin)) * T.postersSweep + Math.abs(seat[i].p.x) * 0.012;
    const k = smooth(ti, ti + 0.45, t);
    // 현장 사진 칸은 조금 낮게(같은 얼굴 썸네일이 앞으로 튀었다)
    f.lit[i] = k * (1 + 0.3 * Math.exp(-Math.pow((t - ti - 0.45) / 0.3, 2))) * (f.items[i]?.photo ? 0.78 : 1);
    f.trim[i] = 0;
  }
  f.uniforms.level.value = lerp(0.5, 0.88, wideK);
  f.uniforms.sat.value = lerp(0.55, 0.78, wideK);
  // 트로피 앞 위 점광 하나로 객석을 비춘다(가운데가 밝고 가장자리로 물러난다)
  f.uniforms.keyMix.value = 1;
  f.uniforms.keyPos.value.set(0, run.portrait ? 12 : 9.5, 5);
  f.uniforms.keyRange.value = run.portrait ? 20 : 24;
  // ── 이음: 앞줄 가운데 두 판이 카드 자리로 ──
  if (tmpSlots.length !== f.count) {
    tmpSlots.length = 0;
    for (let i = 0; i < f.count; i++) tmpSlots.push({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 });
  }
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
      // 돌 판 테두리를 그림 면 크기로 줄여 DOM 카드와 같은 크기에 닿는다
      f.trim[i] = smooth(0.35, 0.9, k);
    }
    f.blend(tmpSlots, tmpSlots, 1);
    const pk = smooth(T.pairFrom, T.pairFrom + 0.8, t);
    for (let i = 0; i < f.count; i++) {
      if (i === a || i === b) f.lit[i] = Math.max(f.lit[i], lerp(1, 1.25, pk)) / lerp(1, 0.55, exitK);
      else f.lit[i] *= lerp(1, 0.55, pk) * (1 - 0.8 * exitK);
    }
    f.uniforms.sat.value = lerp(f.uniforms.sat.value, 1, pk * 0.5);
  } else f.blend(seat, seat, 1);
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
  stageMats = null;
  rimTuned = new WeakSet();
}
