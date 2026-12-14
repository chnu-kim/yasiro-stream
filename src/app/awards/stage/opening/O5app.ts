// 오프닝 5차 실제 앱 안무(시작하기 → 첫 판). 12-13 확정안(시안 37, 보드 33차). 시안 1–36은 태그 awards-before-opening5-cleanup에 남아 있다.
//   시작하기 → 입장 화면(무대·글자·위촉장)이 검게 덮인다(DOM 검은 막 0.35초) → 검정 → A4가 어둠에서 떠오른다(막이 걷힘 0.7초)
//   → A4 근접(고정 카메라, 트로피 3°/초, 끝은 '2026 · YASIRO'). 회전이 끝나기 전부터 어두워진다
//   → 검정(대결 화면을 이때 숨겨 얹는다) → 꿀붕이(반짝임에서 켜짐, 트로피 3°/초, 느린 다가감) → 하드 컷
//   → T2b 와이드(트로피·92편) → 카메라가 와이드부터 한 번의 긴 이동으로 꿀붕이 머리로 다가가다 꺼지지 않은 채 쭉 위로 올라가고
//   → 꿀붕이가 화면 아래로 빠져나가면 위에서 첫 판 두 포스터가 빨라지며 내려와 세게 서는 동안 무대가 꺼지고 → 그 자리를 대결 화면 카드가 덮는다(2026-12-14 개정).
// 들어가기 검은 막: 위촉장(top layer) 위를 덮어야 해서 모달 <dialog>(SetupScreen)다. 불투명도는 무대가 매 프레임 veil(t)로 정한다.
// 위촉장을 투명도로 페이드하면 GPU 래스터 파이프라인을 만들며 약 0.12초 멈췄다(컷1 계측). 단색 막의 불투명도는 그 멈춤이 없다.
import * as THREE from 'three';
import type { OpeningKit } from './index';
import { O5, around, beginO5 } from './O5';
import type { Opening, OpeningRun } from './run';
import { FnPath, MOVE_LEN, audRotated, darken, hideWide, moveClip, wideCamera } from './O5wide';

export { cardSlot, type OpeningRun } from './run';

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const deg = THREE.MathUtils.degToRad;

// ── 시각(클릭 = 0) ──
/** 검은 막: 0 → 1(VEIL_IN), 검정, 걷힘(VEIL_OUT0 → VEIL_END) */
const VEIL_IN = 0.35;
const VEIL_OUT0 = 0.55;
const VEIL_END = 1.25;
/** A4 시계 0(막이 다 덮인 검정 가운데). 위촉장은 이때 닫는다(막 뒤) */
const A4_AT = 0.45;
/** A4 잠김: 회전(0–4.6, 끝 1.4초 감속)이 끝나기 전에 어두워지기 시작해 4.4에 검정(A4 시계) */
const A4_FADE0 = 3.7;
const A4_DARK = 4.4;
/** 빛 경계가 문구 가운데를 지나는 동안(A4 시계 1.9–2.7부터) 띠 왼쪽이 하얗게 탔다(화면 1% 포화) → 스치는 빛을 그때부터 이만큼 */
const A4_RAKE_LOW = 0.7;
/** A4 뒤 검정: 대결 화면 마운트·첫 그리기 멈춤(약 0.45초)이 다 들어가게 길게 */
const BLACK_MOUNT = 0.45;
/** 꿀붕이 장면 길이, 떠오름, 끝의 하드 컷까지 더 머무는 시간 */
const SHOT_LEN = 3.7;
const FADE_IN = 0.7;
const CUT_HOLD = 0.15;
/** 꿀붕이 장면 뒤 검정(장면 길이 계산용. 끝은 하드 컷이라 검정은 보이지 않는다) */
const BLACK = 0.3;
const A4_BLACK = A4_AT + A4_DARK;
const KKUL_AT = A4_BLACK + BLACK_MOUNT;
/** 와이드가 떠오르기 시작하는 때 = T2b 시계 5.4 */
const WIDE_AT = KKUL_AT + SHOT_LEN + BLACK;
const T2B_RISE = 5.4;
const T2B_LEN = MOVE_LEN.T2b;
/** T2b 시계 = 앱 시각 − WOFF */
const WOFF = WIDE_AT - T2B_RISE;
const CARDS_AT = WOFF + T2B_LEN;
/** 꿀붕이 뒤 하늘이 바닥 끝과 가로 선으로 맞닿았다 → 바닥 끝 방향 y(녹화 행에서 계산) 가까이를 바닥 먼 곳 색으로 잇는다 */
const SEAM_Y = -0.09;
/** 꿀붕이 장면 트로피 회전 속도(도/초). A4와 같다 */
const TURN = 3;

/** 끝(c = CARDS_AT부터 초). 카메라: start부터 end까지 와이드 → 꿀붕이 머리 정면(quintic(u^1.4), 호 arc·lift),
 *  카메라는 머리에 닿기 전(rise)부터 꺼지지 않은 채 계속 위로 올라가(upLift·시선 upLook) 꿀붕이가 화면 아래로 빠져나가고,
 *  빠져나간 뒤(drop)에 객석 houseOff..+houseLen·트로피 빛 dark..+darkLen이 꺼진다(대결 화면 검정 바탕으로 잇기. 노출은 그대로라 포스터는 보인다).
 *  2026-12-14 사용자 요청: 꿀붕이 확대 뒤 어두워지지 말고 카메라가 쭉 위로, 꿀붕이가 안 보일 때 두 포스터
 *  포스터 두 장: drop부터 dropLen 동안 화면 위 가장자리 바로 바깥(판 높이 × clear, 녹화로 실측)에서 정지 출발 → peak까지 빨라지고 세게 감속,
 *  판은 대결 카드와 같은 색(posters.ts 그레이드가 ACES를 거꾸로 푼다). handoff에 대결 카드가 덮는다 */
const TAIL = {
  start: -2.6,
  end: 2.7,
  headY: 6.9,
  arc: deg(6),
  lift: 0.4,
  houseOff: 3.0,
  houseLen: 0.6,
  dark: 3.0,
  darkLen: 0.6,
  rise: 2.2,
  riseLen: 1.3,
  upLift: 3.2,
  upLook: 3.6,
  drop: 3.0,
  dropLen: 0.6,
  peak: 0.4,
  clearWide: 1.45,
  clearTall: 1.18,
  handoff: 3.0 + 0.6 + 0.15,
} as const;
/** 대결 화면 글자가 차례로 나타나는 시간(awards.module.css data-arriving)과 맞춘 고르기 시작 */
const PICK_AFTER = 1.2;
/** 이음 뒤 무대 시계를 멈추는 때 */
const REST_AFTER = 2.2;

export interface O5AppTimes {
  /** 검은 막이 다 덮인 뒤 위촉장을 닫는 때 */
  veilBlack: number;
  /** 검은 막이 다 걷힌 때 */
  veilEnd: number;
  a4At: number;
  a4Black: number;
  kkulAt: number;
  wideAt: number;
  cardsAt: number;
  handoffAt: number;
  /** 무대 시계를 멈춰도 되는 때 */
  restAt: number;
}
export const O5_APP_TIMES: O5AppTimes = {
  veilBlack: A4_AT,
  veilEnd: VEIL_END,
  a4At: A4_AT,
  a4Black: A4_BLACK,
  kkulAt: KKUL_AT,
  wideAt: WIDE_AT,
  cardsAt: CARDS_AT,
  handoffAt: CARDS_AT + TAIL.handoff,
  restAt: CARDS_AT + TAIL.handoff + REST_AFTER,
};

/** 들어가기 검은 막 불투명도(0~1) */
export function veil(t: number): number {
  if (t < VEIL_OUT0) return sm(0, VEIL_IN, t);
  return 1 - sm(VEIL_OUT0, VEIL_END, t);
}

const NO_RUN: OpeningRun = { pair: null, cards: null };

type CamSampler = { sample(t: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } };
/** 꿀붕이 느린 다가감: base 카메라를 시선점 쪽으로 거리의 k만큼 */
const zoomRec: { base: CamSampler | null; k: number } = { base: null, k: 0 };
let zoomFn: FnPath | null = null;
function zoomed(base: CamSampler, k: number): FnPath {
  zoomRec.base = base;
  zoomRec.k = k;
  if (!zoomFn)
    zoomFn = new FnPath((t) => {
      const s = zoomRec.base!.sample(t);
      const pos = s.pos.clone().lerp(s.look, zoomRec.k);
      return { pos, look: s.look.clone(), fov: s.fov, focus: pos.distanceTo(s.look), aperture: s.aperture };
    });
  return zoomFn;
}
/** 꿀붕이 장면 내내 등속으로 다가가는 거리 비율 */
const KKUL_DRIFT = 0.09;

/** 꿀붕이(6.04–7.76m): 앞 조금 왼쪽에서 고정 카메라. 세로 화면은 frameW(m)가 화면 폭에 들어오게.
 *  2026-12-14 사용자 요청으로 확대를 약 12% 줄임(거리 6.4·7.2 → 7.2·8.1, frameW 2.5 → 2.8) */
const KKUL = { az: -8, distD: 7.2, distM: 8.1, y: 6.6, lookY: 6.9, fov: 21, frameW: 2.8 };

function kkulFov(portrait: boolean, aspect: number): number {
  const d = portrait ? KKUL.distM : KKUL.distD;
  const half = Math.atan(KKUL.frameW / 2 / d);
  const byWidth = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / aspect));
  return Math.max(KKUL.fov, Math.min(byWidth, 70));
}

let kkulPath: { kit: OpeningKit; key: string; path: FnPath } | null = null;
function getKkulPath(kit: OpeningKit): FnPath {
  const portrait = kit.portrait;
  const aspect = kit.ctx.camera.aspect;
  const key = `${portrait}|${aspect.toFixed(4)}`;
  if (kkulPath?.kit === kit && kkulPath.key === key) return kkulPath.path;
  const pos = new THREE.Vector3(...around(KKUL.az, portrait ? KKUL.distM : KKUL.distD, KKUL.y));
  const look = new THREE.Vector3(0, KKUL.lookY, 0);
  const fov = kkulFov(portrait, aspect);
  const ap = portrait ? 0 : 0.0007;
  const path = new FnPath(() => ({ pos: pos.clone(), look: look.clone(), fov, focus: pos.distanceTo(look), aperture: ap }));
  kkulPath = { kit, key, path };
  return path;
}

/** 빛을 차례로 켠다(k 0 → 1). 키(반짝임)와 노출이 먼저, 림 다음, 대기·뒤·객석은 마지막.
 *  k = GLINT면 반짝임 하나만 남는다(A4 뒤 검정에서 꿀붕이가 반짝임으로 켜진다) */
const GLINT = 0.15;
function lightsOut(kit: OpeningKit, k: number) {
  const amb = sm(0.55, 1, k);
  kit.macroEnvLevel *= amb;
  kit.backdrop.level *= amb;
  kit.ctx.gains.lights *= amb;
  kit.burst.intensity *= sm(0.3, 0.8, k);
  kit.macroKeyLevel *= sm(0, 0.45, k);
  kit.exposure = Math.max(sm(0, 0.25, k), 0.0001);
}

/** 꿀붕이 장면(u = 장면 안 시각). 룩은 A4와 같은 근접 상태(O5 3.0초) 위에 림·키 두 빛. 끝은 끄지 않는다(하드 컷) */
function kkulShot(kit: OpeningKit, u: number) {
  O5.choreograph(3.0, kit, NO_RUN);
  hideWide(kit);
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  kit.exposure = 1;
  kit.ctx.trophy.rotation.y = deg(-6 + TURN * u);
  kit.camera.path = getKkulPath(kit);
  // 왼쪽 뒤 위 림(윤곽) + 오른쪽 앞 위 키, 뒤는 호박빛 대기
  const rk = kit.burst;
  rk.position.set(...around(KKUL.az - 120, 4.2, 8.4));
  rk.target.position.set(0, 6.9, -0.2);
  rk.intensity = 46;
  rk.angle = 0.55;
  rk.penumbra = 0.8;
  rk.distance = 0;
  rk.decay = 2;
  rk.target.updateMatrixWorld();
  const mk = kit.macroKey;
  mk.position.set(...around(KKUL.az + 30, 5.2, 9.2));
  mk.target.position.set(0, 6.9, -0.2);
  mk.angle = 0.6;
  mk.penumbra = 1;
  mk.target.updateMatrixWorld();
  kit.macroKeyLevel = 0.22;
  kit.macroEnvLevel = 0.42;
  lightsOut(kit, GLINT + (1 - GLINT) * sm(0, FADE_IN, u));
}

/** 0→1, u < a: 가속(c1·u²), 그 뒤 감속(1 − c2·(1−u)³). 값·기울기가 a에서 이어진다 */
function dropEase(u: number, a: number): number {
  const c1 = 1 / (a * a + (2 * a * (1 - a)) / 3);
  if (u < a) return c1 * u * u;
  const c2 = (2 * c1 * a) / (3 * (1 - a) * (1 - a));
  return 1 - c2 * Math.pow(1 - u, 3);
}

/** 꿀붕이 머리 반지름(m, 초점을 앞면에 맞출 때) */
const KKUL_HEAD_R = 0.8;
/** 진행 p(0~1)에서의 카메라. 끝은 꿀붕이 머리 정면 살짝 아래(머리 전체가 화면 안: 데스크톱 거리 3.9, 모바일 4.3) */
function landPose(kit: OpeningKit, p: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } {
  const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
  const yaw = Math.atan2(w.pos.x, w.pos.z) + TAIL.arc;
  const d = kit.portrait ? 4.3 : 3.9;
  const head = new THREE.Vector3(0, TAIL.headY, 0);
  const end = new THREE.Vector3(Math.sin(yaw) * d, TAIL.headY - 0.35, Math.cos(yaw) * d);
  // 2차 베지어: 가운데 제어점을 들어 올려 호로(위로 크레인 + 옆으로 돌아 들어감)
  const mid = w.pos.clone().lerp(end, 0.5);
  mid.y += TAIL.lift;
  const q = 1 - p;
  const pos = w.pos.clone().multiplyScalar(q * q).addScaledVector(mid, 2 * q * p).addScaledVector(end, p * p);
  // 시선은 조금 앞서 머리로(틸트 업)
  const lk = Math.min(1, p * 1.15);
  const look = w.look.clone().lerp(head, lk * lk * (3 - 2 * lk));
  // 초점은 머리 가운데가 아니라 카메라를 향한 앞면(머리 반지름 약 0.8m). 가운데에 맞추면 다가가는 동안 꿀붕이 자체가 흐렸다(2026-12-14 사용자 지적)
  const focus = Math.max(0.5, pos.distanceTo(head) - KKUL_HEAD_R);
  return { pos, look, fov: w.fov, focus, aperture: lerp(0, 0.0012, sm(0.35, 1, p)) };
}
/** landPose(p)에서 u(0~1)만큼 위로 올라가며 앵글이 들린 카메라 */
function upPose(kit: OpeningKit, p: number, u: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } {
  const a = landPose(kit, p);
  const end = landPose(kit, 1);
  const k = u * u * (3 - 2 * u);
  const endPos = end.pos.clone();
  endPos.y += TAIL.upLift;
  const endLook = end.look.clone();
  endLook.y += TAIL.upLook;
  const pos = a.pos.clone().lerp(endPos, k);
  const look = a.look.clone().lerp(endLook, k);
  return { pos, look, fov: a.fov, focus: pos.distanceTo(look), aperture: lerp(a.aperture, 0, k) };
}
const upRec: { kit: OpeningKit | null; p: number; u: number; path: FnPath | null } = { kit: null, p: 0, u: 0, path: null };
function upPath(kit: OpeningKit, p: number, u: number): FnPath {
  upRec.p = p;
  upRec.u = u;
  if (upRec.kit === kit && upRec.path) return upRec.path;
  upRec.kit = kit;
  upRec.path = new FnPath(() => upPose(upRec.kit!, upRec.p, upRec.u));
  return upRec.path;
}
const quintic = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);
/** 카메라 진행(c = CARDS_AT부터 초). 앞이 더 느린 곡선(u^1.4), end에 닿을 때도 아직 감속 중이라 꺼지는 동안 멈춰 보이지 않는다 */
function landProgress(c: number): number {
  const u = clamp01((c - TAIL.start) / (TAIL.end - TAIL.start));
  return quintic(Math.pow(u, 1.4));
}
const landRec: { kit: OpeningKit | null; p: number; path: FnPath | null } = { kit: null, p: 0, path: null };
function landPath(kit: OpeningKit, p: number): FnPath {
  landRec.p = p;
  if (landRec.kit === kit && landRec.path) return landRec.path;
  landRec.kit = kit;
  landRec.path = new FnPath(() => landPose(landRec.kit!, landRec.p));
  return landRec.path;
}

export type O5AppOpening = Opening & {
  mountAt: number;
  restAt: number;
  times: O5AppTimes;
  veil(t: number): number;
  prepare(kit: OpeningKit): Promise<void>;
};

export function makeO5App(): O5AppOpening {
  const T = O5_APP_TIMES;
  const HANDOFF = T.handoffAt;
  return {
    id: 'O5-app',
    times: T,
    veil,
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + PICK_AFTER,
    restAt: T.restAt,
    holdAt: CARDS_AT - 0.1,
    // 대결 화면 마운트와 첫 그리기(래스터·GPU 파이프라인 멈춤 약 0.45초)는 A4 뒤 검정(0.45초) 안에서.
    // 숨은 대결 화면은 투명도 0.002로 그려 두어 이음 순간에 처음 그리며 멈추지 않게 한다(awards.module.css)
    mountAt: A4_BLACK + 0.02,
    // 입장(막 뒤)·A4·잠김·꿀붕이·와이드 떠오름·92편·이음 직전·이음
    warmTimes: [0.2, A4_AT + 1.0, A4_AT + 3.9, KKUL_AT + 1.5, WIDE_AT + 0.6, WIDE_AT + 2.6, CARDS_AT + 0.4, CARDS_AT + 1.2, HANDOFF - 0.5, HANDOFF, HANDOFF + 1.0],
    // 92편 물결이 끝나는 때(세로가 늦다, 약 T2b 8.6) ~ 두 판이 떠나기 전
    allPostersWindow: [WOFF + 8.6, CARDS_AT],
    prepare: (kit) => O5.prepare(kit),
    setup: (kit) => O5.setup(kit),
    idle(kit) {
      O5.idle(kit);
      hideWide(kit);
    },
    choreograph(t, kit, run) {
      const fp = kit.posters;
      if (fp) {
        fp.shape.fill(1);
        fp.crop.fill(1);
      }
      kit.backdrop.seam = 0;
      if (t < A4_AT) {
        // 검은 막 뒤: 입장 무대 그대로
        O5.idle(kit);
        hideWide(kit);
        return;
      }
      if (t < KKUL_AT) {
        // A4(막이 걷히며 떠오른다). 회전이 끝나기 전(A4 시계 3.7)부터 잠겨 4.4에 검정(대결 화면 마운트 멈춤을 가린다)
        const a = t - A4_AT;
        moveClip('T2b', Math.min(a, A4_DARK), kit, run);
        kit.burst.intensity *= lerp(1, A4_RAKE_LOW, sm(1.9, 2.7, a));
        darken(kit, 1 - sm(A4_FADE0, A4_DARK, a));
        return;
      }
      if (t < WIDE_AT + CUT_HOLD) {
        const u = t - KKUL_AT;
        kkulShot(kit, u);
        kit.backdrop.seam = 1;
        kit.backdrop.seamY = SEAM_Y;
        kit.camera.path = zoomed(kit.camera.path as CamSampler, KKUL_DRIFT * clamp01(u / SHOT_LEN));
        return;
      }
      moveClip('T2b', Math.min(t - WOFF, T2B_LEN), kit, run);
      const c = t - CARDS_AT;
      if (c >= TAIL.start) kit.camera.path = landPath(kit, landProgress(c));
      if (!kit.posters || t < CARDS_AT) return;
      tail(c, t - HANDOFF, kit, run);
    },
    handoffCamera(kit) {
      return upPose(kit, 1, 1);
    },
  };
}

/** 끝(c = CARDS_AT부터, b = 이음부터 초): 다가가며 객석 → 트로피 순서로 꺼지고, 검정 안에서 앵글이 들린 뒤 위에서 첫 판 두 포스터가 내려와 선다 */
function tail(c: number, b: number, kit: OpeningKit, run: OpeningRun) {
  const f = kit.posters!;
  const g = kit.ctx.gains;
  const { pair, cards } = run;
  // 객석 단을 와이드 방향으로 돌려 둔다(시안 때부터 매 프레임 불렀다)
  audRotated(kit);
  // 2D처럼 읽히는 선(트로피 뒤 원호 링·계단 금선)은 끈다
  const k = sm(0, 0.6, c);
  g.halo *= 1 - k;
  kit.stairEdge *= 1 - k;
  const rk = kit.burst;
  rk.color.set(0xffd2a0);
  rk.penumbra = 0.5;
  rk.distance = 0;
  rk.decay = 2;
  rk.intensity = 0;
  // 판은 내려올 때부터 대결 카드 명암(posters grade)을 지녀 이음에서 명암이 툭 생기지 않는다
  f.grade.fill(0);
  const p = landProgress(c);
  kit.camera.path = upPath(kit, p, clamp01((c - TAIL.rise) / TAIL.riseLen));
  const houseOff = sm(TAIL.houseOff, TAIL.houseOff + TAIL.houseLen, c);
  const dim = lerp(1, 0.3, sm(0.25, 1, p)) * (1 - houseOff);
  for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
  kit.backdrop.level *= 1 - houseOff;
  // 트로피를 비추는 빛만 끈다. darken()은 노출까지 0으로 내려 내려오는 포스터도 안 보인다
  const lightK = 1 - sm(TAIL.dark, TAIL.dark + TAIL.darkLen, c);
  kit.burst.intensity *= lightK;
  kit.macroKeyLevel *= lightK;
  kit.macroEnvLevel *= lightK;
  kit.backdrop.level *= lightK;
  g.lights *= lightK;
  kit.envLevel *= Math.max(lightK, 0.02);
  kit.floorReflect *= lightK;
  // 내려오는 판은 대결 카드(DOM, bloom 없음)와 같은 색으로 그려야 해서 bloom을 끈다
  if (c >= TAIL.drop) kit.bloomThreshold = 100;
  const lifts = run.lifts?.() ?? [1, 1];
  if (!pair || !cards) return;
  pair.forEach((pi, j) => {
    const sl = f.slots[pi];
    // DOM 카드가 다 덮은 뒤 무대 판을 거둔다
    const u = clamp01((c - TAIL.drop) / TAIL.dropLen);
    if (b >= 0.35 || u <= 0) {
      sl.s = 0;
      return;
    }
    sl.p.copy(cards[j].p);
    sl.q.copy(cards[j].q);
    sl.s = cards[j].s;
    f.flat[pi] = 1;
    f.pop[pi] = 1;
    // 대결 카드 그레이드 판은 lit을 그림 밝기 상한(--lift)으로 쓴다(posters.ts)
    f.lit[pi] = lifts[j];
    if (run.boxes) coverTo(f, pi, run.boxes[j], 1);
    // 다시보기 사진(4:3)은 DOM 카드가 1.334배 확대해 16:9 검은 띠를 잘라 낸다(awards.module.css). 판도 같은 만큼 자른다
    if (f.aspects[pi] > 1.2) {
      f.crop[pi * 2] *= 0.75;
      f.crop[pi * 2 + 1] *= 0.75;
    }
    f.grade[pi] = 1;
    // 판 높이(s × 세로 배율 × 4/3)의 clear배 위, 화면 위 가장자리 바로 바깥에서 출발
    const h = sl.s * f.shape[pi * 2 + 1] * (4 / 3);
    sl.p.y += (kit.portrait ? TAIL.clearTall : TAIL.clearWide) * h * (1 - dropEase(u, TAIL.peak));
  });
}

/** 판 i를 DOM 카드 상자(box, px)의 비율·object-fit: cover 잘림으로 e(0~1)만큼. 판 자리 s는 cardSlot(상자 안 3:4) 값 */
function coverTo(f: NonNullable<OpeningKit['posters']>, i: number, box: { w: number; h: number }, e: number) {
  const B = box.w / Math.max(1, box.h);
  const face = 3 / 4;
  // 그림 면을 상자 비율로(cardSlot은 상자 안에 3:4가 들어가는 크기)
  const fx = Math.max(1, B / face);
  const fy = Math.max(1, face / B);
  // 상자에 보이는 원본 부분(cover) ↔ 아틀라스 칸에 담긴 원본 부분(칸 비율 t로 cover)
  const t = f.cellAspect;
  const a = f.aspects[i] > 0 ? f.aspects[i] : t;
  const wd = Math.min(1, B / a);
  const hd = Math.min(1, a / B);
  const wc = Math.min(1, t / a);
  const hc = Math.min(1, a / t);
  let cx = Math.min(1, wd / wc);
  let cy = Math.min(1, hd / hc);
  // 칸에 없는 부분이 필요하면(원본이 칸보다 세로로 길 때) 비율을 지키며 칸 안에서 가장 가깝게
  const r = (t * cx) / cy;
  if (r > B) cx = (B * cy) / t;
  else if (r < B) cy = (t * cx) / B;
  f.shape[i * 2] = lerp(1, fx, e);
  f.shape[i * 2 + 1] = lerp(1, fy, e);
  f.crop[i * 2] = lerp(1, cx, e);
  f.crop[i * 2 + 1] = lerp(1, cy, e);
}

/** 시작하기 순간: 입장 카메라·트로피 각도를 적어 둔다(O5 룩 상태가 쓴다) */
export function beginO5App(kit: OpeningKit) {
  beginO5(kit);
}
