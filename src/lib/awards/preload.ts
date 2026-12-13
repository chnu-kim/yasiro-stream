// 다음 판 그림 미리 준비(순수). 지금 판의 두 결과(a가 이김·b가 이김) 각각에서 다음에 뜰 판의 후보를 모은다.
// 화면(MatchScreen)은 이 id들의 정지 그림 주소(media.ts preloadUrl)를 new Image() + decode()로 미리 풀어 둔다.
import { currentMatch, pick } from "./tournament.ts";
import type { TournamentState } from "./types.ts";

/** 다음 판에 나올 수 있는 후보 id. 지금 판의 두 후보와 중복은 뺀다(이미 화면에 있다). 끝났으면 [] */
export function upcomingIds(state: TournamentState): string[] {
  const m = currentMatch(state);
  if (m === null) return [];
  const out = new Set<string>();
  for (const winner of [m.a, m.b]) {
    const next = currentMatch(pick(state, winner, m.pickIndex));
    if (next === null) continue;
    out.add(next.a);
    out.add(next.b);
  }
  out.delete(m.a);
  out.delete(m.b);
  return [...out];
}
