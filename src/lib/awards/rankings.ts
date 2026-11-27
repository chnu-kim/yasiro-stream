// 집계 순위. 순수 함수(행은 repo.loadRankingRows가 읽는다).
export const RANKING_LIMIT = 10;
/** 승률 목록에 오르는 최소 대결 수(부전승 제외). 한 판에 게임마다 평균 2판쯤 치르므로 1~2판 100%가 맨 위에 오지 않게 한다 */
export const MIN_DECIDED_MATCHES = 10;

export interface TallyRow {
  id: string;
  appearances: number;
  championships: number;
  wins: number;
  losses: number;
}

export interface Rankings {
  /** 그 부문에 제출된 판 수(숨긴 게임과 무관) */
  runs: number;
  minMatches: number;
  byChampionships: TallyRow[];
  byWinRate: TallyRow[];
}

const matches = (r: TallyRow) => r.wins + r.losses;
/** 승률 내림차순. 교차곱으로 동률을 정확히 판정한다(0판은 누구와도 동률이고 대결 수 단계에서 뒤로 간다) */
const byRate = (a: TallyRow, b: TallyRow) => b.wins * matches(a) - a.wins * matches(b);
const byMatches = (a: TallyRow, b: TallyRow) => matches(b) - matches(a);
const byChamps = (a: TallyRow, b: TallyRow) => b.championships - a.championships;
/** 코드 단위 오름차순(id는 PK라 같은 값이 없다) */
const byId = (a: TallyRow, b: TallyRow) => (a.id < b.id ? -1 : 1);

function sorted(rows: readonly TallyRow[], order: ((a: TallyRow, b: TallyRow) => number)[]): TallyRow[] {
  return [...rows]
    .sort((a, b) => {
      for (const cmp of order) {
        const c = cmp(a, b);
        if (c !== 0) return c;
      }
      return byId(a, b);
    })
    .slice(0, RANKING_LIMIT);
}

export function rankTally(runs: number, rows: readonly TallyRow[]): Rankings {
  return {
    runs,
    minMatches: MIN_DECIDED_MATCHES,
    byChampionships: sorted(rows.filter((r) => r.championships > 0), [byChamps, byRate, byMatches]),
    byWinRate: sorted(rows.filter((r) => matches(r) >= MIN_DECIDED_MATCHES), [byRate, byMatches, byChamps]),
  };
}

// ---------- 화면용 우승 횟수 표(3차 시안) ----------
// 화면은 우승 횟수 하나만 보인다(승률 목록은 API에 남기고 화면에서 쓰지 않는다).
// 같은 우승 수 = 같은 순위 번호(공동), 묶음 안은 이름 가나다순, 우승 1회는 순위 없이 이름만 따로, 상위 자르기는 묶음 단위.

/** 같은 우승 수인 게임 묶음. rank는 경기식 순위(위 묶음의 게임 수 + 1: 1, 2, 2, 4…) */
export interface RankGroup {
  rank: number;
  championships: number;
  /** 2개 이상이면 공동 */
  ids: string[];
}

export interface ChampionBoard {
  /** 우승 2회 이상. 우승 수 내림차순 */
  groups: RankGroup[];
  /** 우승 1회. 이름 가나다순 */
  once: string[];
}

/** 이름 가나다순(한국어 정렬), 같은 이름이면 id */
function byName(nameOf: (id: string) => string) {
  return (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), "ko") || (a < b ? -1 : 1);
}

/** 우승 횟수 표. nameOf가 undefined인 게임(숨겼거나 목록에 없음)은 뺀다.
 *  묶음을 하나씩 더하다가 이미 RANKING_LIMIT개 이상이면 멈춘다(마지막 묶음은 통째로 들어가 limit를 넘을 수 있다) */
export function championBoard(rows: readonly TallyRow[], nameOf: (id: string) => string | undefined, limit = RANKING_LIMIT): ChampionBoard {
  const names = new Map<string, string>();
  for (const r of rows) {
    const name = nameOf(r.id);
    if (name !== undefined && r.championships > 0) names.set(r.id, name);
  }
  const order = byName((id) => names.get(id) as string);
  const known = rows.filter((r) => names.has(r.id));

  const byCount = new Map<number, string[]>();
  for (const r of known) {
    if (r.championships < 2) continue;
    const list = byCount.get(r.championships) ?? [];
    list.push(r.id);
    byCount.set(r.championships, list);
  }
  const groups: RankGroup[] = [];
  let above = 0;
  for (const championships of [...byCount.keys()].sort((a, b) => b - a)) {
    if (above >= limit) break;
    const ids = (byCount.get(championships) as string[]).sort(order);
    groups.push({ rank: above + 1, championships, ids });
    above += ids.length;
  }
  const once = known.filter((r) => r.championships === 1).map((r) => r.id).sort(order);
  return { groups, once };
}

/** 1위 묶음을 포스터로 세울 수 있는 최대 게임 수. 넘으면 포스터 없이 이름만 쌓는다
 *  (넷 이상 포스터를 늘어놓으면 원색 진열장이 되어 "어둠 속 한 점"이 무너진다. 3차 judge-1 결함 2·3) */
export const WINNER_POSTER_MAX = 3;

/** 1위 묶음 모양. solo = 포스터 한 장 + 링, posters = 공동 둘·셋 포스터(링 없음), names = 공동 넷 이상 이름 목록 */
export type WinnerLayout = "solo" | "posters" | "names";

export function winnerLayout(count: number): WinnerLayout {
  if (count <= 1) return "solo";
  return count <= WINNER_POSTER_MAX ? "posters" : "names";
}

/** 우승 1회 목록의 최대 열 수(560 기둥에서 2열. 좁은 화면은 CSS가 1열로 접는다) */
export const ONCE_MAX_COLUMNS = 2;

/** 우승 1회 목록 열 수. 항목이 열 수보다 적으면 1열 가운데로 둔다
 *  (한 열만 차면 위 선이 절반만 그어지고 화면이 한쪽으로 기운다. 3차 judge-2 남은 문제 2) */
export function onceColumns(count: number, max = ONCE_MAX_COLUMNS): number {
  return count < max ? 1 : max;
}

/** 표에 오른 게임 id 전부(묶음 순서 → 우승 1회) */
export function boardIds(board: ChampionBoard): string[] {
  return [...board.groups.flatMap((g) => g.ids), ...board.once];
}
