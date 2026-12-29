// 대결 카드 실수 방지 규칙(순수). 카드를 HOLD_MS 동안 누르고 있어야 고른다(손을 떼면 취소).
// 새 판이 뜬 직후 ARM_MS 동안은 누르기를 받지 않는다(앞 판에서 이어진 연타가 다음 판을 고르지 않게).
// 타이머·포인터 이벤트는 src/app/awards/AwardCard.tsx가 맡는다.

/** 꾹 누르는 시간. 판이 많아(512강 511판) 길게 잡지 않는다(600 → 500, 2차 리포트 P0-1: iOS 길게 누르기 기본값 쪽) */
export const HOLD_MS = 500;
/** 진 쪽 카드가 이름까지 꺼지는 시간(시안 나: 흑백으로 남지 않고 opacity 0. CSS .card[data-state='passed']의 0.2s와 같은 값). 고른 카드는 이 뒤에 옮기기 시작한다 */
export const LOSER_FADE_MS = 200;
/** 고른 카드가 가운데로 옮겨 서는 시간(진 쪽이 꺼진 뒤 시작) */
export const CHOSEN_MOVE_MS = 300;
/** 고른 카드가 가운데에 멈춰 머무는 시간(확정 '길게', 5차) */
export const CHOSEN_DWELL_MS = 300;
/** 고른 카드가 다음 판으로 넘어가기 전 ease-out으로 흐려지는 시간(결승은 결과로 이어지므로 끄지 않는다). 머리말도 라운드가 바뀔 때 같은 길이로 흐려진다 */
export const CHOSEN_EXIT_MS = 170;
/** 고른 카드가 다 꺼진 뒤 같은 라운드의 다음 판이 뜨기까지 비워 두는 시간. ease-out 끝자락이 이미 거의 검정이라 0으로 둔다(40이면 녹화에서 빈 무대가 2~3프레임, 6차 리뷰) */
export const CHOSEN_GAP_MS = 0;
/** 라운드가 바뀔 때: 고른 카드가 거의 꺼진 뒤(ease-out 끝자락) 라벨이 떠오르기 시작하도록 앞당기는 시간. 빈 프레임을 없앤다(60이면 카드가 약 25% 밝기에서 잘렸다, 6차 리뷰) */
export const CHOSEN_LABEL_OVERLAP_MS = 20;
/** 동작 줄이기: 가운데로 옮기기·꺼짐 없이 고른 카드를 잠깐만 보이고 바로 넘어간다 */
export const CHOSEN_REDUCED_MS = 300;
/** 결승에서 고른 카드가 혼자 서 있는 시간(결과로 넘어가기 전). 옮기기(300) 뒤 잠깐만: 결과 화면이 이 카드 그림을 넘겨받아 포스터 자리로 키운다(결승 이음, 2026-12-15 사용자 선택. 이전 1360은 카드가 서 있다가 어둠에서 결과가 떴다) */
export const CHOSEN_ALONE_FINAL_MS = 400;
/** 라운드가 바뀌는 첫 판에서 카드보다 먼저 라운드 라벨만 보이는 시간. 라벨은 이 시간 끝에 다 꺼진다 */
export const ROUND_BEAT_MS = 600;
/** 라벨이 꺼지는 끝과 카드가 떠오르는 시작이 겹치는 시간. 카드·머리말은 ROUND_BEAT_MS - 이 값에 뜨기 시작한다(빈 프레임 0) */
export const ROUND_OVERLAP_MS = 40;
/** 라운드가 바뀔 때 카드·머리말이 뜨기 시작하는 때(판이 뜬 순간 기준) */
export const ROUND_CARD_AT_MS = ROUND_BEAT_MS - ROUND_OVERLAP_MS;
/** 새 판이 뜬 뒤 입력을 받지 않는 시간 */
export const ARM_MS = 400;

export type ChosenPlan = {
  /** 고른 순간부터 다음 판(또는 결과)으로 넘어가기까지 */
  ms: number;
  /** 고른 카드가 가운데로 옮기는 시간(진 쪽이 꺼진 LOSER_FADE_MS 뒤에 시작) */
  moveMs: number;
  /** 고른 카드가 꺼지기 시작하는 때(고른 순간 기준). 결승은 꺼지지 않는다 */
  exitAtMs: number;
};

/** 고른 뒤의 시간표. 끝나는 판(결승)이면 혼자 서 있는 시간을 늘이고 꺼지지 않는다. 라운드가 바뀌면 라벨과 겹치도록 조금 일찍 넘긴다. 동작 줄이기면 옮기기·꺼짐 없이 짧게 */
export function chosenPlan(isLast: boolean, reduced = false, roundChange = false): ChosenPlan {
  if (reduced) return { ms: CHOSEN_REDUCED_MS, moveMs: 0, exitAtMs: CHOSEN_REDUCED_MS };
  if (isLast) {
    const ms = LOSER_FADE_MS + CHOSEN_ALONE_FINAL_MS;
    return { ms, moveMs: CHOSEN_MOVE_MS, exitAtMs: ms };
  }
  const exitAtMs = LOSER_FADE_MS + CHOSEN_MOVE_MS + CHOSEN_DWELL_MS;
  const ms = exitAtMs + CHOSEN_EXIT_MS + (roundChange ? -CHOSEN_LABEL_OVERLAP_MS : CHOSEN_GAP_MS);
  return { ms, moveMs: CHOSEN_MOVE_MS, exitAtMs };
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

/** 하이라이트 재생 칸을 닫는 키(Esc). 다른 곳에서 이미 처리한 Esc(handled)와 전체 화면을 나가는 Esc(fullscreen)는 닫지 않는다 */
export function isCloseKey(key: string, handled: boolean, fullscreen: boolean): boolean {
  return key === "Escape" && !handled && !fullscreen;
}
