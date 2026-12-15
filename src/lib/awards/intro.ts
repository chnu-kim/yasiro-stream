// 입장 화면 연출 고르기(순수). 저장소 읽기·쓰기는 src/app/awards/SetupScreen.tsx가 맡는다.
// - 동작 줄이기: 완성 장면(none)
// - 이 탭에서 이미 연출을 다 봤다(sessionStorage): 완성 장면. 순위 페이지 「어워즈로 돌아가기」·결과 뒤 처음으로·새로고침처럼
//   같은 탭에서 다시 들어올 때 연출이 또 돌지 않게(2026-12-15 사용자 승인)
// - 예전에 본 적 있다(localStorage): 짧은 연출(short)
// - 처음: 전체 연출(full)

export type EntranceIntro = 'full' | 'short' | 'none';

/** 한 번이라도 연출을 끝까지 본 브라우저(localStorage) */
export const INTRO_SEEN_KEY = 'yasiro-awards-intro-seen';
/** 이 탭에서 연출을 끝까지 봤다(sessionStorage, 탭을 닫으면 사라진다) */
export const INTRO_SEEN_TAB_KEY = 'yasiro-awards-intro-seen-tab';

export function pickEntranceIntro(o: { reduced: boolean; seenInTab: boolean; seenBefore: boolean }): EntranceIntro {
  if (o.reduced || o.seenInTab) return 'none';
  return o.seenBefore ? 'short' : 'full';
}
