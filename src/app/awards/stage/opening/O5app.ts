// 오프닝 5차 실제 앱 안무(시작하기 → 첫 판). 12-13 확정안(시안 37, 보드 33차). 시안 1–36은 태그 awards-before-opening5-cleanup에 남아 있다.
//   시작하기 → 입장 화면(무대·글자·위촉장)이 검게 덮인다(DOM 검은 막 0.35초) → 검정 → A4가 어둠에서 떠오른다(막이 걷힘 0.7초)
//   → A4 근접(고정 카메라, 트로피 3°/초, 끝은 '2026 · YASIRO'). 회전이 끝나기 전부터 어두워진다
//   → 검정(대결 화면을 이때 숨겨 얹는다) → 꿀붕이(반짝임에서 켜짐, 트로피 3°/초, 느린 다가감) → 서서히 어두워져 검정
//   → T2b 와이드(트로피·92편)가 3초에 걸쳐 켜진다 → 카메라가 와이드부터 한 번의 긴 이동으로 꿀붕이 머리로 다가가다 꺼지지 않은 채 쭉 위로 올라가며 고개도 들고
//   → 꿀붕이가 화면 아래로 빠져나가면 위에서 첫 판 두 포스터가 빨라지며 내려와 세게 서는 동안 무대가 꺼지고 → 그 자리를 대결 화면 카드가 덮는다(2026-12-14 개정).
// 들어가기 검은 막: 위촉장(top layer) 위를 덮어야 해서 모달 <dialog>(SetupScreen)다. 불투명도는 무대가 매 프레임 veil(t)로 정한다.
// 위촉장을 투명도로 페이드하면 GPU 래스터 파이프라인을 만들며 약 0.12초 멈췄다(컷1 계측). 단색 막의 불투명도는 그 멈춤이 없다.
import * as THREE from 'three';
import type { OpeningKit } from './index';
import { O5, around, beginO5 } from './O5';
import type { Opening, OpeningRun } from './run';
import { FnPath, MOVE_LEN, audHouse, audRotated, darken, hideWide, moveClip, wideCamera, wideRise } from './O5wide';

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
/** 꿀붕이 장면: 떠오름, 어두워지기 시작(장면 안 시각), 검정까지 걸리는 시간.
 *  2026-12-31 사용자 결정(비교 영상): 예전 하드 컷은 "툭 끊긴다, 갑자기 어두워진다" → 1.5초 페이드아웃(0.7초 안 대신). 어두워지는 동안에도 다가가기·회전은 같은 빠르기 */
const FADE_IN = 0.7;
const KKUL_FADE0 = 1.8;
const KKUL_FADE = 1.5;
const A4_BLACK = A4_AT + A4_DARK;
const KKUL_AT = A4_BLACK + BLACK_MOUNT;
/** 꿀붕이가 검정이 되고 와이드가 켜지기 시작하는 때 */
const WIDE_AT = KKUL_AT + KKUL_FADE0 + KKUL_FADE;
/** 와이드가 켜지는 시간(초). 2026-12-31 사용자 결정: 약 1초는 "너무 짧아서 갑자기 나온 듯" → 3초. 포스터 물결(T2b 6.0~)과 상승은 이만큼 늦다 */
const WIDE_RISE = 3;
/** 와이드가 다 켜지는 때(T2b 시계). 앞의 시각은 안무가 없는 구간이라 당겨 써도 된다 */
const T2B_LIT = 6.6;
/** 켜지는 곡선을 이만큼 앞에서 시작해 검정이 길어 보이지 않게 한다(초) */
const RISE_LEAD = 0.16;
const T2B_LEN = MOVE_LEN.T2b;
/** T2b 시계 = 앱 시각 − WOFF */
const WOFF = WIDE_AT + WIDE_RISE - T2B_LIT;
const CARDS_AT = WOFF + T2B_LEN;
/** 이음 뒤 그레인이 돌아오기 시작하는 때(판을 b ≥ 0.35에 거둔 뒤)와 걸리는 시간(초). REST_AFTER 안에 끝나야 한다(무대 시계가 멈춘다) */
const GRAIN_BACK = 0.4;
const GRAIN_BACK_LEN = 1.2;
/** 꿀붕이 뒤 하늘이 바닥 끝과 가로 선으로 맞닿았다 → 바닥 끝 방향 y(녹화 행에서 계산) 가까이를 바닥 먼 곳 색으로 잇는다 */
const SEAM_Y = -0.09;
/** 꿀붕이 장면 트로피 회전 속도(도/초). A4와 같다 */
const TURN = 3;

/** 끝(c = CARDS_AT부터 초). 카메라: start부터 와이드에서 꿀붕이 머리 앞을 지나 머리 위로 한 번에 비스듬히 올라간다(flyPose: 출발만 가속,
 *  꿀붕이가 화면을 벗어난 뒤 drop..stop에서만 감속). 꿀붕이가 빠져나간 뒤(drop)에 객석 houseOff..+houseLen·트로피 빛 dark..+darkLen이 꺼진다
 *  (대결 화면 검정 바탕으로 잇기. 노출은 그대로라 포스터는 보인다). 2026-12-14 사용자 요청: 어두워지지 말고, 멈추지 말고 쭉 위로.
 *  포스터 두 장: drop부터 dropLen 동안 화면 위 가장자리 바로 바깥(카드 상자 자리로 계산, 상자가 없을 때만 판 높이 × clear)에서 정지 출발 → peak까지 빨라지고 세게 감속,
 *  판은 대결 카드와 같은 색(posters.ts 그레이드가 ACES를 거꾸로 푼다). handoff에 대결 카드가 덮는다 */
const TAIL = {
  start: -2.6,
  headY: 6.9,
  arc: deg(6),
  /** 베지어 끝 높이(머리 위 m). 그 뒤는 직선으로 계속 올라간다. 첫 속도 V1의 기준 길이이기도 하다 */
  climb0: 3.4,
  /** 출발 램프(초), 첫 속도 배수(이전 판 등속 대비, 2026-12-14 사용자 요청 1.5배), 초당 빨라지는 비율(V1 대비) */
  accel: 1.4,
  speed: 1.5,
  rate: 1 / 6,
  /** 꿀붕이가 화면 아래로 빠지는 때 대비 포스터가 내려오기 시작하는 때(초). 음수면 빠지기 전에 위에서 들어온다
   *  (2026-12-14 프레임 검토: 0.1초 뒤에 내리면 빈 검정 0.4초가 끼어 따로 놀았다). 감속 시간은 내려오는 시간에 맞춘다 */
  exitPad: -0.15,
  /** 벽 포스터·객석은 포스터가 내려오기 전에 다 꺼진다. 받침 원판이 화면 아래로 빠지는 때(데스크톱 e ≈ 2.07, 녹화 it3c-d 11133ms
   *  한 프레임에 평균 휘도 약 −1.45) 전에 끝나게 1.7..2.3 → 1.25..2.05로 앞당기고 길게 둔다(겹치면 프레임당 −2.09였다) */
  houseOff: 1.25,
  houseLen: 0.8,
  dark: 2.55,
  darkLen: 0.6,
  drop: 2.4,
  dropLen: 0.8,
  /** 빨라지기 끝(u). 0.4면 판이 화면에 들어온 뒤 0.25초 넘게 더 빨라졌다(녹화 it2: 아래 가장자리 13 → 25px/프레임).
   *  들어오는 요소는 화면 안에서는 감속만 하게 앞당긴다 */
  peak: 0.2,
  /** 카드 상자(run.boxes)가 없을 때만 쓰는 출발 높이(판 높이 배수) */
  clearWide: 1.45,
  clearTall: 1.18,
  handoff: 2.4 + 0.8 + 0.15,
  /** 올라가는 동안 고개를 드는 각도와 시작·끝(c). 2026-12-31 사용자 요청("올라갈 때 카메라 각도도 위로"). 꿀붕이가 빠질 때까지 약 14도 */
  tilt: deg(16),
  tilt0: -1.75,
  tilt1: 0.95,
  /** 와이드가 켜질 때부터 출발(start)까지 이미 다가오던 처음 속도(m/초, 기기와 무관). 2026-12-14 사용자 요청: 컷 뒤에 줌을 시작하지 말고
   *  컷보다 먼 곳에서 다가오던 카메라를 이어받아 화면이 열리자마자 움직이게. 0.6m/초는 데스크톱 와이드 거리 18.6m에서
   *  확대 약 3%/초로, 받아들여진 꿀붕이 컷 직후(약 2%/초)와 같은 크기다. V1 비율(0.1)로 두면 V1이 4.0m/초인 모바일은 0.4m/초로
   *  느려져(녹화 vfp1-m 실측) m/초로 둔다. 기기별 V1 비율은 fly()의 v0. 램프 뒤 속도는 V1 그대로(상승 1.5배 유지) */
  v0Speed: 0.6,
} as const;
/** 와이드가 켜지기 시작하는 순간의 c(= CARDS_AT부터 초). 이때부터 비행 경로를 쓴다(출발 전에는 와이드 자리 뒤에서 v0로 다가온다) */
const PRE_FROM = -(CARDS_AT - WIDE_AT);
/** 대결 화면 글자가 차례로 나타나는 시간(awards.module.css data-arriving)과 맞춘 고르기 시작 */
const PICK_AFTER = 1.2;
/** 이음 뒤 무대 시계를 멈추는 때 */
const REST_AFTER = 2.2;
/** 카드(대진)를 기다리며 느려진 시계가 holdAt 뒤로 더 가는 최대 초(AwardsStage가 timesFor().holdSlip으로 읽는다) */
const HOLD_SLIP = 0.25;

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
/** 꿀붕이 머리 끝(뿔 포함) 높이(m) + 빛 번짐 여유. 이 점이 화면 아래로 빠지면 꿀붕이가 안 보인다 */
const KKUL_TOP = 7.95;
/** 꿀붕이 머리 반지름(m, 초점을 머리 가운데가 아니라 앞면(얼굴)에 맞출 때) */
const KKUL_HEAD_R = 0.8;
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
      return { pos, look: s.look.clone(), fov: s.fov, focus: Math.max(0.5, pos.distanceTo(s.look) - KKUL_HEAD_R), aperture: s.aperture };
    });
  return zoomFn;
}
/** 꿀붕이 장면 내내 등속으로 다가가는 거리 비율(초당. 3.7초에 0.09였다). 컷까지 멈추지 않는다:
 *  예전엔 SHOT_LEN에서 멈춰 컷 0.45초 전부터 정지 화면이었다(녹화 base-d 7300~7600ms 0.00m/s) */
const KKUL_RATE = 0.09 / 3.7;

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
  // 초점은 머리 가운데가 아니라 앞면(얼굴)
  const path = new FnPath(() => ({ pos: pos.clone(), look: look.clone(), fov, focus: pos.distanceTo(look) - KKUL_HEAD_R, aperture: ap }));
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

/** 꿀붕이 장면(u = 장면 안 시각). 룩은 A4와 같은 근접 상태(O5 3.0초) 위에 림·키 두 빛. 끝은 노출로 서서히 끈다 */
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
  // 제곱: 눈에 보이는 밝기가 고르게 준다(그대로 두면 끝에서 한꺼번에 꺼져 보인다)
  const dark = sm(KKUL_FADE0, KKUL_FADE0 + KKUL_FADE, u);
  kit.exposure = Math.max(kit.exposure * (1 - dark) * (1 - dark), 0.0001);
  // 무대(createStage applyLights)는 gains를 다음 프레임에 쓴다. 근접 장면 값을 남기면 와이드 첫 프레임이 한 번 번쩍인다(평균 휘도 0 → 0.72 → 0.02, 녹화)
  const g = kit.ctx.gains;
  g.lights *= 1 - dark;
  g.halo *= 1 - dark;
  g.dust *= 1 - dark;
  g.haze *= 1 - dark;
}

/** 0→1, u < a: 가속(c1·u²), 그 뒤 감속(1 − c2·(1−u)³). 값·기울기가 a에서 이어진다 */
function dropEase(u: number, a: number): number {
  const c1 = 1 / (a * a + (2 * a * (1 - a)) / 3);
  if (u < a) return c1 * u * u;
  const c2 = (2 * c1 * a) / (3 * (1 - a) * (1 - a));
  return 1 - c2 * Math.pow(1 - u, 3);
}

type Pose = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number };

/** 끝 비행(2026-12-14 사용자 요청: 멈추지 말고 쭉 위로, 올라갈 때 가속, 카메라 각도는 꿀붕이를 바라보지 않는다,
 *  꿀붕이가 안 보이면 바로 두 포스터. 오프닝이 짧아져도 된다).
 *  자리: 와이드 → (꿀붕이 머리 앞을 조종점으로 하는 2차 베지어) → 머리 위 climb0, 그 뒤로는 끝 방향 그대로 직선. 방향은 와이드에서 위로만 든다(flyDir).
 *  속도: 출발 램프(accel초) → 첫 속도 V1(이전 판 등속 × speed)에서 초당 rate×V1씩 빨라짐 → 포스터가 내려오는 drop..stop에서만 감속.
 *  drop은 기기마다 꿀붕이 머리 끝이 화면 아래로 빠지는 때 + exitPad(flyTimes). 끝 장면의 다른 사건(객석·빛 끄기, 이음)은 drop을 따라 옮긴다 */
function flyGeom(kit: OpeningKit) {
  const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
  const yaw = Math.atan2(w.pos.x, w.pos.z) + TAIL.arc;
  const d = kit.portrait ? 4.3 : 3.9;
  const ctrl = new THREE.Vector3(Math.sin(yaw) * d, TAIL.headY - 0.35, Math.cos(yaw) * d);
  const end = new THREE.Vector3(Math.sin(yaw) * d * 0.9, TAIL.headY + TAIL.climb0, Math.cos(yaw) * d * 0.9);
  const dir = w.look.clone().sub(w.pos).normalize();
  return { w, ctrl, end, dir, tan: end.clone().sub(ctrl).normalize() };
}
const FLY_N = 96;
function bez(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, s: number): THREE.Vector3 {
  const q = 1 - s;
  return a.clone().multiplyScalar(q * q).addScaledVector(b, 2 * q * s).addScaledVector(c, s * s);
}
/** 이전 판의 속도 단위 합(시간 5.6초, 램프 1.4초, 감속 0.6초, 등속). V1 = 베지어 길이 / 이 값 */
const FLY_UNITS0 = 5.6 - 1.4 / 2 - 0.6 / 2;
/** 와이드 방향에서 고개를 든 방향(c) */
function flyDir(g: ReturnType<typeof flyGeom>, c: number): THREE.Vector3 {
  const u = clamp01((c - TAIL.tilt0) / (TAIL.tilt1 - TAIL.tilt0));
  const a = TAIL.tilt * u * u * u * (u * (6 * u - 15) + 10);
  const right = new THREE.Vector3().crossVectors(g.dir, new THREE.Vector3(0, 1, 0)).normalize();
  return g.dir.clone().applyAxisAngle(right, a);
}
/** dim: 불 끄기의 기준(고개를 들지 않았을 때 꿀붕이가 빠지는 때. 고개를 들어도 꺼지는 시각은 그대로 둔다: 2026-12-31 사용자 지적),
 *  drop: 판이 내려오기 시작(고개를 든 화면에서 꿀붕이가 빠지는 때), brake: 카메라 감속 시작(= 꿀붕이가 빠지는 때, 판은 카메라에 붙어 있어 감속과 무관), stop: 멈춤(= 이음) */
type Fly = { g: ReturnType<typeof flyGeom>; len: number[]; L: number; v1: number; v0: number; dim: number; drop: number; brake: number; stop: number };
/** 출발 뒤 t초에 간 거리(V1 단위, 감속 없이)와 그때 속도. t < 0(컷 ~ 출발)은 처음 속도 V0(V1 대비)로 다가오는 중(거리는 음수 = 와이드 자리 뒤) */
function flyFree(t: number, V0: number): { x: number; v: number } {
  const A = TAIL.accel;
  if (t < 0) return { x: V0 * t, v: V0 };
  if (t < A) return { x: V0 * t + ((1 - V0) * t * t) / (2 * A), v: V0 + ((1 - V0) * t) / A };
  const u = t - A;
  return { x: V0 * A + ((1 - V0) * A) / 2 + u + (TAIL.rate * u * u) / 2, v: 1 + TAIL.rate * u };
}
function flyUnitsAt(f: Fly, c: number): number {
  const t = Math.max(PRE_FROM - TAIL.start, c - TAIL.start);
  const tD = f.brake - TAIL.start;
  if (t <= tD) return flyFree(t, f.v0).x;
  const { x, v } = flyFree(tD, f.v0);
  const D = f.stop - f.brake;
  const r = Math.max(0, f.stop - TAIL.start - t);
  return x + (v * (D * D - r * r)) / (2 * D);
}
function flyPosAt(f: Fly, m: number): THREE.Vector3 {
  const { g, len, L } = f;
  if (m >= L) return g.end.clone().addScaledVector(g.tan, m - L);
  // 출발 전(컷 ~ start): 와이드 자리 뒤, 베지어 첫 방향의 연장선 위
  if (m < 0) return g.w.pos.clone().addScaledVector(g.ctrl.clone().sub(g.w.pos).normalize(), m);
  const q = m / L;
  let i = 1;
  while (i < len.length - 1 && len[i] < q) i++;
  const s = (i - 1 + (q - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1])) / (len.length - 1);
  return bez(g.w.pos, g.ctrl, g.end, s);
}
const flyRec: { kit: OpeningKit | null; key: string; f: Fly | null } = { kit: null, key: '', f: null };
function fly(kit: OpeningKit): Fly {
  const key = `${kit.portrait}|${kit.ctx.camera.aspect.toFixed(4)}`;
  if (flyRec.kit === kit && flyRec.key === key && flyRec.f) return flyRec.f;
  const g = flyGeom(kit);
  const len = [0];
  let prev = g.w.pos.clone();
  for (let i = 1; i <= FLY_N; i++) {
    const p = bez(g.w.pos, g.ctrl, g.end, i / FLY_N);
    len.push(len[i - 1] + p.distanceTo(prev));
    prev = p;
  }
  const L = len[FLY_N];
  for (let i = 0; i <= FLY_N; i++) len[i] /= L;
  const v1 = (TAIL.speed * L) / FLY_UNITS0;
  const f: Fly = { g, len, L, v1, v0: Math.min(1, TAIL.v0Speed / v1), dim: TAIL.drop, drop: TAIL.drop, brake: TAIL.drop, stop: TAIL.handoff };
  // 꿀붕이 머리 끝이 화면 아래 가장자리 밖으로 나가는 때(감속 없는 움직임으로 1/60초씩)
  const cam = new THREE.PerspectiveCamera(g.w.fov, kit.ctx.camera.aspect, 0.1, 200);
  const top = new THREE.Vector3();
  const exitAt = (dirAt: (c: number) => THREE.Vector3): number | null => {
    for (let c = TAIL.start + TAIL.accel; c < TAIL.drop; c += 1 / 60) {
      const pos = flyPosAt(f, f.v1 * flyFree(c - TAIL.start, f.v0).x);
      cam.position.copy(pos);
      cam.lookAt(pos.clone().add(dirAt(c)));
      cam.updateMatrixWorld();
      if (top.set(0, KKUL_TOP, 0).project(cam).y < -1) return c;
    }
    return null;
  };
  const level = exitAt(() => g.dir);
  if (level !== null) f.dim = Math.min(TAIL.drop, level + TAIL.exitPad);
  const tilted = exitAt((c) => flyDir(g, c));
  if (tilted !== null) {
    f.drop = Math.min(TAIL.drop, tilted + TAIL.exitPad);
    f.brake = Math.max(f.drop, tilted);
  }
  f.stop = f.drop + (TAIL.handoff - TAIL.drop);
  Object.assign(flyRec, { kit, key, f });
  return f;
}
/** 기기별 판·이음 시각 이동(초, 0 이하): 기본 TAIL.drop보다 꿀붕이가 일찍 빠지면 그만큼 앞당긴다 */
function tailShift(kit: OpeningKit): number {
  return fly(kit).drop - TAIL.drop;
}
/** 불 끄기(객석·트로피 빛·그레인)의 시각 이동. 고개를 드는 것과 무관하다 */
function dimShift(kit: OpeningKit): number {
  return fly(kit).dim - TAIL.drop;
}
function flyPose(kit: OpeningKit, c: number): Pose {
  const f = fly(kit);
  const pos = flyPosAt(f, f.v1 * flyUnitsAt(f, c));
  // 방향은 와이드에서 고개만 든다(꿀붕이를 바라보지 않는다). 움직이는 동안 심도는 쓰지 않는다
  return { pos, look: pos.clone().addScaledVector(flyDir(f.g, c), 10), fov: f.g.w.fov, focus: 10, aperture: 0 };
}
const flyPathRec: { kit: OpeningKit | null; c: number; path: FnPath | null } = { kit: null, c: 0, path: null };
function flyPath(kit: OpeningKit, c: number): FnPath {
  flyPathRec.c = c;
  if (flyPathRec.kit === kit && flyPathRec.path) return flyPathRec.path;
  flyPathRec.kit = kit;
  flyPathRec.path = new FnPath(() => flyPose(flyPathRec.kit!, flyPathRec.c));
  return flyPathRec.path;
}

export type O5AppOpening = Opening & {
  mountAt: number;
  restAt: number;
  times: O5AppTimes;
  veil(t: number): number;
  /** 입장 화면 필름 그레인·비네트 불투명도(0~1). 객석과 같은 곡선(houseOff)으로 꺼졌다가 판을 거둔 뒤 대결 배경으로 돌아온다 */
  grain(t: number, kit: OpeningKit): number;
  prepare(kit: OpeningKit): Promise<void>;
  /** 기기(화면 비율)별 시각: 꿀붕이가 빠지는 때에 맞춰 이음이 앞당겨진다 */
  timesFor(kit: OpeningKit): { handoffAt: number; pickableAt: number; holdAt: number; holdSlip: number; restAt: number };
};

export function makeO5App(): O5AppOpening {
  const T = O5_APP_TIMES;
  const HANDOFF = T.handoffAt;
  return {
    id: 'O5-app',
    times: T,
    veil,
    // 그레인은 무대 캔버스 위 DOM이라 내려오는 판에만 얹히고 대결 카드에는 없다: 이음 전 판의 검정이 6/255 떠 있다가
    // 무대가 걷히는 0.5초 동안 그림이 어두워지고 잡음이 빠졌다(2026-12-15 사용자 지적). 판이 내려오기 전에 객석과 함께 뺐다가,
    // 판을 거둔 뒤(불투명한 카드 뒤 바탕에만 얹힌다) 천천히 되돌린다: 대결 배경(그레인 낀 검정 ≈ 페이지 바탕 #07070A)은 그대로
    grain(t, kit) {
      const c = t - CARDS_AT;
      const b = c - TAIL.handoff - tailShift(kit);
      return Math.max(1 - sm(TAIL.houseOff, TAIL.houseOff + TAIL.houseLen, c - dimShift(kit)), sm(GRAIN_BACK, GRAIN_BACK + GRAIN_BACK_LEN, b));
    },
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + PICK_AFTER,
    restAt: T.restAt,
    holdAt: CARDS_AT - 0.1,
    // 대결 화면 마운트와 첫 그리기(래스터·GPU 파이프라인 멈춤 약 0.45초)는 A4 뒤 검정(0.45초) 안에서.
    // 숨은 대결 화면은 투명도 0.002로 그려 두어 이음 순간에 처음 그리며 멈추지 않게 한다(awards.module.css)
    mountAt: A4_BLACK + 0.02,
    // 입장(막 뒤)·A4·잠김·꿀붕이·와이드 떠오름·92편·이음 직전·이음
    warmTimes: [0.2, A4_AT + 1.0, A4_AT + 3.9, KKUL_AT + 1.5, WOFF + 6.0, WOFF + 8.0, CARDS_AT + 0.4, CARDS_AT + 1.2, HANDOFF - 0.5, HANDOFF, HANDOFF + 1.0],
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
        fp.slabLevel = 1;
      }
      audHouse(kit, 1);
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
      if (t < WIDE_AT) {
        const u = t - KKUL_AT;
        kkulShot(kit, u);
        kit.backdrop.seam = 1;
        kit.backdrop.seamY = SEAM_Y;
        kit.camera.path = zoomed(kit.camera.path as CamSampler, KKUL_RATE * Math.max(0, u));
        return;
      }
      wideRise(kit, Math.min(t - WOFF, T2B_LEN), sm(-RISE_LEAD, WIDE_RISE, t - WIDE_AT));
      const c = t - CARDS_AT;
      kit.camera.path = flyPath(kit, c);
      if (!kit.posters || c < Math.min(0, TAIL.houseOff + dimShift(kit))) return;
      tail(c, c - TAIL.handoff - tailShift(kit), kit, run);
    },
    timesFor(kit) {
      const sh = tailShift(kit);
      const handoffAt = HANDOFF + sh;
      // 기다리는 동안 시계는 holdAt 뒤로 최대 HOLD_SLIP 더 간다(AwardsStage). 그만큼 당겨 두어야 늦게 온 카드도 판이 위 바깥(u = 0)에서 출발한다.
      // 예전 식(drop − 0.1)은 데스크톱 1568×764에서 drop이 c ≈ 0.13(녹화 it6b-d 이음 12.333초)이라 대기 끝(c = 0.15)이 drop을 지나쳤다
      const holdAt = CARDS_AT + Math.min(-0.1, TAIL.drop + sh - 0.1 - HOLD_SLIP);
      return { handoffAt, pickableAt: handoffAt + PICK_AFTER, holdAt, holdSlip: HOLD_SLIP, restAt: handoffAt + REST_AFTER };
    },
    handoffCamera(kit) {
      return flyPose(kit, fly(kit).stop);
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
  const rk = kit.burst;
  rk.color.set(0xffd2a0);
  rk.penumbra = 0.5;
  rk.distance = 0;
  rk.decay = 2;
  rk.intensity = 0;
  // 판은 내려올 때부터 대결 카드 명암(posters grade)을 지녀 이음에서 명암이 툭 생기지 않는다
  f.grade.fill(0);
  kit.camera.path = flyPath(kit, c);
  // 객석·빛 끄기는 e, 판 내려오기는 d(둘 다 기기별로 옮긴 시각)
  const e = c - dimShift(kit);
  const d = c - tailShift(kit);
  const houseOff = sm(TAIL.houseOff, TAIL.houseOff + TAIL.houseLen, e);
  // 벽 포스터 그림·금 틀·원호 링·계단 금선을 한 곡선(houseOff)으로 함께 끈다. 예전에는 그림 면이 비행 진행으로 따로 어두워져
  // tail() 첫 프레임에 화면 평균 휘도가 한 번에 31% 떨어졌고(녹화 base-d 10.72초), 금 틀은 트로피 빛(lightK)에서야,
  // 링은 c 기준이라 판이 내려올 때 빈 틀 격자·원호 조각이 남았다
  const dim = 1 - houseOff;
  for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
  f.slabLevel = dim;
  g.halo *= dim;
  kit.stairEdge *= dim;
  audHouse(kit, dim);
  kit.backdrop.level *= 1 - houseOff;
  // 트로피를 비추는 빛만 끈다. darken()은 노출까지 0으로 내려 내려오는 포스터도 안 보인다
  const lightK = 1 - sm(TAIL.dark, TAIL.dark + TAIL.darkLen, e);
  kit.burst.intensity *= lightK;
  kit.macroKeyLevel *= lightK;
  kit.macroEnvLevel *= lightK;
  kit.backdrop.level *= lightK;
  g.lights *= lightK;
  kit.envLevel *= Math.max(lightK, 0.02);
  kit.floorReflect *= lightK;
  // 내려오는 판은 대결 카드(DOM, bloom 없음)와 같은 색으로 그려야 해서 bloom을 끈다
  // 꿀붕이가 다 빠진 뒤에(drop − exitPad) 끈다. 더 일찍 끄면 아직 보이는 꿀붕이 빛 번짐이 툭 사라진다
  if (d >= TAIL.drop - TAIL.exitPad) kit.bloomThreshold = 100;
  const lifts = run.lifts?.() ?? [1, 1];
  if (!pair || !cards) return;
  // 카드 자리는 멈춘 카메라(handoff) 앞 월드 자리다. 카메라가 아직 감속하며 움직이는 동안 그대로 두면 판이 내려오며 커졌다
  // (2026-12-14 프레임 검토, 약 10%). 판을 지금 카메라에 붙인다: 멈춘 카메라 기준 자리 → 지금 카메라 기준 자리
  const toNow = camMatrix(flyPose(kit, c)).multiply(camMatrix(flyPose(kit, fly(kit).stop)).invert());
  const qNow = new THREE.Quaternion().setFromRotationMatrix(toNow);
  pair.forEach((pi, j) => {
    const sl = f.slots[pi];
    // DOM 카드가 다 덮은 뒤 무대 판을 거둔다
    const u = clamp01((d - TAIL.drop) / TAIL.dropLen);
    if (b >= 0.35 || u <= 0) {
      sl.s = 0;
      return;
    }
    sl.p.copy(cards[j].p).applyMatrix4(toNow);
    sl.q.copy(qNow).multiply(cards[j].q);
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
    // clear는 카드 상자 자리로 정한다: 상자 아래 가장자리(y + h) + 4px만큼 올리면 판 전체가 화면 위 바깥이다.
    // 고정 배수(1.45·1.18)는 녹화(base-d·base-m)에서 판이 첫 프레임에 21px·94px 통째로 나타났다(필요한 배수 1.61·1.69)
    // 상자 높이(box.h)는 그림 면 높이(판 높이 h의 0.94배, posters.ts commit)와 같으므로 그림 면 높이에 곱한다. h에 곱하면
    // 6.4% 더 위(데스크톱 약 36px)에서 출발해 판이 첫 0.1초 가까이 화면 밖에서만 움직였다(녹화 it6b-d: drop 11.383초, 처음 보임 11.500초)
    const box = run.boxes?.[j];
    const lift = box ? ((box.y + box.h + 4) / Math.max(1, box.h)) * 0.94 * h : (kit.portrait ? TAIL.clearTall : TAIL.clearWide) * h;
    // 화면 위쪽(카메라 위 방향)으로
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(sl.q);
    sl.p.addScaledVector(up, lift * (1 - dropEase(u, TAIL.peak)));
  });
}

/** 카메라 자세(pos·look) → 월드 행렬 */
function camMatrix(p: { pos: THREE.Vector3; look: THREE.Vector3 }): THREE.Matrix4 {
  const o = new THREE.Object3D();
  o.position.copy(p.pos);
  o.lookAt(p.look);
  o.updateMatrix();
  return o.matrix.clone();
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
