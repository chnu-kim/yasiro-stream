// 오프닝 O4-01 보수안 손질판(약 16.6초, 근거 research4/synthesis.md O4-01 + cand4/O4-01/critique.md 고칠 목록).
// 0.0–1.35 지금 출발처럼 트로피로 날아든다(암전 없이) → 1.35–4.2 받침 '2026' 띠 매크로 미끄러짐 → 4.2–5.8 비틀린 기둥을 돌며 오른다
// → 5.8–7.4 물러나며 트로피 머리(꿀붕이)를 정면 3/4로(노출을 내리지 않는다)
// → 7.4–12.5 석상 여섯을 한 컷씩(0.85초): 부분 셋(일라오이 신상·스티브 곡괭이·스펠렁키 모자와 횃불) → 역광 실루엣 셋(매그너스·이브·해병).
//    컷이 시작될 때 그 석상의 윤곽 림이 켜진다(사건). 석상은 화면 높이 60% 이상
// → 12.5–16.6 모두 모인 와이드: 높은 단 위 트로피를 석상들이 둘러선다. 12.6부터 뒤 원통 92편이 가운데부터 뒤집히며 켜지고
//    13.3–15.8 92편이 모두 보인다(2.5초). 15.8부터 첫 판 두 장이 카드 자리로 와 16.6에 이음.
// 세로 화면(모바일)은 같은 순서. 석상은 트로피 뒤 양옆으로 깊이를 두고 층층이, 92편은 그 위 높은 원통.
// 공통 가드: 빛줄기·벽 0, bloom 임계 1.05, 2D 오버레이·흰 섬광 없음, 석상별 색 안개 없음(대기는 금·호박빛 한 색조),
// 림 색은 석상마다 하나(둘째 림은 따뜻한 흰색 쪽), 휘도는 매크로 뒤 내려가지 않는다.
import * as THREE from 'three';
import { CameraPath, type CamSample } from './camera';
import { HermitePath, type HKey } from './hermite';
import { layoutCylinder, STATUE_ORDER, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from './index';

type V = [number, number, number];

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(없으면 이음 없이 페이드) */
  pair: [number, number] | null;
  /** DOM 카드 그림 자리를 이음 시점 카메라 앞 월드 자리로 바꾼 것 */
  cards: [Slot, Slot] | null;
}

export interface Opening {
  id: string;
  /** 첫 판 카드가 나타나는 시각(초) */
  handoffAt: number;
  /** 고를 수 있게 되는 시각 */
  pickableAt: number;
  /** 대진이 아직 안 왔으면 이 시각부터 시계를 늦추며 기다린다(두 판이 날아오기 직전) */
  holdAt: number;
  /** 셰이더 예열에 그릴 시각들(매크로·석상 컷·와이드·이음) */
  warmTimes: number[];
  placement(portrait: boolean): Partial<Record<StatueId, StatuePlacement>>;
  /** kit.ready 뒤 한 번: 배치·림 색 */
  setup(kit: OpeningKit): void;
  /** 입장 동안: 입장 장면 그대로(석상·판 숨김, 무대 값) */
  idle(kit: OpeningKit): void;
  choreograph(t: number, kit: OpeningKit, run: OpeningRun): void;
  /** 이음 시각 카메라(카드 자리 역투영용) */
  handoffCamera(kit: OpeningKit): { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** 92편이 모두 보이는 시각 창(검사용) */
  allPostersWindow: [number, number];
}

const HANDOFF = 16.6;
const CARDS_AT = 15.8;
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rotY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// ── 트로피(가로·세로 공통) ──
/** 매크로 1(키트 MACRO1을 띠 오른쪽으로 0.15rad: 초점 밖 회색 기둥 반사를 피한다) */
const ROT = 0.15;
const M1: V = rotY([1.42, 1.9, 1.76], ROT);
const M1_LOOK: V = rotY([0.5, 1.75, 1.08], ROT);
const M1_END: V = rotY([1.66, 1.93, 1.36], ROT);
const M1_END_LOOK: V = rotY([0.78, 1.75, 0.86], ROT);
/** 트로피 머리(꿀붕이) 3/4 정면 */
const HEAD_LOOK: V = [0, 6.95, 0];
const HEAD_T0 = 6.6;
const HEAD_T1 = 7.4;

// ── 석상 컷 ──
const SHOT_T0 = 7.4;
const SHOT_LEN = 0.85;
type ShotKind = 'part' | 'sil';
interface Shot {
  id: StatueId;
  kind: ShotKind;
  /** 석상 로컬(받침 윗면 원점, 배율 전) 카메라 처음·끝, 바라볼 점 처음·끝 */
  cam: [V, V];
  look: [V, V];
  fov: number;
  aperture: number;
  /** 세로 화면에서 바라볼 점에서 카메라까지 거리 배율(가로로 넓은 석상) */
  tall?: number;
}
/** 부분 → 실루엣 순서. 부분은 금 소품을 크게(얕은 심도), 실루엣은 낮은 데서 올려다보며 등 뒤 림으로 윤곽만 */
const SHOTS: Shot[] = [
  { id: 'illaoi', kind: 'part', cam: [[0.55, 4.05, 2.05], [-0.05, 4.2, 2.15]], look: [[-0.95, 4.95, 0.1], [-1.1, 5.0, 0.12]], fov: 30, aperture: 0.0011, tall: 1.5 },
  { id: 'steve', kind: 'part', cam: [[3.3, 0.75, 6.4], [2.6, 0.85, 6.7]], look: [[0.3, 3.0, 0.1], [0.25, 3.05, 0.1]], fov: 46, aperture: 0.0004 },
  { id: 'spelunky', kind: 'part', cam: [[-1.7, 1.35, 2.7], [-1.15, 1.45, 2.95]], look: [[-0.35, 2.85, 0.3], [-0.3, 2.9, 0.3]], fov: 40, aperture: 0.0008, tall: 1.7 },
  { id: 'magnus', kind: 'sil', cam: [[4.6, 0.55, 5.2], [3.9, 0.6, 5.7]], look: [[0.2, 1.9, 0], [0.1, 1.95, 0]], fov: 40, aperture: 0, tall: 1.6 },
  { id: 'eve', kind: 'sil', cam: [[1.6, 0.5, 6.2], [0.9, 0.55, 6.5]], look: [[0, 2.35, 0], [0, 2.4, 0]], fov: 40, aperture: 0, tall: 1.15 },
  { id: 'marine', kind: 'sil', cam: [[2.2, 0.5, 6.0], [1.5, 0.55, 6.3]], look: [[0, 2.1, 0], [0, 2.15, 0]], fov: 40, aperture: 0, tall: 1.35 },
];
const SHOT_END = SHOT_T0 + SHOTS.length * SHOT_LEN;

// ── 가로(데스크톱) 배치·와이드 ──
/** 트로피(단 위, 꼭대기 약 7.4m)를 둘러선 반원. 바닥(단 밖)에 낮은 바위, 모두 트로피 앞쪽을 본다.
 *  석상 키 4.5~5m < 트로피, 뒤로 갈수록 멀어 와이드에서 트로피가 확실히 크다(심사 4) */
const FACE: V = [0, 0, 5];
/** 앞 양끝 둘은 객석 쪽을 본다(트로피를 호위하듯. 안쪽을 보면 컷 카메라가 단 속으로 들어갔다) */
const FACE_OUT: V = [0, 0, 30];
const at = (deg: number, r: number, y = 0): V => {
  const a = THREE.MathUtils.degToRad(deg);
  return [Math.sin(a) * r, y, -Math.cos(a) * r];
};
const PLACE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: at(-102, 11.2), scale: 0.88, plinth: 0.55, face: FACE_OUT },
  steve: { pos: at(-62, 11.6), scale: 0.86, plinth: 0.55, face: FACE },
  magnus: { pos: at(-24, 11.4), scale: 1.12, plinth: 0.55, face: FACE },
  eve: { pos: at(24, 11.4), scale: 1.12, plinth: 0.55, face: FACE },
  spelunky: { pos: at(62, 11.6), scale: 1.05, plinth: 0.55, face: FACE },
  marine: { pos: at(102, 11.2), scale: 1.18, plinth: 0.55, face: FACE_OUT },
};
/** 와이드: 낮게 트로피를 올려다보다(12.5) 물러나며 올라선다(14.1) → 이음까지 아주 느리게 */
const WIDE0: V = [0, 2.6, 15.5];
const WIDE0_LOOK: V = [0, 5.6, -4];
const WIDE: V = [0, 4.9, 26.5];
const WIDE_LOOK: V = [0, 8.9, -8];
const WIDE_FOV = 40;
const WIDE_END: V = [0, 4.85, 25.9];
/** 92편: 석상 반원 뒤 위 오목 원통 */
const CYL = { radius: 20, rows: 4, arc: 2.5, size: 1.95, y0: 10.0, eye: 5, lean: 0.18, depth: 0.45, tilt: 0.05 };

// ── 세로(모바일) ──
/** 트로피 뒤 양옆으로 층층이(깊이·높이를 두고). 세로 와이드 한 장에 여섯이 트로피를 둘러싼다 */
const FACE_TALL: V = [0, 0, 8];
const FACE_TALL_OUT: V = [0, 0, 30];
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-5.4, 0, -7.2], scale: 0.9, plinth: 0.55, face: FACE_TALL_OUT },
  marine: { pos: [5.4, 0, -7.2], scale: 1.18, plinth: 0.55, face: FACE_TALL_OUT },
  steve: { pos: [-6.0, 2.4, -12.8], scale: 0.86, plinth: 1.2, face: FACE_TALL },
  spelunky: { pos: [6.0, 2.4, -12.8], scale: 1.05, plinth: 1.2, face: FACE_TALL },
  magnus: { pos: [-5.0, 5.2, -18.5], scale: 1.12, plinth: 1.4, face: FACE_TALL },
  eve: { pos: [5.0, 5.2, -18.5], scale: 1.12, plinth: 1.4, face: FACE_TALL },
};
const WIDE0_TALL: V = [0, 3.2, 19];
const WIDE0_TALL_LOOK: V = [0, 7.0, -6];
const WIDE_TALL: V = [0, 9.6, 34];
const WIDE_TALL_LOOK: V = [0, 11.0, -8];
const WIDE_TALL_FOV = 54;
const WIDE_TALL_END: V = [0, 9.55, 33.3];
/** 세로 92편: 석상 위 9줄 × 11 */
const CYL_TALL = { radius: 17, rows: 9, arc: 1.25, size: 1.75, y0: 13.2, eye: 9, lean: 0.25, depth: 0.3, tilt: 0.04 };

/** 단(계단 8단, createStage) 윗면 높이. 밖이면 0 */
function daisTop(x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < 8; i++) {
    const w = 18 - i * 1.35;
    const d = 11 - i * 0.95;
    const cz = -0.4 + i * 0.05;
    if (Math.abs(x) <= w / 2 && Math.abs(z - cz) <= d / 2) h = 0.2 * (i + 1);
  }
  return h;
}

/** 컷으로 나뉜 구간 경로: 구간마다 따로(Hermite). 구간 경계가 컷 */
class SegmentPath extends CameraPath {
  private segs: { t0: number; path: CameraPath }[];
  constructor(segs: { t0: number; path: CameraPath }[]) {
    super([{ t: 0, pos: [0, 0, 0], look: [0, 0, -1], fov: 40 }]);
    this.segs = segs;
  }
  override get duration(): number {
    return this.segs[this.segs.length - 1].path.duration;
  }
  override sample(t: number, out?: CamSample): CamSample {
    let i = 0;
    while (i < this.segs.length - 1 && t >= this.segs[i + 1].t0) i++;
    return this.segs[i].path.sample(t, out);
  }
}

let cache: { kit: OpeningKit; portrait: boolean; path: CameraPath; wall: Slot[] } | null = null;

/** 이 판의 카메라·포스터 배치(kit마다 한 번) */
function plan(kit: OpeningKit) {
  if (cache?.kit === kit && cache.portrait === kit.portrait) return cache;
  const portrait = kit.portrait;
  const n = kit.posters?.count ?? 92;
  const wall = portrait
    ? layoutCylinder(n, { ...CYL_TALL, center: new THREE.Vector3(0, 0, -6) })
    : layoutCylinder(n, { ...CYL, center: new THREE.Vector3(0, 0, -4) });
  const segs: { t0: number; path: CameraPath }[] = [{ t0: 0, path: new HermitePath(trophyKeys(kit)) }];
  SHOTS.forEach((sh, i) => {
    const t0 = SHOT_T0 + i * SHOT_LEN;
    segs.push({ t0, path: new HermitePath(shotKeys(kit, sh, t0, portrait)) });
  });
  segs.push({ t0: SHOT_END, path: new HermitePath(wideKeys(portrait)) });
  const path = new SegmentPath(segs);
  cache = { kit, portrait, path, wall };
  return cache;
}

/** 입장 카메라(시작하기 순간 자리) */
let entry: { pos: V; look: V; fov: number } | null = null;

function entryKey(kit: OpeningKit) {
  if (entry) return entry;
  const cam = kit.ctx.camera;
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  const look = cam.position.clone().addScaledVector(dir, cam.position.length());
  return { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov };
}

/** 0 → 7.4: 날아들기 → 띠 매크로 → 기둥 오르기 → 머리 3/4 */
function trophyKeys(kit: OpeningKit): HKey[] {
  const e = entryKey(kit);
  const keys: HKey[] = [];
  const drift = new THREE.Vector3(...M1_END).sub(new THREE.Vector3(...M1)).divideScalar(4.2 - 1.35);
  const driftL = new THREE.Vector3(...M1_END_LOOK).sub(new THREE.Vector3(...M1_LOOK)).divideScalar(4.2 - 1.35);
  keys.push({ t: 0, pos: e.pos, look: e.look, fov: e.fov, aperture: 0 });
  // 지금 출발처럼 날아들어 띠 앞에 '도착'(끝 속도 = 미끄러짐 속도라 멈추지 않고 이어진다)
  keys.push({ t: 1.35, pos: M1, look: M1_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  keys.push({ t: 4.2, pos: M1_END, look: M1_END_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  // 기둥을 돌며 오른다(아래에서 올려다보며)
  const a0 = Math.atan2(M1_END[0], M1_END[2]);
  const pt = (da: number, r: number, y: number): V => {
    const a = a0 + THREE.MathUtils.degToRad(da);
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  keys.push({ t: 5.0, pos: pt(-22, 1.95, 2.75), look: [0, 4.7, 0], fov: 36, aperture: 0.0012 });
  keys.push({ t: 5.8, pos: pt(-44, 2.45, 3.7), look: [0, 6.3, 0], fov: 37, aperture: 0.0008 });
  // 물러나며 머리를 정면 3/4로(꿀붕이 얼굴이 처음으로 보인다). 노출은 그대로, 무대 조명이 다시 켜진다
  const head0 = pt(-62, 4.3, 7.15);
  const head1 = pt(-66, 3.85, 7.05);
  const hv = new THREE.Vector3(...head1).sub(new THREE.Vector3(...head0)).divideScalar(HEAD_T1 - HEAD_T0).toArray() as V;
  keys.push({ t: HEAD_T0, pos: head0, look: HEAD_LOOK, fov: 34, aperture: 0.0006, focus: 4.3, v: hv });
  keys.push({ t: HEAD_T1, pos: head1, look: [HEAD_LOOK[0], HEAD_LOOK[1] - 0.02, HEAD_LOOK[2]], fov: 34, aperture: 0.0006, focus: 3.85, v: hv });
  return keys;
}

/** 석상 컷 하나: 로컬 구도 → 월드. 등속 미끄러짐(WCS 근접: 느린 트래킹) */
function shotKeys(kit: OpeningKit, sh: Shot, t0: number, portrait: boolean): HKey[] {
  const s = kit.statues[sh.id];
  if (!s) return [{ t: t0, pos: [0, 6, 20], look: [0, 5, 0], fov: 40 }];
  const w = (v: V) => s.focus(v).clone();
  const c0 = w(sh.cam[0]);
  const c1 = w(sh.cam[1]);
  const l0 = w(sh.look[0]);
  const l1 = w(sh.look[1]);
  if (portrait && sh.tall) {
    c0.sub(l0).multiplyScalar(sh.tall).add(l0);
    c1.sub(l1).multiplyScalar(sh.tall).add(l1);
  }
  // 카메라가 단(계단) 속에 들어가지 않게(세로 배치에서 해병 컷이 검은 화면이 됐다)
  for (const c of [c0, c1]) c.y = Math.max(c.y, daisTop(c.x, c.z) + 0.45);
  const t1 = t0 + SHOT_LEN;
  const v = c1.clone().sub(c0).divideScalar(SHOT_LEN);
  const lv = l1.clone().sub(l0).divideScalar(SHOT_LEN);
  return [
    { t: t0, pos: c0.toArray() as V, look: l0.toArray() as V, fov: sh.fov, aperture: sh.aperture, focus: c0.distanceTo(l0), v: v.toArray() as V, lv: lv.toArray() as V },
    { t: t1, pos: c1.toArray() as V, look: l1.toArray() as V, fov: sh.fov, aperture: sh.aperture, focus: c1.distanceTo(l1), v: v.toArray() as V, lv: lv.toArray() as V },
  ];
}

function wideKeys(portrait: boolean): HKey[] {
  const [W0, W0L, W, WL, FOV, WE] = portrait
    ? [WIDE0_TALL, WIDE0_TALL_LOOK, WIDE_TALL, WIDE_TALL_LOOK, WIDE_TALL_FOV, WIDE_TALL_END]
    : [WIDE0, WIDE0_LOOK, WIDE, WIDE_LOOK, WIDE_FOV, WIDE_END];
  const t0 = SHOT_END;
  return [
    { t: t0, pos: W0, look: W0L, fov: FOV - 4, aperture: 0, v: [0, 0.9, 4.2], lv: [0, 0.8, -1.5] },
    { t: 14.1, pos: W, look: WL, fov: FOV, aperture: 0, v: [0, -0.02, -0.38] },
    { t: HANDOFF, pos: WE, look: WL, fov: FOV, focus: 3, aperture: 0, v: [0, -0.01, -0.22] },
    { t: HANDOFF + 2, pos: [WE[0], WE[1] - 0.02, WE[2] - 0.35], look: WL, fov: FOV, focus: 3, aperture: 0 },
  ];
}

const WARM = new THREE.Color(0xfff0dc);
/** 등 뒤 윤곽 림(셰이더) 세기: 컷 안에서 level 1일 때 */
const RIM_EDGE = 9;
/** 대기: 금·호박빛 한 색조(석상별 색 안개 대신, 심사 7) */
const AIR_LOW = new THREE.Color(0x4a2c10);
const AIR_HIGH = new THREE.Color(0x120a04);

type StoneUniforms = {
  uRimDir: { value: THREE.Vector3 };
  uRimCol: { value: THREE.Vector3 };
  uRimAmt: { value: number };
  uStone: { value: THREE.Vector3 };
  uGoldEnv: { value: number };
  uGoldRough: { value: number };
  uHam: { value: number };
};
/** 석상별 윤곽 림 배율: 금 관·판이 많은 석상(스펠렁키 채찍, 이브 포니테일, 스티브 칸)은 낮게 */
const RIM_GAIN: Record<StatueId, number> = { illaoi: 0.7, spelunky: 0.32, magnus: 1.15, steve: 0.5, eve: 0.26, marine: 0.62 };
const uniformsOf = (m: THREE.Mesh | null) => (m?.material as THREE.Material | undefined)?.userData.uniforms as StoneUniforms | undefined;

const shotIndex = (id: StatueId) => SHOTS.findIndex((s) => s.id === id);

export const O4_01: Opening = {
  id: 'O4-01',
  handoffAt: HANDOFF,
  pickableAt: HANDOFF + 0.5,
  holdAt: CARDS_AT - 0.1,
  warmTimes: [2.8, 5.3, 7.0, 7.8, 10.6, 13.8, 16.2],
  allPostersWindow: [13.3, 15.8],
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE),
  setup(kit) {
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      // 림 색 하나: 둘째 림은 첫 림 색과 따뜻한 흰색의 0.5 섞음
      s.rim2.color.copy(s.rim.color).lerp(WARM, 0.5);
      s.key.color.copy(WARM);
      const u = uniformsOf(s.mesh);
      if (u && s.mesh) {
        // 돌 바탕을 약 +1.2EV(검은 진흙 → 어두운 돌, 심사 1)
        if (!s.mesh.userData.o401Bright) {
          u.uStone.value.multiplyScalar(2.3);
          s.mesh.userData.o401Bright = true;
        }
        // 금은 작은 창 반사가 흐르게(매끈하게, 반사 조금 더). 망치 자국은 약하게
        u.uGoldEnv.value = id === 'marine' ? 0.45 : 0.85;
        u.uGoldRough.value = id === 'marine' ? 0.6 : 0.24;
        u.uHam.value = id === 'illaoi' ? 0.15 : 0.06;
        // 림 색은 석상마다 하나, 따뜻한 흰색 쪽으로 35%(원색 그대로는 네온관으로 읽혔다)
        const c = new THREE.Color(s.def.rim).lerp(WARM, 0.35).multiplyScalar(RIM_GAIN[id]);
        u.uRimCol.value.set(c.r, c.g, c.b);
        // 윤곽 림 방향: 컷마다 카메라 기준 등 뒤(촬영처럼 림을 카메라 반대편에 세운다). 뷰 공간 고정 = 화면 안쪽 + 옆 위
        u.uRimDir.value.set(s.def.rimSide * 0.55, 0.42, -1).normalize();
      }
      // 석상 발이 받침 위에 뜨지 않게(매그너스 바퀴가 떠 있었다): 모델 바닥을 받침 윗면에 조금 묻는다
      if (s.mesh) {
        s.mesh.geometry.computeBoundingBox();
        const minY = s.mesh.geometry.boundingBox?.min.y ?? 0;
        s.mesh.position.y = s.plinthTop - minY * s.mesh.scale.y - 0.04;
      }
      // 림 원뿔이 석상을 지나 앞 바닥·단에 밝은 점으로 떨어졌다. 석상 조금 뒤에서 끊는다
      for (const l of [s.rim, s.rim2]) {
        const d = l.getWorldPosition(new THREE.Vector3()).distanceTo(l.target.getWorldPosition(new THREE.Vector3()));
        l.distance = d * 1.45;
      }
    }
    kit.backdrop.low.copy(AIR_LOW);
    kit.backdrop.high.copy(AIR_HIGH);
    entry = null;
    cache = null;
  },
  idle(kit) {
    const g = kit.ctx.gains;
    g.beams = 1;
    g.wall = 1;
    g.halo = 1;
    g.dust = 1;
    g.haze = 1;
    g.lights = 1;
    g.spin = 1;
    kit.macro = 0;
    kit.exposure = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.backdrop.level = 0;
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.camera.path = null;
    if (kit.engraving) kit.engraving.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.posters) kit.posters.group.visible = false;
    showStatues(kit, false);
    floorMatte(kit, false);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      s.rimLevel = 0;
      s.keyLevel = 0;
      s.glowLevel = 0;
      const u = uniformsOf(s.mesh);
      if (u) u.uRimAmt.value = 0;
    }
  },
  choreograph(t, kit, run) {
    const { path, wall } = plan(kit);
    kit.camera.path = path;
    const portrait = kit.portrait;
    const g = kit.ctx.gains;
    const statueT = t >= SHOT_T0;
    const wideT = t >= SHOT_END;
    // 입장 무대 → 매크로(0~1.35): 빛줄기·벽을 거두고, 트로피 조명은 날아드는 끝에 낮춘다
    g.beams = 1 - sm(0, 0.55, t);
    g.wall = 1 - sm(0.05, 0.75, t);
    g.dust = lerp(1, 0.3, sm(0, 1.2, t));
    g.haze = lerp(1, 0.45, sm(0, 1.2, t));
    g.spin = 0;
    const macroIn = sm(0.55, 1.3, t);
    const macroOut = sm(5.6, 6.5, t);
    const macro = macroIn * (1 - macroOut);
    kit.macro = macro;
    // 트로피 조명: 매크로 동안 0.03 → 머리 3/4에서 다시 켜짐(0.75) → 석상 컷 동안 뒤에서 은은히 → 와이드에서 주인공
    // 석상 컷 동안은 낮게(단 대리석 모서리가 컷 아래 구석에 흰 쐐기로 떴다)
    const back = wideT ? lerp(0.55, portrait ? 0.5 : 0.7, sm(SHOT_END, 14.0, t)) : statueT ? 0.08 : 0.75;
    g.lights = lerp(lerp(1, 0.03, macroIn), back, macroOut);
    g.halo = 1 - macroIn + macroOut * (wideT ? 0.55 * sm(SHOT_END, 14.0, t) : statueT ? 0 : 0.35);
    kit.stairEdge = 1 - macroIn + (wideT ? 0.35 * sm(SHOT_END, 14.0, t) : 0);
    kit.floorReflect = wideT ? 0 : lerp(lerp(1, 0, macroIn), 0.1, sm(6.2, 7.2, t));
    kit.bloomThreshold = 1.05;
    // 세로 화면: 매크로 동안만 화각 1.9배, 그 밖은 1(석상 컷은 거리 배율로 맞춘다)
    kit.camera.portraitFov = portrait ? lerp(1, 1.9, macroIn) * (1 - macroOut) + macroOut : 1;
    if (kit.engraving) kit.engraving.visible = true;
    // 떠 있는 파편: 아주 조금(석상 컷 뒤 공간에만), 전경 큰 파편은 끔
    if (kit.debris) {
      kit.debris.mesh.visible = wideT;
      kit.debris.mesh.count = Math.min(kit.debris.mesh.instanceMatrix.count, portrait ? 10 : 18);
    }
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    // 트로피는 매크로 동안 아주 천천히 돈다(반사띠가 흐른다). 입장 각도에서 이어서
    kit.ctx.trophy.rotation.y = spin0(kit) + 0.035 * Math.min(t, 6.5);
    // 매크로 키: 띠 → 기둥으로 자리를 부드럽게 옮긴다
    const kk = sm(3.9, 4.8, t);
    const from = new THREE.Vector3(...rotY([-1.53, 3.16, 2.68], ROT)).lerp(new THREE.Vector3(0.6, 9.5, -4.5), kk);
    const to = new THREE.Vector3(...rotY([0.5, 1.76, 1.08], ROT)).lerp(new THREE.Vector3(0, 5.6, 0), kk);
    kit.macroKey.position.copy(from);
    kit.macroKey.target.position.copy(to);
    kit.macroKey.target.updateMatrixWorld();
    kit.macroKeyLevel = lerp(0.6, 0.42, kk) * (1 - 0.55 * sm(5.3, 5.95, t));
    kit.macroEnvLevel = lerp(0.55, 0.8, kk);
    // 매크로 반사 환경(라이트 카드)이 단 대리석 클리어코트에 흰 빛 막대로 비쳤다
    // 석상 컷 동안도 낮춘다(컷 아래 구석 계단 모서리가 흰 쐐기로 떴다)
    kit.daisEnv = statueT && !wideT ? 0.05 : 1 - 0.97 * macro;
    // 노출: 내리지 않는다(6~7.5초 검은 구멍, 심사 5). 92편에서 조금 올림
    kit.exposure = 1 + 0.08 * sm(SHOT_END, 14.0, t);
    // 대기: 금·호박빛 한 색조. 머리 3/4부터 옅게 오르고 석상 컷에서 짙게, 와이드에서 조금 걷힘
    kit.backdrop.level = 0.5 * sm(6.0, 7.2, t) + (statueT ? 0.35 : 0) - (wideT ? 0.25 * sm(SHOT_END, 14, t) : 0);
    kit.burst.intensity = 0;
    const silShot = statueT && !wideT && SHOTS[Math.min(SHOTS.length - 1, Math.floor((t - SHOT_T0) / SHOT_LEN))].kind === 'sil';
    kit.fill.intensity = wideT ? 0.45 : silShot ? 0 : statueT ? 0.3 : 0.25 * sm(6.4, 7.2, t);
    // 실루엣 컷은 뒤 대기를 밝혀 어두운 몸이 호박빛 앞에 떨어지게(역광)
    if (silShot) kit.backdrop.level += 0.55;

    // 석상: 머리 3/4까지 숨김. 컷마다 그 석상의 윤곽 림이 켜진다(0.3초) → 와이드에서는 모두 은은하게
    // 컷 안에서는 그 석상만(뒤 석상이 머리 위에 겹쳐 서 있었다, 세로 해병 컷). 와이드에서 모두
    const cur = statueT && !wideT ? SHOTS[Math.min(SHOTS.length - 1, Math.floor((t - SHOT_T0) / SHOT_LEN))].id : null;
    showStatues(kit, statueT, cur);
    floorMatte(kit, wideT);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const i = shotIndex(id);
      const sh = SHOTS[i];
      const c0 = SHOT_T0 + i * SHOT_LEN;
      const inShot = t >= c0 && t < c0 + SHOT_LEN;
      const sil = sh?.kind === 'sil';
      const on = sm(c0 - 0.02, c0 + 0.32, t);
      // 실루엣 컷은 등 뒤를 강하게(몸은 어둡게 두고 윤곽만), 부분 컷은 금 소품이 읽히게 키를 조금
      const level = wideT ? Math.max(0.45 * sm(SHOT_END, SHOT_END + 0.5, t), 0.35) : inShot ? on * (sil ? 1.0 : 0.55) : t >= c0 ? 0.12 : 0.06;
      // 스포트(넓은 확산)는 약하게. 실루엣 컷은 더 낮게(해병 어깨 금 테가 흰 점으로 날았다)
      s.rimLevel = level * (inShot && sil ? 0.25 : 0.55);
      s.keyLevel = wideT ? 0.32 : inShot ? (sil ? 0 : 0.4) : 0.15;
      s.glowLevel = 0;
      // 실루엣 컷은 돌 환경 반사를 낮춰 몸을 어둡게(윤곽만 남게)
      if (s.mesh) (s.mesh.material as THREE.MeshStandardMaterial).envMapIntensity = inShot && sil ? 0.25 : 0.9;
      const u = uniformsOf(s.mesh);
      if (u) u.uRimAmt.value = RIM_EDGE * level * (wideT ? 0.55 : sil ? 1.25 : 1);
    }

    // 92편: 와이드에서만. 가운데 뒤부터 판이 뒤집히며 켜진다(켜지기 전 빈 격자는 보이지 않는다, 심사 6)
    const f = kit.posters;
    if (f) {
      f.group.visible = wideT;
      const cards = run.cards;
      const pair = run.pair;
      const k = sm(CARDS_AT, HANDOFF, t);
      if (cards && pair && k > 0) {
        const to = wall.slice();
        to[pair[0]] = cards[0];
        to[pair[1]] = cards[1];
        f.blend(wall, to, k, 0, (x) => x * x * (3 - 2 * x));
        // 두 번째 판은 0.15초 늦게 출발
        const k2 = sm(CARDS_AT + 0.15, HANDOFF, t);
        const e2 = k2 * k2 * (3 - 2 * k2);
        const s = f.slots[pair[1]];
        s.p.lerpVectors(wall[pair[1]].p, cards[1].p, e2);
        s.q.slerpQuaternions(wall[pair[1]].q, cards[1].q, e2);
        s.s = lerp(wall[pair[1]].s, cards[1].s, e2);
      } else f.blend(wall, wall, 1);
      const origin = portrait ? new THREE.Vector3(0, 17, -23) : new THREE.Vector3(0, 11, -24);
      flipIn(f, t, origin, portrait, pair);
      f.uniforms.level.value = 1.15;
      f.uniforms.sat.value = lerp(0.6, 0.88, sm(12.8, 14.4, t));
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, portrait ? 13 : 10, portrait ? 6 : 5);
      f.uniforms.keyRange.value = portrait ? 22 : 24;
      f.flat.fill(0);
      f.pop.fill(0);
      if (pair) {
        for (const [j, i] of pair.entries()) {
          const kj = sm(CARDS_AT + j * 0.15, HANDOFF - 0.1, t);
          f.flat[i] = kj;
          f.pop[i] = kj;
          f.lit[i] = lerp(f.lit[i], 1.12, kj);
        }
      }
    }
  },
  handoffCamera(kit) {
    const { path } = plan(kit);
    const s = path.sample(HANDOFF);
    // 이음 시각의 세로 화각 배율은 1(매크로 동안만 1.9)
    return { pos: s.pos.clone(), look: s.look.clone(), fov: s.fov };
  },
};

let spinStart: { kit: OpeningKit; r: number } | null = null;
function spin0(kit: OpeningKit) {
  if (spinStart?.kit !== kit) spinStart = { kit, r: kit.ctx.trophy.rotation.y };
  return spinStart.r;
}

/** 오프닝을 시작하는 순간 입장 카메라·트로피 각도를 적어 둔다(경로 첫 키) */
export function beginO401(kit: OpeningKit) {
  entry = null;
  entry = entryKey(kit);
  cache = null;
  spinStart = { kit, r: kit.ctx.trophy.rotation.y };
}

const FLIP_T0 = 12.6;
const _q = new THREE.Quaternion();
const _Y = new THREE.Vector3(0, 1, 0);
/** 92편 물결: origin(가운데 뒤)에서 퍼지며 판이 옆으로 뒤집혀 나타나고 켜진다. 차례가 오기 전에는 보이지 않는다(크기 0) */
function flipIn(f: NonNullable<OpeningKit['posters']>, t: number, origin: THREE.Vector3, portrait: boolean, pair: [number, number] | null) {
  const speed = portrait ? 26 : 30;
  for (let i = 0; i < f.count; i++) {
    const s = f.slots[i];
    const ti = FLIP_T0 + s.p.distanceTo(origin) / speed;
    const k = clamp01((t - ti) / 0.45);
    const on = k * k * (3 - 2 * k);
    const d = (t - ti - 0.45) / 0.5;
    f.lit[i] = 0.04 + 0.96 * on + 0.25 * Math.exp(-d * d) * on;
    if (pair && (i === pair[0] || i === pair[1]) && t >= CARDS_AT) continue;
    if (on <= 0) {
      s.s = 1e-4;
      continue;
    }
    // 옆으로 뒤집기(세로축) + 조금 작게에서 제 크기로
    const a = (1 - on) * (Math.PI / 2) * (i % 2 ? 1 : -1);
    s.q.multiply(_q.setFromAxisAngle(_Y, a));
    s.s *= lerp(0.82, 1, on);
  }
}

/** 와이드 바닥 막(무대 원판)을 무광으로: 트로피 아래 조명이 바닥에 밝은 띠로 번졌다(세로 와이드 아래). 입장으로 돌아가면 되돌린다 */
let floorRec: { kit: OpeningKit; m: THREE.MeshStandardMaterial; r: number; mt: number } | null = null;
function floorMatte(kit: OpeningKit, on: boolean) {
  if (floorRec?.kit !== kit) {
    floorRec = null;
    for (const o of kit.ctx.scene.children) {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (m.isMesh && m.geometry?.type === 'CircleGeometry' && !(o as unknown as { isReflector?: boolean }).isReflector && mat?.isMeshStandardMaterial) {
        floorRec = { kit, m: mat, r: mat.roughness, mt: mat.metalness };
        break;
      }
    }
    if (!floorRec) return;
  }
  floorRec.m.roughness = on ? 1 : floorRec.r;
  floorRec.m.metalness = on ? 0 : floorRec.mt;
}

function showStatues(kit: OpeningKit, on: boolean, only: StatueId | null = null) {
  // 그룹은 늘 보이게 둔다(광원 수가 바뀌면 셰이더를 다시 만든다). 메시(석상·받침)만 켜고 끈다. 색 안개 판은 쓰지 않는다
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.group.visible = true;
    const vis = on && (only === null || only === id);
    for (const c of s.group.children) if ((c as THREE.Mesh).isMesh) c.visible = vis && c !== s.glow;
  }
}

/** 카드 그림 자리(px, 화면 기준) → 이음 카메라 앞 D m 평면의 판 자리 */
export function cardSlot(rect: { x: number; y: number; w: number; h: number }, view: { w: number; h: number }, cam: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }, D = 3): Slot {
  const c = new THREE.PerspectiveCamera(cam.fov, view.w / view.h, 0.1, 100);
  c.position.copy(cam.pos);
  c.lookAt(cam.look);
  c.updateMatrixWorld();
  const cx = ((rect.x + rect.w / 2) / view.w) * 2 - 1;
  const cy = -(((rect.y + rect.h / 2) / view.h) * 2 - 1);
  const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const tanX = tanY * c.aspect;
  // 카메라 공간: 앞 = −z
  const p = new THREE.Vector3(cx * tanX * D, cy * tanY * D, -D).applyMatrix4(c.matrixWorld);
  const worldH = (rect.h / view.h) * 2 * D * tanY;
  // 판 그림 면은 판 폭 s의 0.94배, 높이는 그 4/3배
  const worldW = (rect.w / view.h) * 2 * D * tanY;
  // 카드 그림 상자가 3:4가 아니면(모바일은 더 좁다) 상자 안에 들어가는 쪽으로
  const s = Math.min((worldH * 0.75) / 0.94, worldW / 0.94);
  return { p, q: c.quaternion.clone(), s };
}
