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
/** 92편이 다 켜진 뒤 두 판이 날아오는 시간 */
const FLY = 1.1;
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
};

/** 들어가기 검은 막 불투명도(0~1) */
export function veil(t: number): number {
  if (t < VEIL_OUT0) return sm(0, VEIL_IN, t);
  return 1 - sm(VEIL_OUT0, VEIL_END, t);
}

const NO_RUN: OpeningRun = { pair: null, cards: null };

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

/** 꿀붕이 장면(u = 장면 안 시각). 룩은 A4와 같은 근접 상태(O5 3.0초) 위에 림·키 두 빛 */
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
  darken(kit, sm(0, FADE_IN, u) * (1 - sm(SHOT_LEN - FADE_OUT, SHOT_LEN, u)));
}

export type O5AppOpening = Opening & { mountAt: number; times: O5AppTimes; veil(t: number): number; prepare(kit: OpeningKit): Promise<void> };

export function makeO5App(): O5AppOpening {
  const T = O5_APP_TIMES;
  const { cardsAt: CARDS_AT, handoffAt: HANDOFF } = T;
  return {
    id: 'O5-app',
    times: T,
    veil,
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + 0.5,
    holdAt: CARDS_AT - 0.1,
    // 대결 화면 마운트와 첫 그리기(래스터·GPU 파이프라인 멈춤 약 0.45초)는 A4 뒤 검정(0.45초) 안에서.
    // 숨은 대결 화면은 투명도 0.002로 그려 두어 이음 순간에 처음 그리며 멈추지 않게 한다(awards.module.css)
    mountAt: A4_BLACK + 0.02,
    // 입장(막 뒤)·A4·잠김·꿀붕이·와이드 떠오름·92편·이음 직전·이음
    warmTimes: [0.2, A4_AT + 1.0, A4_AT + 3.9, KKUL_AT + 1.5, WIDE_AT + 0.6, WIDE_AT + 2.6, CARDS_AT + 0.5, HANDOFF],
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
      const fp = kit.posters;
      if (fp) {
        fp.shape.fill(1);
        fp.crop.fill(1);
      }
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
        darken(kit, 1 - sm(A4_FADE0, A4_DARK, a));
        return;
      }
      if (t < WIDE_AT) return kkulShot(kit, t - KKUL_AT);
      const m = t - WOFF;
      moveClip('T2b', Math.min(m, T2B_LEN), kit, run);
      // 이음: 첫 판 두 편이 객석 자리 → 카드 자리(카메라는 와이드 고정)
      const f = kit.posters;
      const pair = run.pair;
      if (!f || !pair || m < T2B_LEN - 0.5) return;
      const wall = audRotated(kit);
      const cards = run.cards;
      const k = sm(CARDS_AT, HANDOFF, t);
      if (cards && k > 0) {
        const to = wall.slice();
        to[pair[0]] = cards[0];
        to[pair[1]] = cards[1];
        f.blend(wall, to, k, 0, (x) => x * x * (3 - 2 * x));
        // 둘째 판은 0.1초 늦게 떠난다
        const k2 = sm(CARDS_AT + 0.1, HANDOFF, t);
        const e2 = k2 * k2 * (3 - 2 * k2);
        const s = f.slots[pair[1]];
        s.p.lerpVectors(wall[pair[1]].p, cards[1].p, e2);
        s.q.slerpQuaternions(wall[pair[1]].q, cards[1].q, e2);
        s.s = lerp(wall[pair[1]].s, cards[1].s, e2);
        // 카드 그림 상자 비율과 cover 잘림(DOM 카드가 보이는 그대로)으로 날아오며 바뀐다
        const boxes = run.boxes;
        if (boxes) {
          const e1 = k * k * (3 - 2 * k);
          coverTo(f, pair[0], boxes[0], e1);
          coverTo(f, pair[1], boxes[1], e2);
        }
      }
      for (const [j, i] of pair.entries()) {
        const kj = sm(CARDS_AT + j * 0.1, HANDOFF - 0.1, t);
        f.flat[i] = kj;
        f.pop[i] = kj;
        f.lit[i] = lerp(f.lit[i], 1.12, kj);
      }
    },
    handoffCamera(kit) {
      return wideCamera(kit.portrait, kit.ctx.camera.aspect);
    },
  };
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
