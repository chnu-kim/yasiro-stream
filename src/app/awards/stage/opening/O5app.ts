// 오프닝 5차 컷3 실제 앱 안무(시작하기 → 첫 판). 사용자 결정(보드 7, 12-01): 훑기는 S1(고정 카메라 + 트로피 회전), 하단 장면은 A4가 맡는다.
//   시작하기 → 입장 화면(무대·글자·위촉장)이 검게 덮인다(DOM 검은 막 0.35초) → 검정 → A4가 어둠에서 떠오른다(막이 걷힘 0.7초)
//   → A4 근접(고정 카메라, 트로피 3°/초, 끝은 '2026 · YASIRO'). 회전이 끝나기 전부터 어두워진다
//   → 검정(대결 화면을 이때 숨겨 얹는다) → 꿀붕이(고정 카메라, 트로피 3°/초) → 검정
//   → T2b 와이드(트로피·92편이 어둠에서 떠오름) → 첫 판 두 편이 객석 자리에서 카드 자리로 날아와 이음(카메라는 와이드 그대로).
// 장면 사이는 모두 검정으로 잠겼다 떠오른다. 카메라 자리 바꿈은 검은 동안만, 보이는 카메라 움직임은 없다.
// 들어가기 검은 막: 위촉장(top layer) 위를 덮어야 해서 모달 <dialog>(SetupScreen)다. 불투명도는 무대가 매 프레임 veil(t)로 정한다.
// 위촉장을 투명도로 페이드하면 GPU 래스터 파이프라인을 만들며 약 0.12초 멈췄다(컷1 계측). 단색 막의 불투명도는 그 멈춤이 없다.
import * as THREE from 'three';
import type { OpeningKit } from './index';
import { O5, around, beginO5 } from './O5';
import type { Opening, OpeningRun } from './O4-08';
import { fx31 } from './fx31';
import { FnPath, MOVE_LEN, audRotated, darken, hideWide, moveClip, wideCamera } from './O5wide';

export { cardSlot, type OpeningRun } from './O4-08';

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
/** A4 뒤 검정: 대결 화면 마운트·첫 그리기 멈춤(약 0.45초)이 다 들어가게 길게 */
const BLACK_MOUNT = 0.45;
/** 꿀붕이 뒤 검정 */
const BLACK = 0.3;
/** 꿀붕이 장면 길이와 그 안의 떠오름·잠김 */
const SHOT_LEN = 3.7;
const FADE_IN = 0.7;
const FADE_OUT = 0.7;
const A4_BLACK = A4_AT + A4_DARK;
const KKUL_AT = A4_BLACK + BLACK_MOUNT;
/** 와이드가 떠오르기 시작하는 때 = T2b 시계 5.4 */
const WIDE_AT = KKUL_AT + SHOT_LEN + BLACK;
const T2B_RISE = 5.4;
const T2B_LEN = MOVE_LEN.T2b;
/** T2b 시계 = 앱 시각 − WOFF */
const WOFF = WIDE_AT - T2B_RISE;
// ── 이음(컷4): 두 판이 객석에서 불려 나와(CALL) 트로피 위로 둥글게 넘어(ARC) 카드 화면 자리 먼 곳에 서고,
//    둘이 함께 시선 방향 그대로 앞으로 다가와(APPROACH) 살짝 넘었다 제자리에 앉는다(SETTLE). 카메라는 와이드 고정.
//    이음 뒤 무대는 그대로 남아 대결 화면의 배경이 된다(트로피 + 어둡게 낮춘 92편). 다 가라앉으면 무대 시계를 멈춘다(REST)
/** 불려 나옴: 판이 객석에서 카메라 쪽으로 0.6m 나오며 고르게 밝아진다 */
const CALL = 0.5;
/** 길: 첫 판 ARC0부터, 둘째 판은 ARC_GAP 늦게(둘 다 트로피 건너편 카드로 가면 ARC_GAP_X: 앞 판이 내려앉은 뒤 떠난다). 길이 ARC_LEN.
 *  화면 좌표로 정한 3차 곡선: 제자리에서 위로 → (트로피를 건너면) 트로피 머리 위 화면 윗단을 가로질러 → 카드 위에서 내려와 카드 화면 자리의 먼 점 */
const ARC0 = 0.3;
const ARC_GAP = 0.35;
const ARC_GAP_X = 1.0;
/** 건너는 길의 높이(NDC y 제어점, 1 = 화면 위 끝) */
const LANE_Y = 1.12;
const ARC_LEN = 1.3;
/** 다가옴(카메라에서 FAR → 2.95m)과 자리 잡기(→ 3m, 카드 자리) */
const APPROACH = 0.7;
const SETTLE = 0.25;
const FAR = 9;
const OVER = 2.95;
const FLY = ARC0 + ARC_GAP_X + ARC_LEN + APPROACH + SETTLE;
/** 날아오는 판 밝기(lit). 판 밝기 level 1.25와 곱해 약 1.0(흰 그림이 날지 않게) */
const FLY_LIT = 0.8;
/** 대결 배경: 92편 밝기 배율·채도, 무대 조명 배율 */
const BG_LIT = 0.22;
const BG_SAT = 0.55;
const BG_LIGHTS = 0.55;
/** 이음 뒤: 두 판은 DOM 카드가 다 덮은 뒤(RETURN0) 객석 자리로 돌아가 RETURN_LEN 동안 작게 → 제 크기로(어두운 배경 밝기) */
const RETURN0 = 0.4;
const RETURN_LEN = 1.5;
/** 대결 화면 글자가 차례로 나타나는 시간(awards.module.css data-arriving)과 맞춘 고르기 시작 */
const PICK_AFTER = 1.2;
/** 무대 시계를 멈추는 때(배경이 다 가라앉은 뒤) */
const REST_AFTER = RETURN0 + RETURN_LEN + 0.3;
/** 꿀붕이 장면 트로피 회전 속도(도/초). A4와 같다 */
const TURN = 3;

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
  /** 무대 시계를 멈춰도 되는 때(대결 배경이 다 가라앉음) */
  restAt: number;
}
export const O5_APP_TIMES: O5AppTimes = {
  veilBlack: A4_AT,
  veilEnd: VEIL_END,
  a4At: A4_AT,
  a4Black: A4_BLACK,
  kkulAt: KKUL_AT,
  wideAt: WIDE_AT,
  cardsAt: WOFF + T2B_LEN,
  handoffAt: WOFF + T2B_LEN + FLY,
  restAt: WOFF + T2B_LEN + FLY + REST_AFTER,
};

/** 들어가기 검은 막 불투명도(0~1) */
export function veil(t: number): number {
  if (t < VEIL_OUT0) return sm(0, VEIL_IN, t);
  return 1 - sm(VEIL_OUT0, VEIL_END, t);
}

const NO_RUN: OpeningRun = { pair: null, cards: null };

/** 14: 장면 끝 다가감. 검정이 다 덮이기 ZOOM_LEAD초 전부터 ZOOM_TAIL초 전까지, 시선점 쪽으로 거리의 ZOOM_K(부드럽게 시작·끝).
 *  초기 입장처럼 다가감이 거의 다 보인 뒤 막이 덮이게, 어두워짐은 끝 ZOOM_FADE초만(원래 0.7초).
 *  첫 녹화(다가감 1.0초 + 어두워짐 0.7초)는 꿀붕이가 크게 다가가기 전에 어두워졌다(A14-d 8.4초) */
const ZOOM_LEAD = 1.3;
const ZOOM_TAIL = -0.1;
const ZOOM_K = 0.55;
const ZOOM_FADE = 0.45;
type CamSampler = { sample(t: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } };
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
/** u = 장면 시각, dark = 검정이 다 덮이는 장면 시각 */
function zoomOut(kit: OpeningKit, u: number, dark: number) {
  const k = sm(dark - ZOOM_LEAD, dark + ZOOM_TAIL, u);
  if (k > 0 && kit.camera.path && kit.camera.path !== zoomFn) kit.camera.path = zoomed(kit.camera.path as CamSampler, ZOOM_K * k);
}

/** 꿀붕이(6.04–7.76m): 앞 조금 왼쪽에서 고정 카메라. 세로 화면은 frameW(m)가 화면 폭에 들어오게 */
const KKUL = { az: -8, distD: 6.4, distM: 7.2, y: 6.6, lookY: 6.9, fov: 21, frameW: 2.5 };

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

/** 20·21: 빛을 차례로 끈다(k 1 → 0). 대기·뒤·객석 먼저, 림 다음, 키(반짝임)와 노출은 마지막.
 *  GLINT에서 멈추면 반짝임 하나만 남는다(검정 동안 남는 요소) */
const GLINT = 0.15;
const CUT21 = 0.15;
function lightsOut(kit: OpeningKit, k: number) {
  const amb = sm(0.55, 1, k);
  kit.macroEnvLevel *= amb;
  kit.backdrop.level *= amb;
  kit.ctx.gains.lights *= amb;
  kit.burst.intensity *= sm(0.3, 0.8, k);
  kit.macroKeyLevel *= sm(0, 0.45, k);
  kit.exposure = Math.max(sm(0, 0.25, k), 0.0001);
}

/** 꿀붕이 장면(u = 장면 안 시각). 룩은 A4와 같은 근접 상태(O5 3.0초) 위에 림·키 두 빛 */
function kkulShot(kit: OpeningKit, u: number, fadeOut = FADE_OUT, mode: 'fade' | 'glint' | 'cut' = 'fade') {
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
  if (mode === 'fade') {
    darken(kit, sm(0, FADE_IN, u) * (1 - sm(SHOT_LEN - fadeOut, SHOT_LEN, u)));
    return;
  }
  // 반짝임에서 켜져(키 → 림 → 대기) 장면 끝에 반짝임으로 돌아간다. cut이면 끄지 않는다
  const kin = sm(0, FADE_IN, u);
  const kout = mode === 'cut' ? 1 : 1 - sm(SHOT_LEN - FADE_OUT, SHOT_LEN, u);
  lightsOut(kit, GLINT + (1 - GLINT) * Math.min(kin, kout));
}

/** 대결 화면 정지 시안(retro5 synthesis §4, 정지 화면 판정용 시험). null = 컷4(대조군) */
export type MatchProto = 'A' | 'B' | 'C';
export function matchProtoFromSearch(search: string): MatchProto | null {
  const v = new URLSearchParams(search).get('match');
  return v === 'A' || v === 'B' || v === 'C' ? v : null;
}
/** A 호명 장면 시안(12-01 choice11 = A): 1 어둠 속 컷(객석 판 근접 고정 컷), 2 판이 빛 속으로 한 걸음, 3 이름 자막. 0 = 11차 그대로.
 *  12-02 "다 별로, 호명 자체가 불필요·리듬 어색" → 호명 없이 92편에서 곧장 대결: 4 곧장(0.7초 암전), 5 가라앉혀 숨 고르기(92편만 내려가고 트로피 홀로 → 암전) */
/** 12-02 choice13 = 4, "앞뒤 장면이 이어지지 않는다" → 암전 없이 잇기: 6 디졸브(무대가 가라앉는 동안 카드가 겹쳐 떠오름), 7 두 판이 남아 이어 줌 */
/** 12-02 choice14 = 7 '그나마', 0.1초 리뷰 → 이음만 다시(다): 8 두 판이 카드 자리로 커지며 옮겨 감(카메라 고정),
 *  9 카메라가 두 판 쪽으로 다가가고 두 판이 카드 자리로(끝 카메라가 대결 배경), 10 남은 판 없이(무대가 다 가라앉은 뒤 카드·글자 한 번에) */
/** 12-02 밤(사용자 자는 동안) 조사 반영판(work/.../launch/research5-*.md): 11 = 7(두 판 제자리) + 근거, 12 = 8(두 판이 카드 자리로) + 근거.
 *  근거: 객석 구역 시차 소등(S5 §3-2), 두 판 밝기는 내리지 않음(R2 §4-3), 목적지 빛 먼저(R2 §4-2), 카메라 한 번 작게(입장 §2-6, 거리 6.5%·화각 고정),
 *  객석 0.08로 남김(R2 §4-2), 카드·글자 두 박(S5 A표) */
/** 12-03 사용자 "초기 버전(컷3)이 제일 나았다" → 13 = 컷3 이음(밝은 무대에서 두 판이 한 번에 날아와 앉고, 무대가 걷힌 깨끗한 대결 화면)
 *  + 그 뒤 고친 것(명판·사진 크롭·bloom 걷기·카드 자리 직선 경로). 비교 근거: launch/cand5/cut5-motion/why-initial.md */
/** 12-12 사용자 "넘어갈 때 꿀붕이 트로피가 줌되면서 넘어가던 초기 버전(입장 다가감)처럼" → 14 = 13 + 장면 사이 검정 전환(A4 → 꿀붕이, 꿀붕이 → 92편)마다
 *  카메라가 트로피로 다가가며 어두워진다(초기 입장: 0.9초 다가감, 가장 빠른 때 2/3 지점, 마지막에 막이 덮음) */
/** 12-12 사용자 "장면마다 확대는 촌스럽다. 운영 버전처럼 마지막에 확대" → 15 = 오프닝 장면 전환은 그대로(검정 페이드),
 *  92편 와이드 끝에서 한 번만 운영 입장과 같은 넘어가기: 카메라가 트로피로 1.35초(easeInOutCubic) 다가가고 0.9초부터 0.55초에 어두워진 뒤 첫 판 */
/** 12-12 15 리뷰(사용자 "시작도 끝도 너무 갑자기", 리뷰어 6 + 나: cut5-motion/review-15.md) →
 *  16 = 15의 확대를 고침: 와이드 정지 중에 아주 느리게 출발(quintic, 2.2초), 머리 높이로 들어 올리는 호 경로(운영 입장처럼 틸트 업),
 *  감속해 꿀붕이 머리에 착지(머리 전체가 화면 안) → 0.3초 머문 뒤 어두워짐. 다가가는 동안 객석은 낮추고 배경은 흐린다.
 *  17 = 16 + 정지 컷에 움직임: 꿀붕이 컷에 느린 다가감, 와이드부터 확대까지 한 번의 긴 카메라 이동(시작이 더 느림), 꿀붕이 잠김 0.45초 */
/** 12-12 사용자 "정지 컷에 움직이는 게 좋은데(17), 마지막 확대를 마무리하는 부분이 별로" → 17의 끝(완전히 멈춤 → 0.3초 정지 → 화면 통째로 꺼짐)을 바꾼 둘.
 *  18 = 17 + 멈추지 않고 아주 느리게 계속 다가가는 동안 객석이 먼저 꺼지고 트로피가 마지막에 꺼진다(정지 없음)
 *  19 = 18 + 감속하는 동안 빛 하나가 꿀붕이 머리를 왼쪽에서 오른쪽으로 훑고 지나간 뒤 꺼진다 */
/** 12-12 사용자 "R18 좋다" → 18이 기준. 다음 "같은 모양 검정 세 번이 슬라이드쇼 같다"(review-15 흐름 1번).
 *  조사(research5-broadcast-cuts): 검정을 건너 남는 요소가 있어야 이어져 읽히고, 남는 것 없는 완전 검정은 아주 짧게.
 *  20 = 18 + 장면 끝에 빛을 차례로 끈다(대기·뒤 → 림 → 키). 머리·테의 반짝임 하나가 검정 동안 남고, 다음 장면은 그 반짝임에서 켜진다(완전 검정 없음)
 *  21 = 20 + 꿀붕이 → 92편은 하드 컷(어두워지지 않고 0.15초 더 있다가, 트로피만 켜진 와이드로 바로) */
/** 12-12 사용자 "21이 더 낫다" → 21이 기준. 다음 흐름 2번 "대결 화면이 0.2초 만에 한꺼번에 뜨고 그 뒤 정지"(review-15).
 *  오프닝과 같은 문법(어둠에서 하나씩 켜짐)으로, 무대는 21 그대로이고 대결 화면 등장만 바꾼다(awards.module.css).
 *  22 = 두 판이 왼쪽부터 0.3초 간격으로 어둠에서 켜지고(0.9초), 글자는 그 뒤
 *  23 = 22 + 판 자리 빛 먼저(research5-unused-audit 3 '목적지 먼저 켜기'·research5-handoff 5 '무대 빛 남기기'): 빛 웅덩이가 켜진 뒤 그 안에서 판이 켜지고, 빛은 남는다 */
/** 12-13 사용자 "22·23 다 별로, 켜지는 방식이 문제"(검정에서 켜짐 자체). research5-handoff에서 안 해 본 이음 셋(사용자가 셋 다 고름).
 *  무대·확대는 21 그대로, 끝(트로피 → 대결)만 다르다.
 *  24 = 트로피에서 바로 컷(검정 없음): 트로피가 밝은 채 다가가다 이음 순간 대결 화면으로 끊는다(handoff 4 '시선 맞추기', 21의 꿀붕이 → 92편 컷과 같은 문법)
 *  25 = 트로피 빛 속에 두 판: 트로피가 완전히 꺼지지 않고 흐린 빛으로 남고, 그 위로 두 판이 겹쳐 떠오른다(handoff 5 '빛 이어 가기')
 *  26 = 무대 위에 대결: 객석·트로피 모두 검정까지 가지 않고 어둡게 켜진 무대가 대결 화면 바탕으로 남는다 */
export type MatchCall = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37;
/** 12-13 "24·25·26 셋 다 별로" → 실제 레퍼런스(launch/research6-refs): 넘어가는 순간마다 강한 사건 하나(LCK 금빛 날개 섬광, SF6 흰 섬광, UFC 금색 와이프, 롤드컵 빛기둥).
 *  지금까지는 모두 조용한 페이드였다. 무대·확대는 21 그대로(트로피는 끝까지 밝게).
 *  27 = 섬광(SF6·LCK): 트로피 빛이 하얗게 차올라 화면을 덮고, 섬광이 걷히며 대결 화면이 남는다
 *  28 = 무대 안 대결(LCK 아레나 대형 화면): 트로피 근접에서 무대 와이드로 컷, 어둑한 무대 안 카드 자리에 두 판이 환하게 켜지고 대결 화면이 겹쳐 온다. 무대는 바탕으로 남는다
 *  29 = 27의 섬광으로 28의 와이드에 들어간다(섬광은 와이드에서 걷힌다) */
/** 12-13 "27·28·29 다 별로" 뒤 사용자 제안: 30 = 꿀붕이 트로피 근접(21과 같음)에서 트로피가 암전된 뒤, 카메라가 위로 올라가며 앵글이 들리고
 *  어둠 속 위에서 포스터 두 장이 내려와 트로피 자리 양옆에 선다. 그 자리에 대결 화면 카드가 덮인다. 무대는 숨기지 않는다
 *  31 = 30 + TGA 2026 올해의 게임에서 본 넷(27차 보드, 사용자 "다 해보자"): 부문 제목 한 번(기존 문구, DOM .protoSub), 위 빛 원뿔이 먼저 켜지고
 *  판이 그 빛을 따라 내려옴(빛에 들어서며 밝아짐), 금빛 반짝이 비(fx31.ts), 검정 줄이기(제목이 트로피 암전과 겹치고 판이 30보다 일찍) */
export function matchCallFromSearch(search: string): MatchCall {
  const v = Number(new URLSearchParams(search).get('call'));
  return v >= 1 && v <= 37 && Number.isInteger(v) ? (v as MatchCall) : 0;
}
/** 호명 없는 A의 이음 시각(두 판 시작부터 초) */
/** 16·17 확대(c = CARDS_AT부터 초). 16: start..end 동안 quintic. 17: 와이드부터(start17) 시작, 앞이 더 느린 곡선(u^1.4).
 *  끝 hold초 머문 뒤 dark..dark+darkLen에 어두워지고 handoff에 대결 */
const LAND16 = { start: -0.6, start17: -2.6, end: 1.6, hold: 0.3, dark: 1.85, darkLen: 0.55, handoff: 2.5, headY: 6.9, arc: deg(6), lift: 0.4 } as const;
/** 18·19 끝: 진행이 1(착지 자세)에 닿는 때를 end까지 늦춰 꺼지는 동안에도 감속 중. 객석 houseOff..+houseLen, 트로피 dark..+darkLen.
 *  19 빛 훑기: sweep..+sweepLen 동안 머리 둘레 -70° → +70° */
const TAIL18 = { end: 2.7, houseOff: 1.35, houseLen: 0.6, dark: 1.85, darkLen: 0.6, handoff: 2.55, sweep: 1.0, sweepLen: 1.1 } as const;
/** 24–26 끝(c = CARDS_AT부터 초). cut: 24가 끊는 때(객석이 꺼지고 트로피만 남은 뒤, 아직 다가가는 중).
 *  overlap: 25·26 대결 화면이 떠오르기 시작하는 때(트로피가 흐려지는 중간, 검정 없이 겹친다).
 *  glow25: 25 트로피가 남는 밝기, stage26: 26 무대 전체가 남는 밝기, house26: 26 객석이 남는 비율 */
const TAIL24 = { cut: 2.3, overlap: 2.05, glow25: 0.45, stage26: 0.5, house26: 0.55, recede: 0.3 } as const;
/** 27–29(c = CARDS_AT부터 초). flare..cut: 섬광이 차오름(노출 1 → peak). 28·29는 cut에 와이드로 컷, hold초 뒤 DOM 대결 화면 */
const TAIL27 = { flare: 1.85, cut: 2.3, peak: 12, widePeak: 4.2, hold: 0.9 } as const;
/** 30(c = CARDS_AT부터 초). rise..rise+riseLen: 카메라가 머리 정면에서 lift만큼 올라가며 시선은 look만큼 들린다(틸트 업, 머리는 화면 아래쪽으로).
 *  drop: 포스터 두 장이 내려오기 시작(둘째는 dropGap 늦게), dropLen 동안 높이 dropH에서 카드 자리로(끝에 살짝 넘었다 섬).
 *  handoff에 대결 화면 카드가 그 자리에 덮인다 */
const TAIL30 = { rise: 2.4, riseLen: 1.3, lift: 0.8, look: 1.0, drop: 2.75, dropGap: 0.18, dropLen: 0.85, dropH: 2.6, handoff: 3.95 } as const;
/** 31(c = CARDS_AT부터 초). title: 부문 제목이 떠 있는 구간(트로피 암전 1.85–2.45와 겹쳐 빈 검정이 없다).
 *  cone..+coneLen: 빛 원뿔이 켜짐. drop: 첫 판이 내려오기 시작(30은 2.75). rain: 반짝이 시작. top: 원뿔 꼭대기(판 가운데 위 m) */
const TAIL31 = { title: [2.05, 2.85], cone: 2.55, coneLen: 0.5, drop: 2.95, rain: 2.85, top: 2.4, handoff: 4.3 } as const;
/** 32 = 30 다듬기(12-13 사용자 "30이 나음"): 완전한 검정을 0.2초로(트로피 암전 끝 2.45 → 2.55에 내려오기 시작, 30은 2.75),
 *  두 판이 동시에 내려온다(30은 둘째가 0.18초 늦음). 앵글 들림(2.4–3.7)이 끝나는 때에 이음 */
// dropWide: 가로 화면은 판이 화면 위 밖에서 더 오래 내려와 2.55에 시작하면 검정이 0.3초였다(12-13 녹화) → 0.1초 일찍
const TAIL32 = { drop: 2.55, dropWide: 2.45, dropGap: 0, handoff: 3.7 } as const;
/** 33 = 32 감속 고침(12-13 사용자 "감속이 어색"): 32는 하강(0.85초, 반동)이 15.85초에 끝난 뒤에도 앵글 들림이 0.4초 더 판을 화면 아래로 끌어
 *  '섰다 → 다시 움직임 → 섬' 두 번 감속이었다(프레임 측정). 하강을 앵글 들림 끝(end = rise + riseLen)에 함께 끝나는 easeOutCubic 한 번으로.
 *  하강이 길어져 처음 속도가 느려지므로 화면 밖에서 일찍 출발해 검정 0.2초를 지킨다(drop: 세로, dropWide: 가로, 32 녹화의 화면 진입 높이로 계산).
 *  판은 내려올 때부터 대결 카드 명암(posters grade)을 지녀 이음에서 명암이 툭 생기지 않는다. 다 선 뒤 0.1초 쉬고 이음 */
// 1차 녹화(2.44/2.1)는 화면 진입이 늦어 검정 0.3초 → 진입 높이로 다시 계산. lit: 3D 판이 DOM 카드보다 1.26배 밝아(이음 전후 판 안 밝기 0.79배) 맞춤
const TAIL33 = { drop: 2.2, dropWide: 1.96, lit: 0.9 * 0.79, end: TAIL30.rise + TAIL30.riseLen, handoff: TAIL30.rise + TAIL30.riseLen + 0.1 } as const;
/** 34 = 33 하강 고침(12-13 사용자 "가속·감속이 안 보여 촌스럽고, 더 빨리"): 33은 화면 밖에서 긴 곡선의 꼬리만 보여 거의 등속으로 읽혔다.
 *  화면 위 가장자리 바로 바깥(clear × 판 높이, 가로·세로)에서 정지 상태로 출발해 dropLen 동안 들어오며 빨라지고(peak 지점까지 ease-in) 세게 감속해 선다(ease-out cubic, 기울기 연속).
 *  앵글 들림은 rise..+riseLen으로 당겨 판이 거의 안 보일 때 끝난다(판 움직임에 카메라가 섞이지 않게). 33의 명암·밝기는 그대로 */
// clear: 1차 녹화(1.65/1.5)는 판이 하강 22–28%(거의 최고 속도)에서야 화면에 들어와 가속이 안 보이고 검정 0.3초였다.
// 실측 화면 밖 경계 = 판 높이 × 1.40(가로)·1.14(세로) → 그보다 조금만 위에서 출발
const TAIL34 = { rise: 2.2, riseLen: 0.55, drop: 2.6, dropLen: 0.6, peak: 0.4, clearWide: 1.45, clearTall: 1.18, handoff: 2.6 + 0.6 + 0.15 } as const;
/** 35 = 34 + 트로피 제자리 암전(12-13 사용자 "꿀붕이 트로피가 아래로 내려가는 모습이 안 보였으면"): 34는 앵글 들림(2.2–2.75)이 트로피가 꺼지는 동안이라
 *  트로피가 가라앉아 보였다. 들림을 트로피가 다 꺼진 뒤(2.45) 판이 화면에 들어오기 전(2.65)의 검정 0.2초 안으로 */
const TAIL35 = { rise: 2.45, riseLen: 0.2 } as const;
/** 36 = 35 마무리(12-13 사용자 "세세한 부분, 더하지 말고 완성도"). 0.1초 리뷰(scratchpad f35 시트)에서 찾은 결함만 고친다:
 *  A4 띠 왼쪽 탐(스치는 빛을 A4_RAKE_LOW배로), 꿀붕이 뒤 하늘·바닥 가로 선(SEAM_Y = 바닥 끝 방향 y, 녹화 행에서 계산),
 *  판이 선 뒤 글자가 1.1초 늦게 뜸(awards.module.css). 판 위아래 회색 띠는 그림 자체(썸네일 레터박스, DOM 카드에도 있음)라 두었다.
 *  37 = 36 + 모바일 대결 카드를 3:4로(36은 폭:높이 0.46이라 포스터가 많이 잘림) */
const A4_RAKE_LOW = 0.7;
const SEAM_Y = -0.09;
/** 0→1, u < a: 가속(c1·u²), 그 뒤 감속(1 − c2·(1−u)³). 값·기울기가 a에서 이어진다 */
function dropEase(u: number, a: number): number {
  const c1 = 1 / (a * a + (2 * a * (1 - a)) / 3);
  if (u < a) return c1 * u * u;
  const c2 = (2 * c1 * a) / (3 * (1 - a) * (1 - a));
  return 1 - c2 * Math.pow(1 - u, 3);
}
const NOCALL_HANDOFF: Record<4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37, number> = { 4: 0.85, 5: 2.85, 6: 0.5, 7: 1.3, 8: 2.0, 9: 2.3, 10: 1.1, 11: 1.6, 12: 2.1, 13: 0.98, 14: 0.98, 15: 1.8, 16: LAND16.handoff, 17: LAND16.handoff, 18: TAIL18.handoff, 19: TAIL18.handoff, 20: TAIL18.handoff, 21: TAIL18.handoff, 22: TAIL18.handoff, 23: TAIL18.handoff, 24: TAIL24.cut, 25: TAIL24.overlap, 26: TAIL24.overlap, 27: TAIL27.cut, 28: TAIL27.cut + TAIL27.hold, 29: TAIL27.cut + TAIL27.hold, 30: TAIL30.handoff, 31: TAIL31.handoff, 32: TAIL32.handoff, 33: TAIL33.handoff, 34: TAIL34.handoff, 35: TAIL34.handoff, 36: TAIL34.handoff, 37: TAIL34.handoff };
/** 8·9: 두 판이 카드 자리로 가는 시각(두 판 시작부터 초, 둘째 판은 FLY_GAP8 늦게) */
const FLY8 = { 8: [0.6, 1.85], 9: [1.0, 2.15], 12: [0.7, 2.0] } as const;
const FLY_GAP8 = 0.12;
/** 9: 카메라가 다가가는 시각과 거리(와이드 자리에서 트로피까지 거리의 PUSH_K만큼, 시선은 두 판 가운데로).
 *  두 판 가운데 쪽으로 다가가면 세로 화면에서 카메라가 트로피를 뚫고 지나갔다(12-02 A9-m 14.2–14.6초) */
const PUSH = [0.1, 2.1] as const;
const PUSH_K = 0.35;
/** 8·9: 날아온 판의 끝 밝기(DOM 카드 그레이드와 맞춤) */
const FLY8_LIT = 0.7;
/** 13: 와이드 정지 뒤 두 판이 0.6초에 날아와 앉는다(둘째 판 FLY_GAP13 늦게). 무대는 그동안 밝게 두고, 이음에서 걷는다(CSS) */
const FLY13 = [0.3, 0.9] as const;
/** 15: 운영 입장 넘어가기(createStage launch 1.35초, 막 0.9초 뒤 0.55초)를 92편 끝에. 시작은 13의 비행과 같은 때(정지 시간 같음) */
const LAUNCH15 = { at: 0.3, len: 1.35, darkAt: 0.9, darkLen: 0.55, k: 0.6 } as const;
function launch15Pose(kit: OpeningKit, c: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
  const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
  const u = clamp01((c - LAUNCH15.at) / LAUNCH15.len);
  const k = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  return { pos: w.pos.clone().lerp(w.look, LAUNCH15.k * k), look: w.look, fov: w.fov };
}
/** 16·17: 진행 p(0~1)에서의 카메라. 끝은 꿀붕이 머리 정면 살짝 아래(머리 전체가 화면 안: 데스크톱 거리 3.9, 모바일 4.3) */
function land16Pose(kit: OpeningKit, p: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } {
  const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
  const yaw = Math.atan2(w.pos.x, w.pos.z) + LAND16.arc;
  const d = kit.portrait ? 4.3 : 3.9;
  const head = new THREE.Vector3(0, LAND16.headY, 0);
  const end = new THREE.Vector3(Math.sin(yaw) * d, LAND16.headY - 0.35, Math.cos(yaw) * d);
  // 2차 베지어: 가운데 제어점을 들어 올려 호로(위로 크레인 + 옆으로 돌아 들어감)
  const mid = w.pos.clone().lerp(end, 0.5);
  mid.y += LAND16.lift;
  const q = 1 - p;
  const pos = w.pos.clone().multiplyScalar(q * q).addScaledVector(mid, 2 * q * p).addScaledVector(end, p * p);
  // 시선은 조금 앞서 머리로(틸트 업)
  const lk = Math.min(1, p * 1.15);
  const look = w.look.clone().lerp(head, lk * lk * (3 - 2 * lk));
  const focus = pos.distanceTo(head);
  return { pos, look, fov: w.fov, focus, aperture: lerp(0, 0.0012, sm(0.35, 1, p)) };
}
/** 30: u(0~1)만큼 위로 올라간 카메라. 출발은 land16Pose(p) */
function up30Pose(kit: OpeningKit, p: number, u: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number } {
  const a = land16Pose(kit, p);
  const end = land16Pose(kit, 1);
  const k = u * u * (3 - 2 * u);
  const endPos = end.pos.clone();
  endPos.y += TAIL30.lift;
  const endLook = end.look.clone();
  endLook.y += TAIL30.look;
  const pos = a.pos.clone().lerp(endPos, k);
  const look = a.look.clone().lerp(endLook, k);
  return { pos, look, fov: a.fov, focus: pos.distanceTo(look), aperture: lerp(a.aperture, 0, k) };
}
const u30: { kit: OpeningKit | null; p: number; u: number; path: FnPath | null } = { kit: null, p: 0, u: 0, path: null };
function up30Path(kit: OpeningKit, p: number, u: number): FnPath {
  u30.p = p;
  u30.u = u;
  if (u30.kit === kit && u30.path) return u30.path;
  u30.kit = kit;
  u30.path = new FnPath(() => up30Pose(u30.kit!, u30.p, u30.u));
  return u30.path;
}
const quintic = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);
function land16Progress(call: MatchCall, c: number): number {
  const long = call >= 17;
  const s0 = long ? LAND16.start17 : LAND16.start;
  const e = call >= 18 ? TAIL18.end : LAND16.end;
  const u = clamp01((c - s0) / (e - s0));
  return quintic(long ? Math.pow(u, 1.4) : u);
}
const l16: { kit: OpeningKit | null; p: number; path: FnPath | null } = { kit: null, p: 0, path: null };
function land16Path(kit: OpeningKit, p: number): FnPath {
  l16.p = p;
  if (l16.kit === kit && l16.path) return l16.path;
  l16.kit = kit;
  l16.path = new FnPath(() => land16Pose(l16.kit!, l16.p));
  return l16.path;
}
const l15: { kit: OpeningKit | null; c: number; path: FnPath | null } = { kit: null, c: 0, path: null };
function launch15Path(kit: OpeningKit, c: number): FnPath {
  l15.c = c;
  if (l15.kit === kit && l15.path) return l15.path;
  l15.kit = kit;
  l15.path = new FnPath(() => {
    const p = launch15Pose(l15.kit!, l15.c);
    return { pos: p.pos, look: p.look, fov: p.fov, focus: p.pos.distanceTo(p.look), aperture: 0 };
  });
  return l15.path;
}
const FLY_GAP13 = 0.08;
/** 11·12: 카메라 접근(두 판 시작 PUSH11_LEAD초 전부터 이음까지, 트로피 쪽으로 거리의 PUSH11_K) */
const PUSH11_LEAD = 2.0;
const PUSH11_K = 0.065;
/** 11·12: 객석 남김 밝기, 구역 시차(가장자리 → 가운데), 구역마다 꺼지는 시간 */
const HOUSE11 = 0.08;
const ZONE_GAP = 0.25;
const ZONE_LEN = 0.8;
/** 12: 객석 소등을 늦추는 시간(판 비행 0.85초 시작과 겹치게) */
const LATE12 = 0.5;
/** 시안 단계: '' 오프닝 앞부분, 'moment' 시안마다 대결 직전 순간, 'call1'·'call2' A의 첫째·둘째 호명(스폿 켜짐), 'match' 대결 */
export type ProtoPhase = '' | 'moment' | 'call1' | 'call2' | 'title' | 'match';
/** A 호명 시각(두 판 시작부터 초): 스폿 켜짐·꺼짐 */
const CALL1 = [0.5, 0.9, 1.6, 1.85] as const;
const CALL2 = [1.85, 2.25, 3.0, 3.3] as const;
/** A 암전(두 판 시작부터 초). 이음(약 3.55)에 맞춰 끝나 완전 검정이 한두 프레임만 */
const A_DARK = [3.05, 3.5] as const;

export type O5AppOpening = Opening & {
  mountAt: number;
  restAt: number;
  times: O5AppTimes;
  veil(t: number): number;
  proto: MatchProto | null;
  phase(t: number): ProtoPhase;
  prepare(kit: OpeningKit): Promise<void>;
};

export function makeO5App(proto: MatchProto | null = null, call: MatchCall = 0): O5AppOpening {
  const T = O5_APP_TIMES;
  const { cardsAt: CARDS_AT } = T;
  const HANDOFF = proto === 'A' && call >= 4 ? CARDS_AT + NOCALL_HANDOFF[call as 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35] : T.handoffAt;
  // 시안 단계(html[data-opening-phase], DOM 자막·배경용). C는 자막이 먼저 내려가고 이음 0.95초 전부터 무대를 덮는다
  const MOMENT0 = CARDS_AT + (proto === 'C' ? 0.6 : 0.5);
  const MATCH0 = HANDOFF - (proto === 'C' ? 0.95 : 0.3);
  return {
    proto,
    phase: (t) => {
      if (!proto || t < MOMENT0) return '';
      if (t >= MATCH0) return 'match';
      const c = t - CARDS_AT;
      if (proto === 'A' && call === 31 && c >= TAIL31.title[0] && c < TAIL31.title[1]) return 'title';
      if (proto === 'A' && c >= CALL1[0] + 0.1 && c < CALL1[2]) return 'call1';
      if (proto === 'A' && c >= CALL2[0] + 0.1 && c < CALL2[2]) return 'call2';
      return 'moment';
    },
    id: 'O5-app',
    times: T,
    veil,
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + PICK_AFTER,
    restAt: T.restAt + (HANDOFF - T.handoffAt),
    holdAt: CARDS_AT - 0.1,
    // 대결 화면 마운트와 첫 그리기(래스터·GPU 파이프라인 멈춤 약 0.45초)는 A4 뒤 검정(0.45초) 안에서.
    // 숨은 대결 화면은 투명도 0.002로 그려 두어 이음 순간에 처음 그리며 멈추지 않게 한다(awards.module.css)
    mountAt: A4_BLACK + 0.02,
    // 입장(막 뒤)·A4·잠김·꿀붕이·와이드 떠오름·92편·이음 직전·이음
    warmTimes: [0.2, A4_AT + 1.0, A4_AT + 3.9, KKUL_AT + 1.5, WIDE_AT + 0.6, WIDE_AT + 2.6, CARDS_AT + 0.4, CARDS_AT + 1.2, HANDOFF - 0.5, HANDOFF, HANDOFF + 1.0],
    // 92편 물결이 끝나는 때(세로가 늦다, 약 T2b 8.6) ~ 두 판이 떠나기 전
    allPostersWindow: [WOFF + 8.6, CARDS_AT],
    placement: () => ({}),
    prepare: (kit) => O5.prepare(kit),
    setup: (kit) => O5.setup(kit),
    idle(kit) {
      O5.idle(kit);
      hideWide(kit);
    },
    choreograph(t, kit, run) {
      lastRun = run;
      const fp = kit.posters;
      if (fp) {
        fp.shape.fill(1);
        fp.crop.fill(1);
      }
      kit.backdrop.seam = 0;
      const polish = proto === 'A' && call >= 36;
      if (t < A4_AT) {
        // 검은 막 뒤: 입장 무대 그대로
        O5.idle(kit);
        hideWide(kit);
        return;
      }
      if (t < KKUL_AT) {
        // A4(막이 걷히며 떠오른다). 회전이 끝나기 전(A4 시계 3.7)부터 잠겨 4.4에 검정
        const a = t - A4_AT;
        moveClip('T2b', Math.min(a, A4_DARK), kit, run);
        // 36: 빛 경계가 문구 가운데를 지나는 동안(A4 시계 2.6–3.4) 띠 왼쪽이 하얗게 탔다(화면 1% 포화) → 스치는 빛을 그때만 낮춘다
        if (polish) kit.burst.intensity *= lerp(1, A4_RAKE_LOW, sm(1.9, 2.7, a));
        const zoom = proto === 'A' && call === 14;
        // 20·21도 A4 끝은 18과 같다: 띠는 고르게 빛을 받아 반짝임 하나만 남길 수 없었다(0.15 = 흐린 띠가 멈춘 화면, 0.05 = 0.1초 만에 꺼짐).
        // 검정(대결 화면 마운트 멈춤)은 남기고, 꿀붕이가 검정에서가 아니라 반짝임에서 켜진다
        darken(kit, 1 - sm(zoom ? A4_DARK - ZOOM_FADE : A4_FADE0, A4_DARK, a));
        if (zoom) zoomOut(kit, a, A4_DARK);
        return;
      }
      if (t < WIDE_AT + (proto === 'A' && call >= 21 ? CUT21 : 0)) {
        const zoom = proto === 'A' && call === 14;
        const drift = proto === 'A' && call >= 17;
        const mode = proto === 'A' && call >= 21 ? 'cut' : proto === 'A' && call === 20 ? 'glint' : 'fade';
        kkulShot(kit, t - KKUL_AT, zoom || drift ? ZOOM_FADE : FADE_OUT, mode);
        // 36: 꿀붕이 뒤 호박빛 하늘이 바닥 끝과 가로 선으로 맞닿았다 → 바닥 끝 가까이를 바닥 먼 곳 색으로 잇는다
        if (polish) {
          kit.backdrop.seam = 1;
          kit.backdrop.seamY = SEAM_Y;
        }
        if (zoom) zoomOut(kit, t - KKUL_AT, SHOT_LEN);
        // 17: 정지 컷이던 꿀붕이에 느린 다가감(장면 내내 등속, 거리의 9%)
        if (drift) kit.camera.path = zoomed(kit.camera.path as CamSampler, 0.09 * clamp01((t - KKUL_AT) / SHOT_LEN));
        return;
      }
      const m = t - WOFF;
      moveClip('T2b', Math.min(m, T2B_LEN), kit, run);
      // 이음과 대결 배경(카메라는 와이드 고정, 판만 움직인다)
      const f = kit.posters;
      if (proto === 'A' && (call === 11 || call === 12) && t >= CARDS_AT - PUSH11_LEAD) {
        const u = clamp01((t - (CARDS_AT - PUSH11_LEAD)) / (HANDOFF - (CARDS_AT - PUSH11_LEAD)));
        kit.camera.path = pushPath(kit, u * u * u * (u * (u * 6 - 15) + 10), 'near');
      }
      if (proto === 'A' && call >= 16) {
        const c = t - CARDS_AT;
        if (c >= (call >= 17 ? LAND16.start17 : LAND16.start)) kit.camera.path = land16Path(kit, land16Progress(call, c));
      }
      if (!f || t < CARDS_AT) return;
      if (proto) {
        protoMotion(proto, call, t - CARDS_AT, t - HANDOFF, kit, run);
        return;
      }
      // 배경 가라앉히기: 두 판이 다가오는 동안 92편·무대 조명을 낮춘다
      const dim = sm(CARDS_AT + ARC0 + ARC_GAP_X + ARC_LEN, HANDOFF + 0.3, t);
      const g = kit.ctx.gains;
      g.lights *= lerp(1, BG_LIGHTS, dim);
      g.halo *= lerp(1, BG_LIGHTS, dim);
      kit.stairEdge *= lerp(1, BG_LIGHTS, dim);
      const wallLit = lerp(1, BG_LIT, dim);
      for (let i = 0; i < f.count; i++) f.lit[i] *= wallLit;
      f.uniforms.sat.value = lerp(f.uniforms.sat.value, BG_SAT, dim);
      const pair = run.pair;
      const cards = run.cards;
      if (!pair || !cards) return;
      const wall = audRotated(kit);
      const cam = wideCamera(kit.portrait, kit.ctx.camera.aspect).pos;
      const boxes = run.boxes;
      // 화면 좌표 계산용 와이드 카메라(고정)
      const pc = projCam(kit);
      const tx = new THREE.Vector3(0, 4.5, 0).project(pc).x;
      // 판이 트로피를 사이에 두고 반대쪽 카드로 가면(화면에서 트로피를 가로지르면) 화면 윗단으로 넘긴다
      const crosses = pair.map((pi, j) => (wall[pi].p.clone().project(pc).x - tx) * (cards[j].p.clone().project(pc).x - tx) < 0);
      const gap = crosses[0] && crosses[1] ? ARC_GAP_X : ARC_GAP;
      pair.forEach((pi, j) => {
        const from = wall[pi];
        const to = cards[j];
        const slot = f.slots[pi];
        const back = t - HANDOFF;
        if (back >= RETURN0) {
          // DOM 카드가 다 덮은 뒤: 객석 자리로 돌아가 작게 → 제 크기로, 배경 밝기로
          const r = sm(RETURN0, RETURN0 + RETURN_LEN, back);
          slot.p.copy(from.p);
          slot.q.copy(from.q);
          slot.s = from.s * r;
          f.lit[pi] = BG_LIT * r;
          f.flat[pi] = 0;
          f.pop[pi] = 0;
          return;
        }
        // 불려 나옴: 고르게 밝아지며(flat·pop) 카메라 쪽으로 0.6m
        const c = sm(CARDS_AT, CARDS_AT + CALL, t);
        f.flat[pi] = c;
        f.pop[pi] = c;
        f.lit[pi] = lerp(f.lit[pi] / Math.max(wallLit, 1e-3), FLY_LIT, c);
        const toCam = cam.clone().sub(from.p).normalize();
        const s1 = from.p.clone().addScaledVector(toCam, 0.6 * c);
        // 카드 화면 자리의 먼 점(시선 방향, 카메라에서 FAR)
        const ray = to.p.clone().sub(cam);
        const a0 = CARDS_AT + ARC0 + j * gap;
        const a = sm(a0, a0 + ARC_LEN, t);
        if (t < CARDS_AT + ARC0 + ARC_GAP_X + ARC_LEN) {
          // 화면 좌표 3차 곡선(제자리 위로 → 윗단 → 카드 위에서 내려옴). 거리는 같은 진행으로 객석 → 먼 점
          const s0 = s1.clone().project(pc);
          const sc = to.p.clone().project(pc);
          const top = crosses[j] ? LANE_Y : Math.max(s0.y, sc.y) + 0.15;
          const u = 1 - a;
          const x = u * u * u * s0.x + 3 * u * u * a * s0.x + 3 * u * a * a * sc.x + a * a * a * sc.x;
          const y = u * u * u * s0.y + 3 * u * u * a * top + 3 * u * a * a * top + a * a * a * sc.y;
          const dist = lerp(s1.distanceTo(cam), ray.length() * (FAR / 3), a);
          const dir = new THREE.Vector3(x, y, 0.5).unproject(pc).sub(cam).normalize();
          slot.p.copy(cam).addScaledVector(dir, dist);
          slot.q.slerpQuaternions(from.q, to.q, a);
          slot.s = lerp(from.s, to.s, a);
          return;
        }
        // 다가옴: 시선 방향 그대로 FAR → OVER(조금 넘음) → 3m(카드 자리)
        const ap0 = CARDS_AT + ARC0 + ARC_GAP_X + ARC_LEN;
        const ua = clamp01((t - ap0) / APPROACH);
        const eo = 1 - Math.pow(1 - ua, 3);
        const settle = sm(ap0 + APPROACH, ap0 + APPROACH + SETTLE, t);
        const d = lerp(lerp(FAR, OVER, eo), 3, settle);
        slot.p.copy(cam).addScaledVector(ray, d / 3);
        slot.q.copy(to.q);
        slot.s = to.s;
        if (boxes) coverTo(f, pi, boxes[j], eo);
      });
    },
    handoffCamera(kit) {
      if (proto === 'A' && call === 9) return pushPose(kit, lastRun, 1);
      if (proto === 'A' && (call === 11 || call === 12)) return pushPose(kit, lastRun, 1, 'near');
      if (proto === 'A' && call === 15) return launch15Pose(kit, 99);
      if (proto === 'A' && (call >= 30 && call <= 37)) return up30Pose(kit, 1, 1);
      if (proto === 'A' && (call === 28 || call === 29)) return wideCamera(kit.portrait, kit.ctx.camera.aspect);
      if (proto === 'A' && call >= 16) return land16Pose(kit, 1);
      return wideCamera(kit.portrait, kit.ctx.camera.aspect);
    },
  };
}

let lastRun: OpeningRun = NO_RUN;

/** 9: 와이드에서 k(0~1)만큼 다가간 카메라. 끝(k=1)은 트로피 쪽으로 거리의 PUSH_K만큼 다가가 두 판 가운데를 본다 */
function pushPose(kit: OpeningKit, run: OpeningRun, k: number, kind: 'pair' | 'near' = 'pair'): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
  const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
  // 11·12: 시선은 그대로, 트로피 쪽으로 PUSH11_K만 다가간다
  if (kind === 'near') return { pos: w.pos.clone().lerp(w.look, PUSH11_K * k), look: w.look, fov: w.fov };
  if (!run.pair) return w;
  const wall = audRotated(kit);
  const mid = wall[run.pair[0]].p.clone().add(wall[run.pair[1]].p).multiplyScalar(0.5);
  const endPos = w.pos.clone().lerp(w.look, PUSH_K);
  return { pos: w.pos.clone().lerp(endPos, k), look: w.look.clone().lerp(mid, k), fov: w.fov };
}

const pushK: { k: number; kind: 'pair' | 'near' } = { k: 0, kind: 'pair' };
let pushRec: { kit: OpeningKit; path: FnPath } | null = null;
function pushPath(kit: OpeningKit, k: number, kind: 'pair' | 'near' = 'pair'): FnPath {
  pushK.k = k;
  pushK.kind = kind;
  if (pushRec?.kit === kit) return pushRec.path;
  const path = new FnPath(() => {
    const p = pushPose(kit, lastRun, pushK.k, pushK.kind);
    return { pos: p.pos, look: p.look, fov: p.fov, focus: p.pos.distanceTo(p.look), aperture: 0 };
  });
  pushRec = { kit, path };
  return path;
}

/** 28·29: 와이드 고정 카메라 */
let wideRec: { kit: OpeningKit; path: FnPath } | null = null;
function widePath(kit: OpeningKit): FnPath {
  if (wideRec?.kit === kit) return wideRec.path;
  const path = new FnPath(() => {
    const w = wideCamera(kit.portrait, kit.ctx.camera.aspect);
    return { pos: w.pos, look: w.look, fov: w.fov, focus: w.pos.distanceTo(w.look), aperture: 0 };
  });
  wideRec = { kit, path };
  return path;
}

/** 주어진 자세의 투영 카메라(화면 좌표 길 계산용) */
function camOf(pose: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }, aspect: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(pose.fov, aspect, 0.1, 200);
  cam.position.copy(pose.pos);
  cam.lookAt(pose.look);
  cam.updateMatrixWorld();
  return cam;
}

/** 시안 움직임(거친 1차, 12-01 "영상으로 보여 주자"). c = 두 판 시작(CARDS_AT)부터, b = 이음(HANDOFF)부터 초. 이음까지 약 3.55초.
 *  A: 하우스 다운 → 객석 첫 후보 스폿(0.5–1.85) → 둘째 후보 스폿(1.85–3.2) → 암전(2.9–3.4) → 이음에서 대결(거의 검정)이 떠오름(0.8초)
 *  B: 하우스 다운 → 카드 자리에서 두 판이 차례로 빛을 받음(0.9–1.7, 1.4–2.2) → 이음에서 DOM 카드가 그 자리를 덮음, 무대는 살아 있음
 *  C: 하우스 다운 → 부문 자막(DOM, 0.6–2.6) → 무대가 어둠에 덮임(DOM, 2.6–3.3) → 이음에서 방송 그래픽 한 판 */
function protoMotion(proto: MatchProto, call: MatchCall, c: number, b: number, kit: OpeningKit, run: OpeningRun) {
  const f = kit.posters!;
  const g = kit.ctx.gains;
  const pair = run.pair;
  const cards = run.cards;
  const wall = audRotated(kit);
  const k = sm(0, proto === 'B' ? 0.7 : 0.6, c);
  // 공통: 2D처럼 읽히는 선(트로피 뒤 원호 링·계단 금선)은 끈다
  g.halo *= 1 - k;
  kit.stairEdge *= 1 - k;
  const house = (lit: number, sat: number, kk = k) => {
    for (let i = 0; i < f.count; i++) f.lit[i] *= lerp(1, lit, kk);
    f.uniforms.sat.value = lerp(f.uniforms.sat.value, sat, kk);
  };
  const rk = kit.burst;
  rk.color.set(0xffd2a0);
  rk.penumbra = 0.5;
  rk.distance = 0;
  rk.decay = 2;
  rk.intensity = 0;
  const spotOn = (target: THREE.Vector3, fromUp: number, angle: number, intensity: number) => {
    rk.position.set(target.x * 0.85, target.y + fromUp, target.z + 1.2);
    rk.target.position.copy(target);
    rk.target.updateMatrixWorld();
    rk.angle = angle;
    rk.intensity = intensity;
  };
  const hidePair = () => {
    if (!pair) return;
    for (const pi of pair) f.slots[pi].s = 0;
  };
  const atCard = (j: number, lit: number) => {
    if (!pair || !cards) return;
    const pi = pair[j];
    const sl = f.slots[pi];
    sl.p.copy(cards[j].p);
    sl.q.copy(cards[j].q);
    // 빛을 받기 전에는 판을 두지 않는다(검은 판이 밝은 객석 위에 툭 생겼다)
    sl.s = lit > 0 ? cards[j].s : 0;
    f.flat[pi] = 1;
    f.pop[pi] = 1;
    f.lit[pi] = lit;
    if (run.boxes) coverTo(f, pi, run.boxes[j], 1);
  };
  if (proto === 'A' && (call >= 30 && call <= 37)) {
    const drop0 =
      call === 31 ? TAIL31.drop
      : call === 32 ? (kit.portrait ? TAIL32.drop : TAIL32.dropWide)
      : call === 33 ? (kit.portrait ? TAIL33.drop : TAIL33.dropWide)
      : call >= 34 ? TAIL34.drop
      : TAIL30.drop;
    const dropGap = call >= 32 ? 0 : TAIL30.dropGap;
    const dropLen = call === 33 ? TAIL33.end - drop0 : call >= 34 ? TAIL34.dropLen : TAIL30.dropLen;
    if (call >= 33) f.grade.fill(0);
    // 21과 같은 다가감·객석 소등(트로피는 끝까지 밝다) → 카메라가 위로 올라가며 앵글이 들리고, 위에서 포스터 두 장이 내려온다
    const p = land16Progress(call, c);
    const rise = call >= 35 ? TAIL35 : call === 34 ? TAIL34 : TAIL30;
    kit.camera.path = up30Path(kit, p, clamp01((c - rise.rise) / rise.riseLen));
    const houseOff = sm(TAIL18.houseOff, TAIL18.houseOff + TAIL18.houseLen, c);
    const dim = lerp(1, 0.3, sm(0.25, 1, p)) * (1 - houseOff);
    for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
    kit.backdrop.level *= 1 - houseOff;
    // 12-13 사용자 정정: 트로피가 먼저 암전되고, 그 어둠 속으로 포스터가 내려온다.
    // darken()은 노출까지 0으로 내려 포스터도 안 보이므로, 트로피를 비추는 빛만 끈다(노출은 그대로)
    const lightK = 1 - sm(TAIL18.dark, TAIL18.dark + TAIL18.darkLen, c);
    kit.burst.intensity *= lightK;
    kit.macroKeyLevel *= lightK;
    kit.macroEnvLevel *= lightK;
    kit.backdrop.level *= lightK;
    g.lights *= lightK;
    kit.envLevel *= Math.max(lightK, 0.02);
    kit.floorReflect *= lightK;
    if (call === 31) {
      // 빛 원뿔은 판이 자리를 잡으면 낮아져 대결 화면 뒤 은은한 빛으로 남고, 반짝이는 이음 뒤 그친다
      const cone = sm(TAIL31.cone, TAIL31.cone + TAIL31.coneLen, c) * lerp(1, 0.45, sm(0, 0.8, b));
      const rain = sm(TAIL31.rain, TAIL31.rain + 0.3, c) * (1 - sm(0.2, 1.0, b));
      fx31(kit, cards, cone, rain, c - TAIL31.rain, TAIL31.top);
    }
    if (!pair || !cards) return;
    pair.forEach((pi, j) => {
      if (b >= 0.35) {
        f.slots[pi].s = 0;
        return;
      }
      const u = clamp01((c - drop0 - j * dropGap) / dropLen);
      if (u <= 0) {
        f.slots[pi].s = 0;
        return;
      }
      // 31: 어둑하게 내려오다 빛 원뿔 안으로 들어서며 밝아진다
      atCard(j, call === 31 ? lerp(0.4, 0.92, sm(0.2, 0.85, u)) : call >= 33 ? TAIL33.lit : 0.9);
      if (f.aspects[pi] > 1.2) {
        f.crop[pi * 2] *= 0.75;
        f.crop[pi * 2 + 1] *= 0.75;
      }
      if (call >= 33) f.grade[pi] = 1;
      // 30–32: 끝에서 살짝 넘었다 서는 내려옴(easeOutBack 약하게). 33: 반동 없이 앵글 들림과 함께 한 번에 섬(easeOutCubic)
      const s1 = 1.2;
      const e = call === 33 ? 1 - Math.pow(1 - u, 3) : 1 + (s1 + 1) * Math.pow(u - 1, 3) + s1 * Math.pow(u - 1, 2);
      if (call >= 34) {
        // 34: 판 높이(s × 세로 배율 × 4/3)의 clear배 위, 화면 위 가장자리 바로 바깥에서 정지 출발 → 빨라지며 들어와 세게 감속
        const h = f.slots[pi].s * f.shape[pi * 2 + 1] * (4 / 3);
        f.slots[pi].p.y += (kit.portrait ? TAIL34.clearTall : TAIL34.clearWide) * h * (1 - dropEase(u, TAIL34.peak));
        return;
      }
      f.slots[pi].p.y += TAIL30.dropH * (1 - e);
    });
    return;
  }
  if (proto === 'A' && call >= 27) {
    const wide = call >= 28 && c >= TAIL27.cut;
    if (!wide) {
      // 21과 같은 다가감·객석 소등, 트로피는 끝까지 밝다
      const p = land16Progress(call, c);
      kit.camera.path = land16Path(kit, p);
      const houseOff = sm(TAIL18.houseOff, TAIL18.houseOff + TAIL18.houseLen, c);
      const dim = lerp(1, 0.3, sm(0.25, 1, p)) * (1 - houseOff);
      for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
      kit.backdrop.level *= 1 - houseOff;
      if (call !== 28) {
        // 섬광: 노출이 가속하며 차오르고 bloom 문턱이 내려가 트로피 빛이 화면을 덮는다
        const fl = sm(TAIL27.flare, TAIL27.cut, c);
        kit.exposure *= lerp(1, TAIL27.peak, fl * fl);
        kit.bloomThreshold = lerp(1.05, 0.35, fl);
      }
      // 27: 섬광이 DOM으로 넘어간 뒤 무대는 검정(대결 화면 바탕)
      if (call === 27 && b >= 0) darken(kit, 0);
      return;
    }
    // 28·29 와이드: 어둑한 무대, 카드 자리에 두 판이 환하게 켜졌다가 카드 밝기로 가라앉는다
    const w = c - TAIL27.cut;
    kit.camera.path = widePath(kit);
    house(0.12, 0.3, 1);
    g.lights *= 0.35;
    kit.envLevel *= 0.35;
    kit.backdrop.level *= 0.3;
    kit.floorReflect *= 0.4;
    if (call === 29) {
      // 섬광이 와이드에서 걷힌다
      const fl = 1 - sm(0, 0.6, w);
      kit.exposure *= lerp(1, TAIL27.widePeak, fl * fl);
      kit.bloomThreshold = lerp(1.05, 0.35, fl);
    } else kit.bloomThreshold = lerp(0.6, 1.05, sm(0, 0.6, w));
    if (!pair || !cards) return;
    pair.forEach((pi, j) => {
      if (b >= 0.35) {
        f.slots[pi].s = 0;
        return;
      }
      atCard(j, lerp(1.45, 0.85, sm(0, 0.7, w)));
      if (f.aspects[pi] > 1.2) {
        f.crop[pi * 2] *= 0.75;
        f.crop[pi * 2 + 1] *= 0.75;
      }
    });
    return;
  }
  if (proto === 'A' && call >= 18) {
    // 정지 없이 감속하는 동안: 객석이 먼저 꺼지고(가장자리도 함께) 트로피는 마지막에
    const p = land16Progress(call, c);
    kit.camera.path = land16Path(kit, p);
    const houseOff = sm(TAIL18.houseOff, TAIL18.houseOff + TAIL18.houseLen, c) * (call === 26 ? 1 - TAIL24.house26 : 1);
    const dim = lerp(1, 0.3, sm(0.25, 1, p)) * (1 - houseOff);
    for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
    kit.backdrop.level *= 1 - houseOff;
    if (call === 19) {
      // 머리를 훑는 빛: 카메라 쪽 반구에서 왼쪽 → 오른쪽, 세기는 가운데에서 가장 크다
      const w = (c - TAIL18.sweep) / TAIL18.sweepLen;
      if (w > 0 && w < 1) {
        const cam = wideCamera(kit.portrait, kit.ctx.camera.aspect);
        const yaw = Math.atan2(cam.pos.x, cam.pos.z) + lerp(deg(-70), deg(70), w);
        rk.position.set(Math.sin(yaw) * 5, LAND16.headY + 2.2, Math.cos(yaw) * 5);
        rk.target.position.set(0, LAND16.headY, 0);
        rk.target.updateMatrixWorld();
        rk.angle = 0.28;
        rk.penumbra = 0.7;
        // 첫 녹화(70)는 화면에서 거의 안 보였다(p99 차이 약 13) → 4배
        rk.intensity = 280 * Math.sin(Math.PI * w);
      }
    }
    const fade = sm(TAIL18.dark, TAIL18.dark + TAIL18.darkLen, c);
    // 24: 이음까지 밝게, 이음 순간 검정(대결 화면이 한 프레임에 덮는다)
    if (call === 24) darken(kit, b >= 0 ? 0 : 1);
    else if (call === 25) darken(kit, lerp(1, TAIL24.glow25, fade));
    else if (call === 26) darken(kit, lerp(1, TAIL24.stage26, fade));
    else darken(kit, 1 - fade);
    if (call === 25 || call === 26) {
      // 첫 녹화: 두 판 사이 틈·아래로 트로피 기둥이 금빛 띠처럼 비쳤다 → 판이 뜬 뒤 트로피 빛만 더 낮춘다(객석은 그대로)
      const recede = lerp(1, TAIL24.recede, sm(0, 0.8, b));
      kit.macroKeyLevel *= recede;
      kit.macroEnvLevel *= recede;
      kit.burst.intensity *= recede;
    }
    return;
  }
  if (proto === 'A' && (call === 16 || call === 17)) {
    // 두 판은 날지 않는다. 다가가는 동안 객석을 낮춰(화면이 밝아지지 않게) 트로피만 남기고, 착지 뒤 hold초 머문 다음 어두워진다
    const p = land16Progress(call, c);
    kit.camera.path = land16Path(kit, p);
    const dim = lerp(1, 0.3, sm(0.25, 1, p));
    for (let i = 0; i < f.count; i++) f.lit[i] *= dim;
    darken(kit, 1 - sm(LAND16.dark, LAND16.dark + LAND16.darkLen, c));
    return;
  }
  if (proto === 'A' && call === 15) {
    // 두 판은 날지 않는다. 와이드 그대로 트로피로 다가가며 어두워지고, 검정에서 대결 화면이 뜬다
    kit.camera.path = launch15Path(kit, c);
    darken(kit, 1 - sm(LAUNCH15.at + LAUNCH15.darkAt, LAUNCH15.at + LAUNCH15.darkAt + LAUNCH15.darkLen, c));
    return;
  }
  if (proto === 'A' && (call === 13 || call === 14)) {
    // 컷3 이음: 무대는 밝은 채, 두 판만 객석에서 카드 자리로 날아온다(카메라 와이드 고정). 판 밝기 1.12, bloom은 비행 동안 걷는다
    if (!pair || !cards) return;
    const endCam = camOf(wideCamera(kit.portrait, kit.ctx.camera.aspect), kit.ctx.camera.aspect);
    const keep = pair.map((pi) => f.lit[pi]);
    const e0 = sm(FLY13[0], FLY13[1], c);
    kit.bloomThreshold = lerp(1.05, 3, e0);
    pair.forEach((pi, j) => {
      const sl = f.slots[pi];
      if (b >= 0.35) {
        sl.s = 0;
        return;
      }
      const from = wall[pi];
      const to = cards[j];
      const e = sm(FLY13[0] + j * FLY_GAP13, FLY13[1] + j * FLY_GAP13, c);
      // 화면에서는 곧게, 거리는 선형(카메라에 가까워질수록 빨리 커져 마지막에 크게 다가온다, 컷3과 같은 느낌)
      const s0 = from.p.clone().project(endCam);
      const s1 = to.p.clone().project(endCam);
      const d = lerp(from.p.distanceTo(endCam.position), to.p.distanceTo(endCam.position), e);
      const dir = new THREE.Vector3(lerp(s0.x, s1.x, e), lerp(s0.y, s1.y, e), 0.5).unproject(endCam).sub(endCam.position).normalize();
      sl.p.copy(endCam.position).addScaledVector(dir, d);
      sl.q.slerpQuaternions(from.q, to.q, e);
      sl.s = lerp(from.s, to.s, e);
      const kj = sm(0, FLY13[0] + 0.2, c);
      f.flat[pi] = kj;
      f.pop[pi] = kj;
      f.lit[pi] = lerp(keep[j], 1.12, kj);
      if (run.boxes) coverTo(f, pi, run.boxes[j], e);
      if (f.aspects[pi] > 1.2) {
        f.crop[pi * 2] *= lerp(1, 0.75, e);
        f.crop[pi * 2 + 1] *= lerp(1, 0.75, e);
      }
    });
    return;
  }
  if (proto === 'A' && call >= 11) {
    // 무대 조명·반사는 1.3초에 대결 상태로. 객석은 구역 시차로(화면 가장자리 → 가운데, 두 판은 끄지 않음)
    // 12: 객석이 다 꺼진 뒤에야 판이 커지면 화면의 가장 밝은 곳(p99)이 207 → 117로 꺼졌다(12-02 A12 13.6초, 밝기 톱니).
    //     소등을 LATE12만큼 늦춰 판이 날기 시작한 뒤에 꺼지게 겹친다
    const late = call === 12 ? LATE12 : 0;
    const m = sm(late, 1.3 + late, c);
    // 날아오는 판의 흰 글자가 bloom으로 번졌다가 DOM 카드로 바뀌며 갑자기 또렷해졌다(12-02 A12 14.5초). 무대가 가라앉는 동안 bloom을 걷는다
    kit.bloomThreshold = lerp(1.05, 3, m);
    g.lights *= lerp(1, 0.1, m);
    kit.envLevel *= lerp(1, 0.12, m);
    kit.backdrop.level *= lerp(1, 0.2, m);
    kit.floorReflect *= lerp(1, 0.3, m);
    f.uniforms.sat.value = lerp(f.uniforms.sat.value, 0.3, m);
    const pc = projCam(kit);
    const keep = pair ? pair.map((pi) => f.lit[pi]) : null;
    for (let i = 0; i < f.count; i++) {
      if (pair && (i === pair[0] || i === pair[1])) continue;
      const ax = Math.abs(wall[i].p.clone().project(pc).x);
      const d = late + (ax > 0.55 ? 0 : ax > 0.25 ? 1 : 2) * ZONE_GAP;
      f.lit[i] *= lerp(1, HOUSE11, sm(d, d + ZONE_LEN, c));
    }
    // 목적지 먼저: 카드 자리 바닥 빛 웅덩이가 판이 움직이기 전(0.2–0.9초)에 켜진다
    const wc = wideCamera(kit.portrait, kit.ctx.camera.aspect).pos;
    spotOn(new THREE.Vector3(wc.x * 0.3, 0.05, wc.z * 0.3), 6, 0.5, 30 * sm(0.2, 0.9, c));
    if (!pair || !keep) return;
    if (call === 11) {
      // 두 판은 제자리에서 밝아지고(내리지 않음), 카드가 덮은 뒤(0.3초) 0.7초에 걸쳐 객석 밝기로 물러난다
      const back = sm(0.3, 1.0, b);
      pair.forEach((pi, j) => {
        f.lit[pi] = lerp(lerp(keep[j], 1.1, sm(0, 0.6, c)), keep[j] * HOUSE11, back);
        f.pop[pi] = sm(0, 0.6, c) * (1 - back);
      });
      return;
    }
    if (!cards) return;
    const endCam = camOf(pushPose(kit, run, 1, 'near'), kit.ctx.camera.aspect);
    const [f0, f1] = FLY8[12];
    pair.forEach((pi, j) => {
      const sl = f.slots[pi];
      if (b >= 0.35) {
        sl.s = 0;
        return;
      }
      const from = wall[pi];
      const to = cards[j];
      const e = sm(f0 + j * FLY_GAP8, f1 + j * FLY_GAP8, c);
      const s0 = from.p.clone().project(endCam);
      const s1 = to.p.clone().project(endCam);
      const d0 = from.p.distanceTo(endCam.position);
      const d1 = to.p.distanceTo(endCam.position);
      const d = Math.exp(lerp(Math.log(d0), Math.log(d1), e));
      const dir = new THREE.Vector3(lerp(s0.x, s1.x, e), lerp(s0.y, s1.y, e), 0.5).unproject(endCam).sub(endCam.position).normalize();
      sl.p.copy(endCam.position).addScaledVector(dir, d);
      sl.q.slerpQuaternions(from.q, to.q, e);
      sl.s = lerp(from.s, to.s, e);
      f.flat[pi] = sm(0, 0.6, c);
      f.pop[pi] = sm(0, 0.6, c);
      // 밝기는 내리지 않는다(와이드 → 1.1 → 끝 0.85, 카드 그레이드와 거의 같음)
      f.lit[pi] = lerp(lerp(keep[j], 1.1, sm(0, 0.6, c)), 0.85, e);
      if (run.boxes) coverTo(f, pi, run.boxes[j], e);
      if (f.aspects[pi] > 1.2) {
        f.crop[pi * 2] *= lerp(1, 0.75, e);
        f.crop[pi * 2 + 1] *= lerp(1, 0.75, e);
      }
    });
    return;
  }
  if (proto === 'A' && call >= 8) {
    // 공통: 무대가 1.0초에 대결 배경(A 대결 상태)으로 가라앉는다(트로피도 같이). 암전 없음
    const m = sm(0, 1.0, c);
    if (call !== 10) kit.bloomThreshold = lerp(1.05, 3, m);
    const keep = pair ? pair.map((pi) => f.lit[pi]) : null;
    house(0.04, 0.3, m);
    g.lights *= lerp(1, 0.1, m);
    kit.envLevel *= lerp(1, 0.12, m);
    kit.backdrop.level *= lerp(1, 0.2, m);
    kit.floorReflect *= lerp(1, 0.3, m);
    if (call === 9) kit.camera.path = pushPath(kit, sm(PUSH[0], PUSH[1], c));
    if (call === 10) return;
    if (!pair || !keep || !cards) return;
    // 8·9: 두 판은 제자리에서 밝게 남았다가 그대로 카드 자리로 옮겨 가며 커진다. 길은 끝 카메라 화면에서 곧게, 거리는 로그로(크기가 고르게 자란다)
    const endCam = camOf(call === 9 ? pushPose(kit, run, 1) : wideCamera(kit.portrait, kit.ctx.camera.aspect), kit.ctx.camera.aspect);
    const [f0, f1] = FLY8[call as 8 | 9];
    pair.forEach((pi, j) => {
      const sl = f.slots[pi];
      if (b >= 0.35) {
        // DOM 카드가 다 덮은 뒤 무대 판을 거둔다
        sl.s = 0;
        return;
      }
      const from = wall[pi];
      const to = cards[j];
      const e = sm(f0 + j * FLY_GAP8, f1 + j * FLY_GAP8, c);
      const s0 = from.p.clone().project(endCam);
      const s1 = to.p.clone().project(endCam);
      const d0 = from.p.distanceTo(endCam.position);
      const d1 = to.p.distanceTo(endCam.position);
      const d = Math.exp(lerp(Math.log(d0), Math.log(d1), e));
      const dir = new THREE.Vector3(lerp(s0.x, s1.x, e), lerp(s0.y, s1.y, e), 0.5).unproject(endCam).sub(endCam.position).normalize();
      sl.p.copy(endCam.position).addScaledVector(dir, d);
      sl.q.slerpQuaternions(from.q, to.q, e);
      sl.s = lerp(from.s, to.s, e);
      f.flat[pi] = m;
      f.pop[pi] = m;
      f.lit[pi] = lerp(lerp(keep[j], 1.1, m), FLY8_LIT, e);
      if (run.boxes) coverTo(f, pi, run.boxes[j], e);
      // 시안 카드는 다시보기 사진(4:3)을 1.334배 확대해 보인다(awards.module.css). 판도 같은 만큼 잘라야 바꿔 끼울 때 그림이 튀지 않는다
      if (f.aspects[pi] > 1.2) {
        f.crop[pi * 2] *= lerp(1, 0.75, e);
        f.crop[pi * 2 + 1] *= lerp(1, 0.75, e);
      }
    });
    return;
  }
  if (proto === 'A' && (call === 6 || call === 7)) {
    // 암전 없음: 무대가 대결 배경(A 대결 상태)으로 1.4초(7은 1.0초)에 걸쳐 가라앉는 동안 이음(6은 0.5초, 7은 1.3초)에서 카드가 0.9초에 겹쳐 떠오른다
    const m = sm(0, call === 6 ? 1.4 : 1.0, c);
    const keep = pair && call === 7 ? pair.map((pi) => f.lit[pi]) : null;
    house(0.04, 0.3, m);
    g.lights *= lerp(1, 0.1, m);
    kit.envLevel *= lerp(1, 0.12, m);
    kit.backdrop.level *= lerp(1, 0.2, m);
    kit.floorReflect *= lerp(1, 0.3, m);
    if (pair && keep) {
      // 두 판이 남아 이어 줌: 첫 판 두 후보는 제자리에서 밝게 남았다가, 카드가 떠오르는 동안 같이 사라진다(날지 않음)
      const out = 1 - sm(0, 0.9, b);
      pair.forEach((pi, j) => {
        f.lit[pi] = lerp(keep[j], 1.1, m) * out;
        f.pop[pi] = m * out;
      });
    }
    return;
  }
  if (proto === 'A' && (call === 4 || call === 5)) {
    if (b < 0) {
      if (call === 4) {
        // 곧장: 92편 그대로 0.7초에 암전
        darken(kit, 1 - sm(0, 0.7, c));
      } else {
        // 숨 고르기: 92편만 1.2초에 가라앉아 트로피 홀로 남고, 잠시 뒤 암전
        const k5 = sm(0, 1.2, c);
        house(0.05, 0.3, k5);
        g.lights *= lerp(1, 0.7, k5);
        darken(kit, 1 - sm(2.0, 2.7, c));
      }
      return;
    }
  }
  if (proto === 'A') {
    if (b < 0) {
      house(0.06, 0.3);
      g.lights *= lerp(1, 0.35, k);
      // 호명 동안 트로피가 화면에서 가장 밝지 않게(반사 환경을 낮춤)
      kit.envLevel *= lerp(1, 0.35, k);
      if (pair) {
        // 한 번에 한 후보: 빛은 하나(kit.burst)라 둘째로 옮겨 간다
        const j = c < CALL2[0] ? 0 : 1;
        const C = j === 0 ? CALL1 : CALL2;
        const on = sm(C[0], C[1], c) * (1 - sm(C[2], C[3], c));
        const cam = wideCamera(kit.portrait, kit.ctx.camera.aspect).pos;
        pair.forEach((pi, jj) => {
          const Cj = jj === 0 ? CALL1 : CALL2;
          const w = sm(Cj[0], Cj[1], c);
          // 근접 컷에서는 밝은 그림이 하얗게 날아서(12-01 A1 '데코레이트 데코레이션') 낮춘다
          f.lit[pi] = lerp(f.lit[pi], call === 1 ? 1.0 : 1.4, w);
          f.pop[pi] = w;
          const sl = f.slots[pi];
          const toCam = new THREE.Vector3(0, 0, 1).applyQuaternion(sl.q);
          sl.p.copy(wall[pi].p).addScaledVector(toCam, 0.05 * w);
          if (call === 2) {
            // 빛 속으로 한 걸음: 스폿이 켜진 동안 카메라 쪽으로 거리의 45%만큼 나오며 1.5배, 꺼지면 제자리로
            const fw = sm(Cj[0], Cj[1] + 0.2, c) * (1 - sm(Cj[2], Cj[3] + 0.2, c));
            sl.p.lerp(cam, 0.45 * fw);
            sl.s = wall[pi].s * (1 + 0.5 * fw);
          }
        });
        spotOn(f.slots[pair[j]].p.clone(), 5.5, call === 2 ? 0.14 : 0.09, (call === 1 ? 150 : 260) * on);
        // 어둠 속 컷: 스폿이 켜지는 순간 그 판 근접 고정 컷(카메라 이동 없음), 둘째 후보로 컷, 암전 뒤 와이드
        if (call === 1 && c >= C[0]) kit.camera.path = boardShot(kit, pair[j]);
      }
      darken(kit, 1 - sm(A_DARK[0], A_DARK[1], c));
      return;
    }
    // 대결: 객석 0.04, 트로피는 림만 남은 먼 실루엣, 카드 자리 아래 바닥에 약한 빛 웅덩이. 검정에서 0.8초에 떠오름
    house(0.04, 0.3, 1);
    g.lights *= 0.1;
    kit.envLevel = 0.12;
    kit.backdrop.level *= 0.2;
    kit.floorReflect *= 0.3;
    hidePair();
    const wc = wideCamera(kit.portrait, kit.ctx.camera.aspect).pos;
    spotOn(new THREE.Vector3(wc.x * 0.3, 0.05, wc.z * 0.3), 6, 0.5, 30);
    darken(kit, call ? sm(-0.05, 0.6, b) : sm(0, 0.8, b));
    return;
  }
  if (proto === 'B') {
    house(0.07, 0.3);
    g.lights *= lerp(1, 0.45, k);
    // DOM 카드가 덮은 뒤(0.4초) 무대 판을 거둔다
    if (b >= 0.4) return hidePair();
    atCard(0, 0.8 * sm(0.9, 1.7, c));
    atCard(1, 0.8 * sm(1.4, 2.2, c));
    return;
  }
  // C: 객석 0.15·채도 0.25(따뜻한 단색), 트로피 그대로. 자막·덮개는 DOM(MatchScreen, awards.module.css)
  house(0.15, 0.25);
  if (b >= 0) hidePair();
}

/** 객석 판 i 정면 근접 고정 컷(A 호명 '어둠 속 컷'). 판이 화면 높이의 약 50%(세로 화면은 폭 80% 이내) */
let boardRec: { kit: OpeningKit; key: string; path: FnPath } | null = null;
function boardShot(kit: OpeningKit, i: number): FnPath {
  const aspect = kit.ctx.camera.aspect;
  const key = `${i}|${kit.portrait}|${aspect.toFixed(4)}`;
  kit.camera.portraitFov = 1;
  if (boardRec?.kit === kit && boardRec.key === key) return boardRec.path;
  const wall = audRotated(kit);
  const w = wall[i];
  const fov = 22;
  const tv = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const bw = w.s * 0.94;
  const bh = bw * (4 / 3);
  const d = Math.max(bh / (2 * tv * 0.5), bw / (2 * tv * aspect * 0.8));
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(w.q);
  const look = w.p.clone();
  const pos = look.clone().addScaledVector(n, d);
  const ap = kit.portrait ? 0 : 0.0007;
  const path = new FnPath(() => ({ pos: pos.clone(), look: look.clone(), fov, focus: d, aperture: ap }));
  boardRec = { kit, key, path };
  return path;
}

/** 와이드 카메라(고정)와 같은 투영 카메라(화면 좌표 길 계산용) */
let pcRec: { key: string; cam: THREE.PerspectiveCamera } | null = null;
function projCam(kit: OpeningKit): THREE.PerspectiveCamera {
  const aspect = kit.ctx.camera.aspect;
  const key = `${kit.portrait}|${aspect.toFixed(5)}`;
  if (pcRec?.key === key) return pcRec.cam;
  const w = wideCamera(kit.portrait, aspect);
  const cam = new THREE.PerspectiveCamera(w.fov, aspect, 0.1, 200);
  cam.position.copy(w.pos);
  cam.lookAt(w.look);
  cam.updateMatrixWorld();
  pcRec = { key, cam };
  return cam;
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
