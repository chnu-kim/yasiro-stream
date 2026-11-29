// 오프닝 4차 O4-14 "일라오이의 신상에서 트로피로: 한 명이 먼저" (13.2초, 시작하기 → 첫 판). 손질 판(비평 고칠 목록 1~9).
// 근거: research4/synthesis.md O4-14 절, cand4/O4-14/critique.md, 포켓몬 WCS 2022 석상 구간(부분 → 둘씩 → 모두 모인 와이드, 석상마다 색 하나).
//   0.0–0.6   위촉장이 닫히는 동안 무대 조명이 내려간다. 입장 벽·빛줄기는 아주 옅게 남는다(빈 검정이 아니게)
//   0.3–1.8   입장 자리에서 왼쪽 앞 일라오이가 높이 든 금 신상 곁을 스쳐(화면 왼쪽 1/4, 초점 밖 전경) 트로피 받침으로 날아든다
//   1.8–3.0   받침 '2026 · YASIRO GAME AWARDS' 각인 띠 drift
//   3.0–4.3   비틀린 기둥을 돌며 머리까지 오른다
//   4.3–5.0   머리(꿀붕이)에서 천천히 물러난다
//   5.0–7.4   석상 둘씩 세 컷(0.8초씩): 왼쪽(일라오이·스티브) → 오른쪽(해병·이브) → 트로피 뒤 양옆(매그너스·스펠렁키).
//             컷이 바뀔 때 그 둘의 림이 켜진다(석상마다 색 하나 + 약한 따뜻한 키)
//   6.6–8.6   셋째 컷에서 그대로 크레인으로 올라 물러나 와이드. 7.5부터 뒤 벽 92편이 가운데부터 켜진다
//   8.5–12.2  92편 + 석상 여섯 + 트로피 와이드(모두 보임 약 3.6초). 세로 화면은 석상 와이드 뒤 위로 올라 92편 벽을 정면으로
//   12.2–13.2 첫 판 두 장이 벽에서 빠져나와 카드 자리로 와 13.2에 DOM 카드
// 빛은 결과만 보인다(화면 안 광원·흰 섬광·2D 효과 없음).
import * as THREE from 'three';
import { CameraPath, EASE, macroOrbit, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, layoutCylinder } from './index';
import type { StatueInstance, StatuePlacement } from './index';

type V = [number, number, number];

/** 화면 사각형(px, 캔버스 기준)과 캔버스 크기 */
export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(없으면 -1). 대진이 오기 전에는 null */
  pair: [number, number] | null;
  /** DOM 카드 그림 상자(캔버스 좌표, px)와 캔버스 크기. MatchScreen이 마운트되면 채운다 */
  rects: { a: CardRect; b: CardRect; vw: number; vh: number } | null;
  /** 이음 준비가 끝났나(대진 도착 + 카드 자리 잼). 아니면 마지막 와이드를 늘려 기다린다 */
  ready: boolean;
}

/** 비트 시각(오프닝 시계, 초) */
const T = {
  down: 0.6,
  go: 0.3,
  /** 신상 곁을 스치는 순간 */
  pass: 1.0,
  band: 1.8,
  bandEnd: 3.0,
  head: 4.3,
  headEnd: 5.0,
  cut1: 5.0,
  cut2: 5.8,
  cut3: 6.6,
  wide: 8.6,
  posters: 7.5,
  /** 세로: 석상 와이드에서 92편 벽으로 오르기 */
  rise: 8.6,
  riseEnd: 9.6,
  handoff0: 12.2,
  handoff: 13.2,
};

export const O4_14 = {
  id: 'O4-14',
  /** DOM 카드가 겹쳐 나타나는 시각(오프닝 시계) */
  handoffAt: T.handoff,
  /** 대진을 기다리기 시작하는 시각(와이드 안) */
  holdAt: 11.6,
  length: T.handoff,
};

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 가로 배치: 트로피 양옆 셋씩, 앞 바깥(크고 낮게) → 가운데 옆 → 트로피 뒤 안쪽(작고 높게)의 V. 화면에서 여섯이 겹치지 않게
 *  가로 위치(x / 거리)를 ±0.62·±0.45·±0.26으로 벌렸다(비평 5: 스티브가 안 보이고 이브가 작았다). 단상(x ±9, z −5.9..5.1)을 피한다.
 *  일라오이는 왼쪽 앞(오프닝 첫머리에 신상 곁을 스친다), 거울 배치라 신상을 안쪽(트로피 쪽) 손에 든다 */
const RING: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-11.9, 0, 5.9], scale: 1.18, plinth: 0.55, base: 'pedestal', face: [-2, 0, 30], mirror: true },
  steve: { pos: [-12.9, 0, -1.2], scale: 1.1, plinth: 1.25, base: 'pedestal', face: [0, 0, 30] },
  magnus: { pos: [-9.6, 0, -8.6], scale: 1.32, plinth: 1.9, base: 'pedestal', face: [2, 0, 30] },
  marine: { pos: [11.9, 0, 5.9], scale: 1.45, plinth: 0.55, base: 'pedestal', face: [2, 0, 30] },
  eve: { pos: [12.9, 0, -1.2], scale: 1.52, plinth: 1.25, base: 'pedestal', face: [0, 0, 30] },
  spelunky: { pos: [9.6, 0, -8.6], scale: 1.42, plinth: 1.9, base: 'pedestal', face: [-2, 0, 30] },
};

/** 세로 배치: 세 층(앞 낮게 크게 → 뒤 높게). 화면 폭에 두 줄로 들어가게 좁게 쌓는다(비평 8: 다섯이 1/4 미만, 일라오이 잘림) */
const TOWER: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-3.7, 0, 9.2], scale: 1.05, plinth: 0.4, base: 'pedestal', face: [-1, 0, 30], mirror: true },
  marine: { pos: [3.8, 0, 9.0], scale: 1.25, plinth: 0.4, base: 'pedestal', face: [1, 0, 30] },
  steve: { pos: [-5.6, 0, 1.4], scale: 1.0, plinth: 2.2, base: 'pedestal', face: [0, 0, 30] },
  eve: { pos: [5.6, 0, 1.4], scale: 1.35, plinth: 2.2, base: 'pedestal', face: [0, 0, 30] },
  magnus: { pos: [-5.0, 0, -7.0], scale: 1.15, plinth: 3.7, base: 'pedestal', face: [1, 0, 30] },
  spelunky: { pos: [5.0, 0, -7.0], scale: 1.25, plinth: 3.7, base: 'pedestal', face: [-1, 0, 30] },
};

export function placementFor(portrait: boolean): Record<StatueId, StatuePlacement> {
  return portrait ? TOWER : RING;
}

/** 컷 순서(둘씩): 왼쪽 앞·옆 → 오른쪽 앞·옆 → 트로피 뒤 양옆 */
const PAIRS: [StatueId, StatueId][] = [
  ['illaoi', 'steve'],
  ['marine', 'eve'],
  ['magnus', 'spelunky'],
];
const CUT_AT = [T.cut1, T.cut2, T.cut3];

/** 석상마다 림 색 하나(WCS 문법: 진한 색 하나 + 약한 따뜻한 키). 둘째 림도 같은 색 */
const RIM_COLOR: Record<StatueId, number> = {
  illaoi: 0x22c7a0,
  steve: 0x58e04a,
  magnus: 0xff3b2a,
  eve: 0xd84bd8,
  marine: 0x3a78ff,
  spelunky: 0xff8a1e,
};
/** 림 세기(키트 rimGain 위에 곱). 평평한 면이 많은 석상(스티브·스펠렁키)은 덜 */
const RIM_GAIN: Record<StatueId, number> = { illaoi: 2.6, steve: 5.0, magnus: 2.2, eve: 1.6, marine: 2.0, spelunky: 2.4 };
/** 돌 몸통 확산 키(넓은 원뿔, 앞 옆 위) */
const KEY_GAIN: Record<StatueId, number> = { illaoi: 0.55, steve: 0.5, magnus: 0.55, eve: 0.6, marine: 0.5, spelunky: 0.55 };

/** 92편 벽: 입장 포스터 벽 자리(트로피 뒤 z ≈ −16, 반지름 30 오목 원통). 가로는 석상·트로피 머리 위로 4줄×23,
 *  세로는 단상 뒤 높이 12줄×8(카메라가 올라가 정면으로 본다) */
export function posterLayout(n: number, portrait: boolean): Slot[] {
  if (portrait) return layoutCylinder(n, { radius: 34, rows: 12, size: 1.62, gap: 0.14, center: new THREE.Vector3(0, 0, 28), y0: 10.2, eye: 21, lean: 0.9, depth: 0.12, tilt: 0.02 });
  return layoutCylinder(n, { radius: 30, rows: 4, size: 1.78, gap: 0.16, center: new THREE.Vector3(0, 0, 14), y0: 8.1, eye: 9, lean: 0.25, depth: 0.25, tilt: 0.025 });
}

const lerpV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const orbitY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const toV = (v: THREE.Vector3): V => [v.x, v.y, v.z];

// 와이드(가로·세로)
const WIDE: CamKey & { pos: V; look: V } = { t: T.wide, pos: [0, 8.6, 27.5], look: [0, 6.6, -6], fov: 40, focus: 30, aperture: 0 };
const WIDE_END: V = [0, 8.5, 26.4];
/** 세로: 석상 세 층 와이드 */
const WIDE_T: CamKey & { pos: V; look: V } = { t: T.wide, pos: [0, 10.0, 30.5], look: [0, 5.4, 0], fov: 62, focus: 28, aperture: 0 };
/** 세로: 92편 벽 정면(머리 위로 올라 본다) */
const WALL_T: CamKey & { pos: V; look: V } = { t: T.riseEnd, pos: [0, 24.0, 16.5], look: [0, 23.8, -6], fov: 72, focus: 23, aperture: 0 };
const WALL_T_END: V = [0, 24.0, 15.9];
/** 받침 '2026' 띠를 비스듬히(왼쪽에서). 띠를 따라 0.32rad 돈다 */
const BAND: CamKey & { pos: V; look: V } = { t: 0, pos: [-1.66, 1.92, 1.5], look: [-0.64, 1.76, 0.98], fov: 30, focus: 1.14, aperture: 0.0012 };

/** 카드 평면 거리(m) */
const CARD_D = 3;

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  path: CameraPath;
  layout: Slot[];
  pairKey: string;
  cardsKey: string;
  cards: [Slot | null, Slot | null] | null;
  handCam: THREE.Vector3 | null;
  keyHome: Map<StatueId, THREE.Vector3>;
  /** 신상 중심(월드) */
  idol: THREE.Vector3;
  from: { pos: V; look: V; fov: number };
  lastT: number;
}
let cache: Cache | null = null;

/** 석상 몸 중심·위·아래(월드) */
function statueSpan(s: StatueInstance) {
  const sc = s.mesh?.scale.x ?? 1;
  const base = s.group.position.clone();
  base.y = s.plinthTop;
  const top = base.clone();
  top.y += s.def.height * sc;
  return { base, top, mid: base.clone().lerp(top, 0.55), h: s.def.height * sc };
}

/** 석상 둘을 아래에서 올려다보는 짧은 컷(0.8초, 옆으로 미끄러지며 조금 다가간다). 컷 앞 키는 cut */
function pairKeys(kit: OpeningKit, ids: [StatueId, StatueId], t0: number, t1: number, portrait: boolean, i: number): CamKey[] {
  const a = kit.statues[ids[0]];
  const b = kit.statues[ids[1]];
  if (!a || !b) return [];
  const A = statueSpan(a);
  const B = statueSpan(b);
  const mid = A.mid.clone().lerp(B.mid, 0.5);
  // 보는 방향: 둘의 가운데에서 객석 쪽(트로피 쪽으로 조금)
  // 안쪽 앞(무대 쪽)에서 비스듬히: 객석 쪽에서 보면 앞 석상이 뒤 석상을 가렸다
  const viewer = new THREE.Vector3(0, 0, portrait ? 16 : 9);
  const out = viewer.clone().sub(mid).setY(0).normalize();
  if (i === 2) out.set(0, 0, 1);
  const side = new THREE.Vector3(0, 1, 0).cross(out).normalize();
  // 둘을 다 넣는 거리: 높이(세로 화각)와 옆 간격(가로 화각)
  const vf = THREE.MathUtils.degToRad(portrait ? 56 : 38);
  const aspect = portrait ? 0.46 : 2.05;
  const hHalf = Math.tan(vf / 2);
  const sep = Math.abs(A.mid.clone().sub(B.mid).dot(side)) + 3.2;
  const tall = Math.max(A.top.y, B.top.y) - Math.min(A.base.y, B.base.y) + 0.8;
  let d = Math.max(tall / (2 * hHalf) * 1.22, sep / (2 * hHalf * aspect) * 1.02);
  if (i === 2) d = Math.max(d, 21);
  const cam = mid.clone().addScaledVector(out, d);
  cam.y = i === 2 ? 1.9 : Math.max(0.9, Math.min(A.base.y, B.base.y) + 0.3);
  const look = mid.clone();
  look.y = mix(Math.min(A.base.y, B.base.y), Math.max(A.top.y, B.top.y), 0.56);
  const slide = side.clone().multiplyScalar(i === 1 ? -0.7 : 0.7);
  const fov = portrait ? 56 : 38;
  const c0 = cam.clone().addScaledVector(slide, -1).addScaledVector(out, 0.5);
  const c1 = cam.clone().addScaledVector(slide, 1).addScaledVector(out, -0.6);
  return [
    { t: t0, pos: toV(c0), look: toV(look), fov, focus: d, aperture: 0, cut: true },
    { t: t1, pos: toV(c1), look: toV(look.clone().addScaledVector(slide, 0.3)), fov, focus: d, aperture: 0, ease: EASE.linear },
  ];
}

function buildPath(kit: OpeningKit, portrait: boolean, idol: THREE.Vector3, from: Cache['from']): CameraPath {
  const H = T.handoff;
  const keys: CamKey[] = [];
  keys.push({ t: 0, pos: from.pos, look: from.look, fov: from.fov, focus: 18, aperture: 0 });
  keys.push({ t: T.go, pos: from.pos, look: from.look, fov: from.fov, focus: 18, aperture: 0, ease: EASE.linear });
  // 신상 곁을 스친다: 카메라는 신상 오른쪽 아래를 지나고, 신상은 화면 왼쪽 위 1/4에 초점 밖으로(초점은 이미 트로피)
  const trophyBand = new THREE.Vector3(0, 2.2, 0);
  const passPos = portrait ? new THREE.Vector3(idol.x * 0.5 + 0.4, idol.y - 1.0, idol.z + 3.6) : new THREE.Vector3(idol.x * 0.6, idol.y - 0.9, idol.z + 4.0);
  // 바라볼 점: 트로피 받침과 신상 사이(신상이 화면 왼쪽 가장자리)
  const toIdol = idol.clone().sub(passPos).normalize();
  const toBand = trophyBand.clone().sub(passPos).normalize();
  const passLook = passPos.clone().addScaledVector(toBand.multiplyScalar(0.36).addScaledVector(toIdol, 0.64).normalize(), 10);
  const fovPass = portrait ? 50 : 40;
  keys.push({ t: T.pass, pos: toV(passPos), look: toV(passLook), fov: fovPass, focus: passPos.distanceTo(trophyBand), aperture: 0.0009, ease: EASE.inOut });
  const bandFov = portrait ? 50 : BAND.fov!;
  const pre: V = lerpV(toV(passPos), BAND.pos, 0.6);
  pre[1] = mix(passPos.y, BAND.pos[1], 0.75) + 0.3;
  keys.push({ t: (T.pass + T.band) / 2 + 0.05, pos: pre, look: [-0.4, 2.9, 0.2], fov: mix(fovPass, bandFov, 0.6), focus: 3.2, aperture: 0.0008, ease: EASE.linear });
  keys.push({ ...BAND, t: T.band, fov: bandFov, ease: EASE.out });
  // 각인 띠 drift(띠를 따라 앞쪽으로 0.32rad)
  keys.push({ ...BAND, t: T.bandEnd, pos: orbitY(BAND.pos, 0.32), look: orbitY(BAND.look, 0.32), fov: bandFov, ease: EASE.drift });
  // 비틀린 기둥을 돌며 머리까지 오른다
  const orb = macroOrbit([0, 4.4, 0], { t0: T.bandEnd + 0.2, t1: T.head, from: -22, to: -2, r0: 2.35, r1: 2.75, y0: 2.6, y1: 6.2, fov: portrait ? 52 : 36, aperture: 0.0011, steps: 6 });
  orb.forEach((k, i) => {
    const f = i / (orb.length - 1);
    k.look = [0, mix(3.0, 6.5, f), 0];
    k.focus = 2.4 + 0.35 * f;
    if (i === 0) k.ease = EASE.inOut;
  });
  keys.push(...orb);
  // 머리(꿀붕이)에서 천천히 물러난다
  keys.push({ t: T.headEnd, pos: [-0.25, 6.45, portrait ? 5.6 : 4.4], look: [0, 6.45, 0], fov: portrait ? 52 : 36, focus: portrait ? 5.6 : 4.4, aperture: 0.0008, ease: EASE.drift });
  // 둘씩 세 컷
  PAIRS.forEach((ids, i) => {
    const t0 = CUT_AT[i];
    const t1 = i < 2 ? CUT_AT[i + 1] - 0.001 : T.cut3 + 0.8;
    keys.push(...pairKeys(kit, ids, t0, t1, portrait, i));
  });
  // 셋째 컷에서 크레인으로 올라 물러나 와이드
  const W = portrait ? WIDE_T : WIDE;
  keys.push({ ...W, t: T.wide, ease: EASE.inOut });
  if (portrait) {
    // 석상 와이드 → 머리 위로 올라 92편 벽 정면
    keys.push({ ...W, t: T.rise, pos: lerpV(W.pos, [0, 10.3, 29.4], 1), ease: EASE.linear });
    keys.push({ ...WALL_T, t: T.riseEnd + 0.4, ease: EASE.inOut });
    keys.push({ ...WALL_T, t: H, pos: WALL_T_END, ease: EASE.linear });
    keys.push({ ...WALL_T, t: H + 4, pos: lerpV(WALL_T.pos, WALL_T_END, 1.6), ease: EASE.linear });
  } else {
    keys.push({ ...W, t: H, pos: WIDE_END, ease: EASE.linear });
    keys.push({ ...W, t: H + 4, pos: lerpV(W.pos, WIDE_END, 1.6), ease: EASE.linear });
  }
  return new CameraPath(keys);
}

/** DOM 카드 사각형 → 이음 시각 카메라 앞 D m 평면의 판 자리. 그림 면(판 폭 0.94배)이 카드 그림 상자와 같게 */
function cardSlots(kit: OpeningKit, path: CameraPath, rects: NonNullable<OpeningRun['rects']>): [Slot, Slot] {
  const D = CARD_D;
  const cam = cameraAt(kit, path, T.handoff, rects.vw / rects.vh);
  const fwd = new THREE.Vector3();
  cam.getWorldDirection(fwd);
  const worldH = 2 * D * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const one = (r: CardRect): Slot => {
    const nx = ((r.x + r.w / 2) / rects.vw) * 2 - 1;
    const ny = 1 - ((r.y + r.h / 2) / rects.vh) * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = cam.position.clone().addScaledVector(dir, D / dir.dot(fwd));
    const hWorld = (r.h / rects.vh) * worldH;
    return { p, q: cam.quaternion.clone(), s: (hWorld * 0.75) / 0.94 };
  };
  return [one(rects.a), one(rects.b)];
}

function cameraAt(kit: OpeningKit, path: CameraPath, t: number, aspect: number) {
  const smp = path.sample(t);
  const cam = new THREE.PerspectiveCamera(smp.fov * (kit.portrait ? kit.camera.portraitFov : 1), aspect, 0.1, 200);
  cam.position.copy(smp.pos);
  cam.lookAt(smp.look);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

/** 벽에서 카드 두 장 쪽에 가까운 자리를 첫 판 두 편에 준다(화면 안쪽 판끼리 바꿔, 날아오는 판이 화면 밖에서 오지 않게). 포스터가 보이기 전에만 부른다 */
function assignPair(c: Cache, kit: OpeningKit, pair: [number, number], rects: OpeningRun['rects']) {
  const aspect = rects ? rects.vw / rects.vh : kit.ctx.camera.aspect;
  const cam = cameraAt(kit, c.path, T.handoff0, aspect);
  const targets = rects
    ? [rects.a, rects.b].map((r) => new THREE.Vector2(((r.x + r.w / 2) / rects.vw) * 2 - 1, 1 - ((r.y + r.h / 2) / rects.vh) * 2))
    : [new THREE.Vector2(-0.3, 0), new THREE.Vector2(0.3, 0)];
  const used = new Set<number>();
  pair.forEach((idx, j) => {
    if (idx < 0) return;
    let best = -1;
    let bestD = 1e9;
    c.layout.forEach((sl, i) => {
      if (used.has(i) || i === pair[1 - j]) return;
      const n = sl.p.clone().project(cam);
      // 화면 가장자리 판은 피한다(세로: 왼쪽 판이 날아오다 잘렸다, 비평 8)
      const edge = Math.max(0, Math.abs(n.x) - 0.6) * 4 + Math.max(0, Math.abs(n.y) - 0.7) * 4;
      const d = Math.hypot((n.x - targets[j].x) * 0.8, n.y - targets[j].y * 0.3 - (kit.portrait ? 0 : 0.35)) + edge;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0 || best === idx) return;
    used.add(best);
    const tmp = c.layout[idx];
    c.layout[idx] = c.layout[best];
    c.layout[best] = tmp;
  });
}

// ── 뒤 벽(92편이 걸리는 어두운 돌 벽, 바닥까지): 평평한 청록 하늘 대신 바닥에서 올라오는 옅은 안개(비평 6) ──
const BACKWALL_FRAG = /* glsl */ `
uniform float level;
uniform vec3 tint;
varying vec3 vW;
float h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  // 바닥 쪽 안개가 가장 짙고(무대 바닥에서 올라오는 연기) 위로 갈수록 어둡다. 가운데(트로피 뒤)가 조금 밝다
  float fog = exp(-max(vW.y - 0.5, 0.0) * 0.16);
  float mid = exp(-pow(vW.x / 22.0, 2.0));
  float cl = 0.55 * n(vW * 0.09 + vec3(0.0, -0.0, 0.0)) + 0.3 * n(vW * 0.21 + 3.0) + 0.15 * n(vW * 0.5 + 7.0);
  float a = fog * (0.45 + 0.55 * mid) * (0.5 + 0.8 * cl);
  a += (h(gl_FragCoord.xyy) - 0.5) / 255.0;
  gl_FragColor = vec4(tint * a * level, 1.0);
}`;

/** 무대에 뒤 벽을 더한다(키트 준비 전에 불러 예열에 들어가게). AwardsStage·실험 페이지가 키트를 만든 직후 부른다 */
export function extendO414(kit: OpeningKit) {
  const root = kit.backdrop.mesh.parent;
  if (!root || root.getObjectByName('o414-backwall')) return;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: true,
    uniforms: { level: { value: 0 }, tint: { value: new THREE.Color(0.11, 0.1, 0.12) } },
    vertexShader: 'varying vec3 vW;\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: BACKWALL_FRAG,
  });
  // 원통 안쪽(반지름 36, 중심 z 14): 92편 벽(반지름 30·34) 뒤에서 바닥부터 위까지
  const geo = new THREE.CylinderGeometry(37, 37, 60, 96, 1, true, Math.PI * 0.5, Math.PI);
  geo.translate(0, 30, 0);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, -0.05, 14);
  m.name = 'o414-backwall';
  m.renderOrder = -5;
  m.visible = false;
  root.add(m);
  kit.backdrop.mesh.userData.o414Wall = m;
}

function backWall(kit: OpeningKit): THREE.Mesh | null {
  return (kit.backdrop.mesh.userData.o414Wall as THREE.Mesh | undefined) ?? null;
}

/** 매 프레임. run은 앱이 채운다 */
export function choreographO414(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = kit.portrait;
  if (!cache || cache.kit !== kit || cache.portrait !== portrait || t < cache.lastT - 0.5) {
    const cam = kit.ctx.camera;
    const look = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(20).add(cam.position);
    const from = { pos: toV(cam.position), look: toV(look), fov: cam.fov / (portrait ? kit.camera.portraitFov : 1) };
    const keyHome = new Map<StatueId, THREE.Vector3>();
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const rc = new THREE.Color(RIM_COLOR[id]);
      s.rim.color.copy(rc);
      s.rim2.color.copy(rc);
      // 림 원뿔을 넓혀 실루엣 전체를 감싸게(비평 3: 몸 한쪽 희미한 색으로만 남았다)
      s.rim.angle = 0.38;
      s.rim2.angle = 0.38;
      s.rim.penumbra = 0.7;
      s.rim2.penumbra = 0.7;
      // 빛이 석상을 지나 바닥·계단에 색 웅덩이를 만들지 않게 닿는 거리를 줄인다
      s.rim.distance = 13;
      s.rim2.distance = 13;
      keyHome.set(id, s.key.position.clone());
      if (s.glow.material instanceof THREE.ShaderMaterial) s.glow.material.uniforms.color.value.copy(rc);
    }
    const il = kit.statues.illaoi;
    const idol = il ? il.focus([-1.12, 4.95, 0.15]) : new THREE.Vector3(-8, 6.5, 7);
    const n = kit.posters?.count ?? 0;
    cache = {
      kit,
      portrait,
      path: buildPath(kit, portrait, idol, from),
      layout: n ? posterLayout(n, portrait) : [],
      pairKey: '',
      cardsKey: '',
      cards: null,
      handCam: null,
      keyHome,
      idol,
      from,
      lastT: t,
    };
  }
  const c = cache;
  c.lastT = t;
  const g = kit.ctx.gains;

  // ── 구간 ──
  const down = smooth(0, T.down, t);
  const macro = smooth(T.pass, T.band - 0.2, t) * (1 - smooth(T.headEnd - 0.2, T.cut1, t));
  const cuts = t >= T.cut1 ? 1 : 0;
  const wide = smooth(T.cut3 + 0.4, T.wide, t);
  const onTrophy = smooth(T.pass, T.band, t);
  // 입장 재료: 빛줄기·입장 벽은 아주 옅게 남겨 매크로 뒤도 '빈 검정'이 아니게(비평 9). 와이드에서는 92편 벽이 입장 벽 자리를 넘겨받는다
  const TP = portrait ? T.rise + 0.35 : T.posters;
  const keepBack = 1 - smooth(TP - 0.6, TP + 0.4, t);
  g.wall = mix(1, 0.3, down) * (1 - 0.45 * cuts) * keepBack;
  g.beams = mix(1, 0.22, down) * (1 - 0.6 * cuts) * keepBack;
  g.halo = 1 - down;
  g.dust = mix(1, 0.55, down) + 0.5 * cuts;
  g.haze = mix(1, 0.6, down) * (1 - 0.5 * macro) + 0.9 * cuts;
  // 트로피 조명: 매크로 0.12(키트 매크로 키가 맡는다) → 컷 0.18(셋째 컷에서 계단 위 트로피) → 와이드 0.42
  g.lights = mix(1, 0.05, down) * (1 - onTrophy) + 0.25 * smooth(T.go, T.pass + 0.3, t) * (1 - smooth(T.band, T.band + 0.4, t)) + 0.12 * onTrophy * (1 - cuts) + cuts * mix(0.2, 0.42, wide);
  kit.stairEdge = mix(1, 0, down) + 0.25 * cuts;
  kit.floorReflect = mix(1, 0.05, down) + 0.2 * cuts;
  // bloom: 기둥 구간은 문턱을 크게 올린다(비평 2: 매크로 키 정반사가 흰 원반으로 번졌다)
  const pillar = smooth(T.bandEnd - 0.5, T.bandEnd - 0.1, t) * (1 - smooth(T.head - 0.2, T.headEnd, t));
  kit.bloomThreshold = mix(1.1, 1.8, pillar);
  g.lights *= mix(1, 0.4, pillar);
  kit.exposure = mix(1, 0.72, down) * mix(1, 1.2, macro) * (cuts ? 1.15 : 1) * mix(1, 1.3, pillar);
  kit.macro = macro;
  kit.envLevel = mix(1, 0.4, down) * mix(1, 1.15, onTrophy * (1 - cuts)) * mix(1, 4.5, pillar); // 기둥·머리: 매크로 키 대신 긴 라이트 카드 반사띠만(키 정반사가 흰 원반이 됐다, 비평 2)
  kit.marbleEnv = mix(mix(1, 0.35, down), 0.04, macro) + 0.25 * cuts;
  kit.camera.portraitFov = 1;
  kit.castLevel = mix(0.4, 1, smooth(T.band - 0.3, T.band + 0.3, t)) * (1 - smooth(T.bandEnd, T.bandEnd + 0.6, t) * 0.6);
  kit.maxBlur = mix(0.012, 0.024, macro);
  kit.macroKey.angle = 0.11;
  kit.macroKey.penumbra = 0.8;
  kit.ctx.halo.visible = t < T.down;
  if (kit.engraving) kit.engraving.visible = t > T.go;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.fill.intensity = 0;
  kit.burst.intensity = 0;
  kit.backdrop.level = 0;
  const bw = backWall(kit);
  if (bw) {
    bw.visible = cuts > 0;
    (bw.material as THREE.ShaderMaterial).uniforms.level.value = 0.55 + 0.45 * wide;
  }

  // ── 카메라 ──
  kit.camera.path = c.path;

  // 매크로 키: 띠에서는 카메라 왼쪽 앞 위, 기둥에서는 아주 낮게(정반사가 흰 원반이 됐다)
  if (onTrophy > 0 && kit.camera.last) {
    const cp = kit.camera.last.pos;
    const lk = kit.camera.last.look;
    const a = Math.atan2(cp.x, cp.z) - 1.2;
    kit.macroKey.position.set(Math.sin(a) * 3.1, lk.y + 1.15, Math.cos(a) * 3.1);
    kit.macroKey.target.position.copy(lk);
    kit.macroKey.target.updateMatrixWorld();
  }
  kit.macroKeyGain = onTrophy * 0.6 * (1 - smooth(T.bandEnd - 0.45, T.bandEnd - 0.05, t)) * (1 - cuts);

  // ── 석상 ──
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    const home = c.keyHome.get(id)!;
    const pi = PAIRS.findIndex((p) => p.includes(id));
    const at = CUT_AT[pi] ?? T.cut1;
    // 컷이 바뀌는 순간 그 둘의 림이 0.25초에 켜진다(사건). 일라오이는 첫머리 신상 곁을 지날 때 이미 옅게
    const on = smooth(at - 0.02, at + 0.25, t);
    const early = id === 'illaoi' ? smooth(T.go, T.pass, t) * (1 - smooth(T.pass + 0.2, T.band, t)) * 0.35 : 0;
    // 세로 92편 벽 정면에서는 아래 가장자리에 머리만 걸려 숨긴다
    kit.showStatue(id, (id === 'illaoi' ? t > T.go * 0.5 : t >= at - 0.01) && !(portrait && t > T.riseEnd + 0.1));
    s.key.position.copy(home);
    s.key.target.position.set(0, s.plinthTop + s.def.height * 0.55 * (s.mesh?.scale.x ?? 1), 0);
    s.key.angle = 0.62;
    s.key.penumbra = 1;
    s.key.target.updateMatrixWorld();
    // 와이드에서 림을 조금 낮춰 여섯이 한 화면에 고르게
    s.rimLevel = Math.max(early, on * RIM_GAIN[id]);
    s.keyLevel = Math.max(early * 1.2, on * KEY_GAIN[id] * mix(1, 1.7, wide));
    s.glowLevel = on * mix(0.1, 0.06, wide);
    const u = (s.mesh?.material as THREE.MeshStandardMaterial | undefined)?.userData.uniforms as { uGoldRough: { value: number } } | undefined;
    if (u) u.uGoldRough.value = 0.32;
  }

  // ── 92편 ──
  const f = kit.posters;
  if (f && c.layout.length === f.count) {
    if (run.pair && t < TP) {
      const key = run.pair.join(',') + (run.rects ? `:${run.rects.vw}` : '');
      if (c.pairKey !== key) {
        c.layout = posterLayout(f.count, portrait);
        assignPair(c, kit, run.pair, run.rects);
        c.pairKey = key;
      }
    }
    f.group.visible = t >= TP;
    f.blend(c.layout, c.layout, 1);
    f.uniforms.sat.value = 0.92;
    // 트로피 앞 위 점광 하나로 판을 비춘다: 가운데가 밝고 양 끝은 어둠에 잠긴다(깊이)
    f.uniforms.keyMix.value = 0.55;
    f.uniforms.keyPos.value.set(0, portrait ? 22 : 12, portrait ? 10 : 12);
    f.uniforms.keyRange.value = portrait ? 34 : 40;
    f.uniforms.level.value = smooth(TP, TP + 0.6, t) * 1.12;
    for (let i = 0; i < f.count; i++) f.frame[i] = 1;
    posterWave(f, t, {
      t0: TP,
      origin: portrait ? new THREE.Vector3(0, 24, -6) : new THREE.Vector3(0, 12, -16),
      speed: portrait ? 50 : 30,
      base: 0.0,
      peak: 0.22,
      slots: c.layout,
    });
    handoff(t, kit, run, c, f);
  }
}

function handoff(t: number, kit: OpeningKit, run: OpeningRun, c: Cache, f: NonNullable<OpeningKit['posters']>) {
  if (!run.rects || !run.pair) return;
  const key = `${run.rects.vw}x${run.rects.vh}:${run.rects.a.x},${run.rects.a.y},${run.rects.a.h}:${run.rects.b.x},${run.rects.b.y}`;
  if (c.cardsKey !== key) {
    c.cardsKey = key;
    c.cards = cardSlots(kit, c.path, run.rects);
    c.handCam = null;
  }
  const t0 = T.handoff0;
  const H = T.handoff;
  if (t < t0 - 0.5) return;
  // 고른 두 장이 벽에서 먼저 조금 밝아진다(0.5초). 하얗게 뜨지 않게 1.15까지만(비평 7)
  const pick = smooth(t0 - 0.5, t0, t);
  const dim = smooth(t0 + 0.3, H, t);
  run.pair.forEach((idx, j) => {
    const to = c.cards?.[j];
    if (idx < 0 || !to) return;
    const from = c.layout[idx];
    f.lit[idx] = Math.max(f.lit[idx], mix(1, 1.15, pick));
    const k0 = Math.min(Math.max((t - t0 - j * 0.12) / (H - t0 - 0.12), 0), 1);
    if (k0 <= 0) return;
    const k = 1 - Math.pow(1 - k0, 2.4);
    const inward = new THREE.Vector3(0, 0, 1).applyQuaternion(from.q);
    const out = from.p.clone().addScaledVector(inward, 3.5).add(new THREE.Vector3(0, 0.8, 0));
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(to.q);
    const pre = to.p.clone().addScaledVector(camUp, 0.25).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(to.q), 2.2);
    const u = 1 - k;
    const p = new THREE.Vector3()
      .copy(from.p)
      .multiplyScalar(u * u * u)
      .addScaledVector(out, 3 * u * u * k)
      .addScaledVector(pre, 3 * u * k * k)
      .addScaledVector(to.p, k * k * k);
    f.slots[idx].p.copy(p);
    f.slots[idx].q.slerpQuaternions(from.q, to.q, smooth(0.1, 0.85, k));
    const camPos = c.handCam ?? (c.handCam = c.path.sample(H).pos.clone());
    const angFrom = from.s / Math.max(0.1, from.p.distanceTo(camPos));
    const angTo = to.s / Math.max(0.1, to.p.distanceTo(camPos));
    f.slots[idx].s = mix(angFrom, angTo, smooth(0, 1, k)) * Math.max(0.1, p.distanceTo(camPos));
    // 무대 노출이 내려가는 만큼만 되돌린다(이전: 1.45 ÷ 0.6 = 2.4배로 하얗게 떴다)
    f.lit[idx] = mix(mix(1, 1.15, pick), 0.95, smooth(0.4, 1, k)) / mix(1, 0.8, dim);
    f.frame[idx] = mix(1, 0.89, smooth(0.6, 1, k));
  });
  f.uniforms.level.value = mix(f.uniforms.level.value, 1, smooth(t0, H, t));
  f.uniforms.sat.value = mix(f.uniforms.sat.value, 1, smooth(t0, H, t));
  for (let i = 0; i < f.count; i++) if (i !== run.pair[0] && i !== run.pair[1]) f.lit[i] *= mix(1, 0.25, dim);
  kit.exposure *= mix(1, 0.8, dim);
}

/** 실험·녹화용: 1568×764·390×844 대결 화면에서 잰 카드 그림 상자(px). 앱은 실제로 잰 값을 쓴다 */
export const LAB_RECTS = {
  desktop: { a: { x: 436, y: 186, w: 306, h: 408 }, b: { x: 826, y: 186, w: 306, h: 408 }, vw: 1568, vh: 764 },
  mobile: { a: { x: 16, y: 262, w: 166, h: 221 }, b: { x: 208, y: 262, w: 166, h: 221 }, vw: 390, vh: 844 },
};

export { STATUE_ORDER };
