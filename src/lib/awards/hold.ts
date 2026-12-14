// 대결 카드 실수 방지 규칙(순수). 카드를 HOLD_MS 동안 누르고 있어야 고른다(손을 떼면 취소).
// 새 판이 뜬 직후 ARM_MS 동안은 누르기를 받지 않는다(앞 판에서 이어진 연타가 다음 판을 고르지 않게).
// 타이머·포인터 이벤트는 src/app/awards/AwardCard.tsx가 맡는다.

/** 꾹 누르는 시간. 판이 많아(512강 511판) 길게 잡지 않는다(600 → 500, 2차 리포트 P0-1: iOS 길게 누르기 기본값 쪽) */
export const HOLD_MS = 500;
/** 진 쪽 카드가 이름까지 꺼지는 시간(시안 나: 흑백으로 남지 않고 opacity 0. CSS .card[data-state='passed']의 0.2s와 같은 값). 고른 카드는 이 뒤에 옮기기 시작한다 */
export const LOSER_FADE_MS = 200;
/** 고른 카드가 다음 판으로 넘어가기 전 꺼지는 시간(결승은 결과로 이어지므로 끄지 않는다). 머리말도 라운드가 바뀔 때 같은 길이로 흐려진다 */
export const CHOSEN_EXIT_MS = 110;
/** 고른 카드가 다 꺼진 뒤 다음 판이 뜨기까지 비워 두는 시간(꺼짐과 새 카드가 한 프레임에 겹치지 않게. 30fps로 약 1프레임) */
export const CHOSEN_GAP_MS = 40;
/** 동작 줄이기: 가운데로 옮기기·꺼짐 없이 고른 카드를 잠깐만 보이고 바로 넘어간다 */
export const CHOSEN_REDUCED_MS = 300;
/** 결승에서 고른 카드가 혼자 서 있는 시간(시안 나: 결과로 넘어가기 전 약 1.0초). 'now' 안의 값이고, 다른 안은 같은 비율로 늘인다 */
export const CHOSEN_ALONE_FINAL_MS = 1000;
/** 가운데 머무는 시간 시안 비교용(localStorage 'yasiro-awards-proto-dwell'). 시안 비교용, 머지 전 제거 */
export type Dwell = "now" | "long" | "fast";
const DWELL_MOVE_DWELL: Record<Dwell, { moveMs: number; dwellMs: number }> = {
  now: { moveMs: 300, dwellMs: 100 },
  long: { moveMs: 300, dwellMs: 300 },
  fast: { moveMs: 200, dwellMs: 250 },
};
/** 'now'에서 고른 카드가 혼자 서 있는 시간(옮기기 + 머묾 + 꺼짐 + 비움). 결승 시간을 다른 안에 같은 비율로 늘일 때 기준 */
export const CHOSEN_ALONE_MS = 550;
/** 고른 순간부터 다음 판으로 넘어가기까지('now' 기준): 진 쪽이 꺼지는 시간 + 혼자 서 있는 시간 */
export const CHOSEN_MS = LOSER_FADE_MS + CHOSEN_ALONE_MS;
/** 라운드가 바뀌는 첫 판에서 카드보다 먼저 라운드 라벨만 보이는 시간. 카드·머리말은 이 시간이 지나면 CSS 지연으로 뜬다(라벨은 그 직전에 다 꺼진다) */
export const ROUND_BEAT_MS = 600;
/** 새 판이 뜬 뒤 입력을 받지 않는 시간 */
export const ARM_MS = 400;

/** 시안 비교용 값 읽기: 모르는 값은 'now'(시안 비교용, 머지 전 제거) */
export function parseDwell(raw: string | null): Dwell {
  return raw === "long" || raw === "fast" ? raw : "now";
}

export type ChosenPlan = {
  /** 고른 순간부터 다음 판(또는 결과)으로 넘어가기까지 */
  ms: number;
  /** 고른 카드가 가운데로 옮기는 시간(진 쪽이 꺼진 LOSER_FADE_MS 뒤에 시작) */
  moveMs: number;
  /** 고른 카드가 꺼지기 시작하는 때(고른 순간 기준). 결승은 꺼지지 않는다 */
  exitAtMs: number;
};

/** 고른 뒤의 시간표. 끝나는 판(결승)이면 혼자 서 있는 시간을 'now' 비율대로 늘인다. 동작 줄이기면 옮기기·꺼짐 없이 짧게 */
export function chosenPlan(isLast: boolean, reduced = false, dwell: Dwell = "now"): ChosenPlan {
  const { moveMs, dwellMs } = DWELL_MOVE_DWELL[dwell];
  if (reduced) return { ms: CHOSEN_REDUCED_MS, moveMs: 0, exitAtMs: CHOSEN_REDUCED_MS };
  const alone = moveMs + dwellMs + CHOSEN_EXIT_MS + CHOSEN_GAP_MS;
  if (isLast) {
    const finalAlone = Math.round((alone * CHOSEN_ALONE_FINAL_MS) / CHOSEN_ALONE_MS / 10) * 10;
    return { ms: LOSER_FADE_MS + finalAlone, moveMs, exitAtMs: LOSER_FADE_MS + finalAlone };
  }
  const ms = LOSER_FADE_MS + alone;
  return { ms, moveMs, exitAtMs: ms - CHOSEN_GAP_MS - CHOSEN_EXIT_MS };
}

/** 다음 판이 새 라운드의 첫 판인가(라운드 라벨이 지금 판과 다르다). 라운드 박자(ROUND_BEAT_MS)를 둘지 정한다 */
export function startsRound(currentRound: string, nextRound: string): boolean {
  return currentRound !== nextRound;
}

/** 판이 뜬 시각(shownAt) 이후 누르기를 받을 수 있는가 */
export function armed(shownAt: number, now: number): boolean {
  return now - shownAt >= ARM_MS;
}

/** 꾹 누르기를 시작하는 키(Enter·Space). 누르고 있는 동안 반복되는 keydown은 새 시작이 아니다 */
export function isHoldKey(key: string, repeat: boolean): boolean {
  return !repeat && (key === "Enter" || key === " ");
}
