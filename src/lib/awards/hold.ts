// 대결 카드 실수 방지 규칙(순수). 카드를 HOLD_MS 동안 누르고 있어야 고른다(손을 떼면 취소).
// 새 판이 뜬 직후 ARM_MS 동안은 누르기를 받지 않는다(앞 판에서 이어진 연타가 다음 판을 고르지 않게).
// 타이머·포인터 이벤트는 src/app/awards/AwardCard.tsx가 맡는다.

/** 꾹 누르는 시간. 판이 많아(512강 511판) 길게 잡지 않는다(600 → 500, 2차 리포트 P0-1: iOS 길게 누르기 기본값 쪽) */
export const HOLD_MS = 500;
/** 진 쪽 카드가 이름까지 꺼지는 시간(시안 나: 흑백으로 남지 않고 opacity 0. CSS .card[data-state='passed']의 0.2s와 같은 값) */
export const LOSER_FADE_MS = 200;
/** 진 쪽이 꺼진 뒤 고른 카드가 혼자 서 있는 시간(가운데로 옮겨 서는 0.3초 + 쉬는 0.1초 + 꺼지는 0.15초). CSS .card[data-state='chosen']의 delay·duration과 같은 값 */
export const CHOSEN_ALONE_MS = 550;
/** 고른 카드가 다음 판으로 넘어가기 직전 꺼지는 시간(결승은 결과로 이어지므로 끄지 않는다) */
export const CHOSEN_EXIT_MS = 150;
/** 동작 줄이기: 가운데로 옮기기·꺼짐 없이 고른 카드를 잠깐만 보이고 바로 넘어간다 */
export const CHOSEN_REDUCED_MS = 300;
/** 결승에서 고른 카드가 혼자 서 있는 시간(시안 나: 결과로 넘어가기 전 약 1.0초) */
export const CHOSEN_ALONE_FINAL_MS = 1000;
/** 고른 순간부터 다음 판(또는 결과)으로 넘어가기까지: 진 쪽이 꺼지는 시간 + 혼자 서 있는 시간 */
export const CHOSEN_MS = LOSER_FADE_MS + CHOSEN_ALONE_MS;
/** 라운드가 바뀌는 첫 판에서 카드보다 먼저 라운드 라벨만 보이는 시간 */
export const ROUND_BEAT_MS = 600;
/** 라운드 라벨이 꺼지는 마지막 구간. 이 동안 새 카드가 같이 떠서 라벨과 카드 사이에 빈 프레임이 없다(CSS roundBeatInOut 80~100%) */
export const ROUND_BEAT_OVERLAP_MS = 120;
/** 라운드 박자 시작부터 카드가 뜨기까지 */
export const ROUND_BEAT_CARDS_AT_MS = ROUND_BEAT_MS - ROUND_BEAT_OVERLAP_MS;
/** 새 판이 뜬 뒤 입력을 받지 않는 시간 */
export const ARM_MS = 400;

/** 고른 뒤 넘어가기까지의 시간. 끝나는 판(결승)이면 더 길다. 동작 줄이기면 짧게 */
export function chosenMs(isLast: boolean, reduced = false): number {
  if (reduced) return CHOSEN_REDUCED_MS;
  return LOSER_FADE_MS + (isLast ? CHOSEN_ALONE_FINAL_MS : CHOSEN_ALONE_MS);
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
