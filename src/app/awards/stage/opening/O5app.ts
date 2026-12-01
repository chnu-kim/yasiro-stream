// 오프닝 5차 컷2 실제 앱 안무(시작하기 → 첫 판). 사용자 결정(보드 6): 들어가기는 E2 하드 컷.
//   하드 컷 → A4 근접(고정 카메라, 트로피 3°/초 턴테이블, 끝은 '2026 · YASIRO'). 회전이 끝나기 전부터 어두워진다
//   → (검정) → 하단(받침 금 발·테) 한 번 훑기 → (검정) → 꿀붕이 한 번 훑기 → (검정)
//   → T2b 와이드(트로피·92편이 어둠에서 떠오름) → 첫 판 두 편이 객석 자리에서 카드 자리로 날아와 이음(카메라는 와이드 그대로).
// 장면 사이는 모두 검정으로 잠겼다 떠오른다(하드 컷 없음). 카메라 자리 바꿈은 검은 동안만.
// '훑기' 두 안(사용자 미결정, 둘 다 둔다. /awards?sweep=S1|S2):
//   S1 고정 카메라 + 트로피가 아주 느리게 돈다(A4 문법, 3°/초)
//   S2 고정 자리에서 카메라가 한 축(세로 기울이기)으로 일정하게 천천히 훑는다(시작·끝만 부드럽게, 화각 그대로)
import * as THREE from 'three';
import type { OpeningKit } from './index';
import { O5, around, beginO5 } from './O5';
import type { Opening, OpeningRun } from './O4-08';
import { FnPath, MOVE_LEN, audRotated, darken, hideWide, moveClip, wideCamera } from './O5wide';

export { cardSlot, type OpeningRun } from './O4-08';

export type SweepVariant = 'S1' | 'S2';
/** 기본 훑기(사용자 미결정. 바꾸려면 여기 또는 /awards?sweep=S2) */
export const DEFAULT_SWEEP: SweepVariant = 'S1';

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const deg = THREE.MathUtils.degToRad;

// ── 시각(클릭 = 0) ──
/** A4 잠김: 회전(0–4.6, 끝 1.4초 감속)이 끝나기 전에 어두워지기 시작해 4.4에 검정 */
const A4_FADE0 = 3.7;
const A4_DARK = 4.4;
/** 장면 사이 완전한 검정(이때만 카메라를 옮긴다) */
const BLACK = 0.3;
/** 훑기 한 장면 길이와 그 안의 떠오름·잠김 */
const SHOT_LEN = 3.7;
const FADE_IN = 0.7;
const FADE_OUT = 0.7;
const BASE_AT = A4_DARK + BLACK;
const KKUL_AT = BASE_AT + SHOT_LEN + BLACK;
/** 와이드가 떠오르기 시작하는 때 = T2b 시계 5.4 */
const WIDE_AT = KKUL_AT + SHOT_LEN + BLACK;
const T2B_RISE = 5.4;
const T2B_LEN = MOVE_LEN.T2b;
/** T2b 시계 = 앱 시각 − WOFF */
const WOFF = WIDE_AT - T2B_RISE;
/** 92편이 다 켜진 뒤 두 판이 날아오는 시간 */
const FLY = 1.1;
/** 훑기 동안 트로피 회전 속도(S1, 도/초). A4와 같다 */
const TURN = 3;

export interface O5AppTimes {
  a4Dark: number;
  baseAt: number;
  kkulAt: number;
  wideAt: number;
  cardsAt: number;
  handoffAt: number;
}
export const O5_APP_TIMES: O5AppTimes = { a4Dark: A4_DARK, baseAt: BASE_AT, kkulAt: KKUL_AT, wideAt: WIDE_AT, cardsAt: WOFF + T2B_LEN, handoffAt: WOFF + T2B_LEN + FLY };

const NO_RUN: OpeningRun = { pair: null, cards: null };

type Subject = 'base' | 'kkul';
interface ShotGeo {
  /** 카메라 방위(도, 트로피 축 둘레)·거리(축에서)·높이 */
  az: number;
  dist: number;
  y: number;
  /** 바라보는 높이: S1 고정값, S2는 y0 → y1을 일정 속도로 */
  lookY: number;
  y0: number;
  y1: number;
  /** 바라보는 점의 축에서 카메라 쪽 거리 */
  lookR: number;
  /** 가로 기준 세로 화각(도). 세로 화면은 frameW(m)가 화면 폭에 들어오게 */
  fov: number;
  fovS2: number;
  frameW: number;
}
/** 하단: 검은 받침 위 금 발(1.91–2.37m, 반지름 1.1)·아래 목 테(2.37–2.47)·비틀린 기둥 시작. 꿀붕이: 6.04–7.76m */
function shotGeo(s: Subject, portrait: boolean): ShotGeo {
  if (s === 'base') return { az: -12, dist: portrait ? 4.2 : 3.7, y: 2.2, lookY: 2.05, y0: 1.8, y1: 2.25, lookR: 0.6, fov: 17, fovS2: 15, frameW: portrait ? 1.5 : 2.0 };
  return { az: -8, dist: portrait ? 7.2 : 6.4, y: 6.6, lookY: 6.9, y0: 6.3, y1: 7.45, lookR: 0, fov: 21, fovS2: 15, frameW: 2.5 };
}

/** 세로 화각: 가로 화면은 정한 값, 세로 화면은 frameW가 화면 폭에 들어오게(둘 중 큰 쪽) */
function fitFov(g: ShotGeo, fov: number, aspect: number): number {
  const d = g.dist - g.lookR;
  const half = Math.atan(g.frameW / 2 / d);
  const byWidth = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / aspect));
  return Math.max(fov, Math.min(byWidth, 70));
}

/** 사다리꼴 속도(사인 가속·감속 ra, 가운데 일정)의 진행 0~1 */
function trap(u: number, ra = 0.22) {
  const x = clamp01(u);
  const v = 1 / (1 - ra);
  if (x < ra) return (v * (x - (ra / Math.PI) * Math.sin((Math.PI * x) / ra))) / 2;
  if (x > 1 - ra) {
    const y = 1 - x;
    return 1 - (v * (y - (ra / Math.PI) * Math.sin((Math.PI * y) / ra))) / 2;
  }
  return v * (ra / 2) + v * (x - ra);
}

let shotPaths: { kit: OpeningKit; key: string; path: FnPath } | null = null;
function shotPath(kit: OpeningKit, s: Subject, v: SweepVariant, start: number): FnPath {
  const portrait = kit.portrait;
  const aspect = kit.ctx.camera.aspect;
  const key = `${s}|${v}|${portrait}|${aspect.toFixed(4)}`;
  if (shotPaths?.kit === kit && shotPaths.key === key) return shotPaths.path;
  const g = shotGeo(s, portrait);
  const pos = new THREE.Vector3(...around(g.az, g.dist, g.y));
  const fov = fitFov(g, v === 'S2' ? g.fovS2 : g.fov, aspect);
  const lookXZ = around(g.az, g.lookR, 0);
  const ap = portrait ? 0 : s === 'base' ? 0.001 : 0.0007;
  const path = new FnPath((t) => {
    const u = t - start;
    // S2: 세로 기울이기 한 축만, 일정 속도(양 끝만 부드럽게). S1은 고정
    const ly = v === 'S2' ? lerp(g.y0, g.y1, trap(u / SHOT_LEN)) : g.lookY;
    const look = new THREE.Vector3(lookXZ[0], ly, lookXZ[2]);
    return { pos: pos.clone(), look, fov, focus: pos.distanceTo(look), aperture: ap };
  });
  shotPaths = { kit, key, path };
  return path;
}

/** 훑기 장면 하나(u = 장면 안 시각). 룩은 A4와 같은 근접 상태(O5 3.0초) 위에 그 부위를 겨누는 두 빛 */
function sweepShot(kit: OpeningKit, s: Subject, v: SweepVariant, u: number, start: number) {
  O5.choreograph(3.0, kit, NO_RUN);
  hideWide(kit);
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  kit.exposure = 1;
  const g = shotGeo(s, kit.portrait);
  // 트로피 회전: S1은 3°/초로 아주 느리게, S2는 고정. 장면마다 A4 끝 각도 근처에서
  const r0 = s === 'base' ? -5 : -6;
  kit.ctx.trophy.rotation.y = deg(v === 'S1' ? r0 + TURN * u : r0 + TURN * SHOT_LEN * 0.5);
  kit.camera.path = shotPath(kit, s, v, start);
  const rk = kit.burst;
  const mk = kit.macroKey;
  if (s === 'base') {
    // 왼쪽 낮은 데서 스치는 빛: 금 발의 테·결이 옆면 그림자를 얻는다
    rk.position.set(...around(g.az - 75, 3.2, 2.35));
    rk.target.position.set(...around(g.az, 0.9, 2.15));
    rk.intensity = 26;
    rk.angle = 0.5;
    // 위 앞 부드러운 키
    mk.position.set(...around(g.az + 25, 3.6, 4.6));
    mk.target.position.set(...around(g.az, 0.6, 2.15));
    kit.macroKeyLevel = 0.14;
    kit.macroEnvLevel = 0.36;
  } else {
    // 꿀붕이: 왼쪽 뒤 위 림(윤곽) + 오른쪽 앞 위 키, 뒤는 호박빛 대기
    rk.position.set(...around(g.az - 120, 4.2, 8.4));
    rk.target.position.set(0, 6.9, -0.2);
    rk.intensity = 46;
    rk.angle = 0.55;
    mk.position.set(...around(g.az + 30, 5.2, 9.2));
    mk.target.position.set(0, 6.9, -0.2);
    kit.macroKeyLevel = 0.22;
    kit.macroEnvLevel = 0.42;
  }
  rk.penumbra = 0.8;
  rk.distance = 0;
  rk.decay = 2;
  rk.target.updateMatrixWorld();
  mk.angle = 0.6;
  mk.penumbra = 1;
  mk.target.updateMatrixWorld();
  // 장면 안 떠오름·잠김(검정으로)
  const k = sm(0, FADE_IN, u) * (1 - sm(SHOT_LEN - FADE_OUT, SHOT_LEN, u));
  darken(kit, k);
}

export type O5AppOpening = Opening & { sweep: SweepVariant; mountAt: number; times: O5AppTimes; prepare(kit: OpeningKit): Promise<void> };

export function makeO5App(sweep: SweepVariant): O5AppOpening {
  const T = O5_APP_TIMES;
  const { cardsAt: CARDS_AT, handoffAt: HANDOFF } = T;
  return {
    id: `O5-app-${sweep}`,
    sweep,
    times: T,
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + 0.5,
    holdAt: CARDS_AT - 0.1,
    // 대결 화면 마운트와 첫 그리기(래스터·GPU 파이프라인 멈춤)는 A4가 검게 잠긴 직후 검정에서.
    // 숨은 대결 화면은 투명도 0.002로 그려 두어 이음 순간에 처음 그리며 멈추지 않게 한다(awards.module.css)
    mountAt: A4_DARK + 0.02,
    // A4·잠김·하단·꿀붕이·와이드 떠오름·92편·이음 직전·이음
    warmTimes: [0.05, 1.0, 3.9, BASE_AT + 1.5, KKUL_AT + 1.5, WIDE_AT + 0.6, WIDE_AT + 2.6, CARDS_AT + 0.5, HANDOFF],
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
      if (t < BASE_AT) {
        // A4(하드 컷으로 시작). 회전이 끝나기 전(3.7)부터 잠겨 4.4에 검정
        moveClip('T2b', Math.min(t, A4_DARK), kit, run);
        darken(kit, 1 - sm(A4_FADE0, A4_DARK, t));
        return;
      }
      if (t < KKUL_AT) return sweepShot(kit, 'base', sweep, t - BASE_AT, BASE_AT);
      if (t < WIDE_AT) return sweepShot(kit, 'kkul', sweep, t - KKUL_AT, KKUL_AT);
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

/** 주소 ?sweep=S1|S2(확인·녹화용). 없으면 DEFAULT_SWEEP */
export function sweepFromSearch(search: string): SweepVariant {
  const v = new URLSearchParams(search).get('sweep');
  return v === 'S1' || v === 'S2' ? v : DEFAULT_SWEEP;
}

/** 시작하기 순간: 입장 카메라·트로피 각도를 적어 둔다(O5 룩 상태가 쓴다) */
export function beginO5App(kit: OpeningKit) {
  beginO5(kit);
}
