// 오프닝 5차 컷1 실제 앱 안무(시작하기 → 첫 판). 실험 클립(O5wide: A4·T2b)을 그대로 이어 붙이고 이음만 더한다.
//   [입장 → A4 들어가기(ENTRY)] → A4 근접(고정 카메라, 트로피 3°/초 턴테이블, 끝은 '2026 · YASIRO')
//   → T2b 어둠 전환(띠가 어둠에 잠김 → 검은 동안만 카메라를 와이드 자리로 → 트로피·92편이 어둠에서 떠오름)
//   → 와이드에서 첫 판 두 편이 객석 자리에서 카드 자리로 날아와 이음(카메라는 와이드 그대로, 판만 움직인다).
// 들어가기 두 안(사용자 미결정, 둘 다 둔다):
//   E1 어둠으로 들어가기: 입장 무대가 검게 잠김 → 검은 동안 A4 자리로 → A4가 어둠에서 떠오른다(T2b와 같은 문법)
//   E2 하드 컷: 누르는 순간 A4 첫 프레임으로 바로 끊는다
// 보이는 카메라 움직임은 없다(근접·와이드 모두 고정, 자리 바꿈은 검정 동안 또는 컷).
import type { OpeningKit } from './index';
import { O5, beginO5 } from './O5';
import type { Opening } from './O4-08';
import { MOVE_LEN, audRotated, darken, hideWide, moveClip, wideCamera } from './O5wide';

export { cardSlot, type OpeningRun } from './O4-08';

export type EntryVariant = 'E1' | 'E2';
/** 기본 들어가기(사용자 미결정. 바꾸려면 여기 또는 /awards?entry=E2) */
export const DEFAULT_ENTRY: EntryVariant = 'E1';

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// ── E1 시각(T2b와 같은 문법: 잠김 0.3 → 검정 0.2 → 떠오름) ──
/** 입장 무대가 검게 잠기는 시간(무대 위 글자·버튼이 0.4초에 걷히는 것과 같이) */
const E1_FADE = 0.45;
/** 완전한 검정 */
const E1_BLACK = 0.2;
/** A4가 어둠에서 떠오르는 시간(A4 시계는 떠오르기 시작할 때 0) */
const E1_RISE = 0.8;

/** T2b 시계 안의 시각(O5wide moveClip T2b) */
const T2B_BLACK0 = 5.2;
const T2B_LEN = MOVE_LEN.T2b;
/** 92편이 다 켜진 뒤 두 판이 날아오는 시간 */
const FLY = 1.1;

export interface O5AppTimes {
  /** A4가 시작하는(T2b 시계 0) 오프닝 시각 */
  a4At: number;
  /** T2b 검정 시작(대결 화면을 이때 숨겨 얹는다: 마운트 멈춤이 검정 안에 들어간다) */
  blackAt: number;
  cardsAt: number;
  handoffAt: number;
}

export function o5AppTimes(entry: EntryVariant): O5AppTimes {
  const a4At = entry === 'E1' ? E1_FADE + E1_BLACK : 0;
  const cardsAt = a4At + T2B_LEN;
  return { a4At, blackAt: a4At + T2B_BLACK0, cardsAt, handoffAt: cardsAt + FLY };
}

export type O5AppOpening = Opening & { entry: EntryVariant; mountAt: number; times: O5AppTimes; prepare(kit: OpeningKit): Promise<void> };

export function makeO5App(entry: EntryVariant): O5AppOpening {
  const T = o5AppTimes(entry);
  const { a4At, cardsAt: CARDS_AT, handoffAt: HANDOFF } = T;
  return {
    id: `O5-app-${entry}`,
    entry,
    times: T,
    handoffAt: HANDOFF,
    pickableAt: HANDOFF + 0.5,
    holdAt: CARDS_AT - 0.1,
    // 검정이 시작되고 0.02초 뒤(타이머가 조금 늦어도 검정 0.2초 안)
    mountAt: T.blackAt + 0.02,
    // 입장 잠김·A4·검정·떠오름·92편·이음 직전·이음
    warmTimes: [entry === 'E1' ? 0.3 : 0.05, a4At + 1.0, a4At + 3.5, T.blackAt + 0.1, a4At + 6.2, a4At + 8.0, CARDS_AT + 0.5, HANDOFF],
    // 92편 물결이 끝나는 때(세로가 늦다, 약 T2b 8.6) ~ 두 판이 떠나기 전
    allPostersWindow: [a4At + 8.6, CARDS_AT],
    placement: () => ({}),
    prepare: (kit) => O5.prepare(kit),
    setup: (kit) => O5.setup(kit),
    idle(kit) {
      O5.idle(kit);
      hideWide(kit);
    },
    choreograph(t, kit, run) {
      if (entry === 'E1' && t < a4At) {
        // 입장 무대 그대로(무대 카메라) → 검게 잠긴다
        O5.idle(kit);
        hideWide(kit);
        const k = 1 - sm(0, E1_FADE, t);
        const g = kit.ctx.gains;
        g.beams *= k;
        g.wall *= k;
        g.halo *= k;
        g.dust *= k;
        g.haze *= k;
        g.lights *= k;
        kit.stairEdge *= k;
        kit.floorReflect *= k;
        kit.exposure = Math.max(k, 0.0001);
        return;
      }
      const m = t - a4At;
      moveClip('T2b', Math.min(m, T2B_LEN), kit, run);
      if (entry === 'E1' && m < E1_RISE) darken(kit, sm(0, E1_RISE, m));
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
      }
      for (const [j, i] of pair.entries()) {
        const kj = sm(CARDS_AT + j * 0.1, HANDOFF - 0.1, t);
        f.flat[i] = kj;
        f.pop[i] = kj;
        f.lit[i] = lerp(f.lit[i], 1.12, kj);
      }
    },
    handoffCamera(kit) {
      return wideCamera(kit.portrait);
    },
  };
}

/** 주소 ?entry=E1|E2(확인·녹화용). 없으면 DEFAULT_ENTRY */
export function entryFromSearch(search: string): EntryVariant {
  const v = new URLSearchParams(search).get('entry');
  return v === 'E1' || v === 'E2' ? v : DEFAULT_ENTRY;
}

/** 시작하기 순간: 입장 카메라·트로피 각도를 적어 둔다(O5 룩 상태가 쓴다) */
export function beginO5App(kit: OpeningKit) {
  beginO5(kit);
}

