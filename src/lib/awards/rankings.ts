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

// ---------- 화면용 우승 횟수 표 ----------
// 화면은 우승 횟수를 1순위로 보인다(승률 목록은 API에 남기고 화면에서 쓰지 않는다).
// 같은 우승 수면 승−패(실제 치른 판, 3·4위전 포함)가 큰 쪽이 위, 둘 다 같으면 같은 순위 번호(공동). 묶음 안은 이름 가나다.
// 우승 1회도 순위에 든다(2026-12-15 사용자 결정. 대진 크기로 맞춘 진출 비율은 4강이 유리해 기각, round12\final-review.md).
// 상위 자르기는 묶음 단위이고, 표에 못 든 우승 1회 게임은 이름만 따로(once), 못 든 2회 이상은 뺀다.

/** 우승 수·승−패가 같은 게임 묶음. rank는 경기식 순위(위 묶음의 게임 수 + 1: 1, 2, 2, 4…) */
export interface RankGroup {
  rank: number;
  championships: number;
  /** 승 − 패 */
  diff: number;
  /** 2개 이상이면 공동 */
  ids: string[];
}

export interface ChampionBoard {
  /** 우승 수 내림차순 → 승−패 내림차순 */
  groups: RankGroup[];
  /** 표에 못 든 우승 1회 게임. 이름 가나다순 */
  once: string[];
  /** groups·once에 든 게임의 승·패(화면 보조 숫자 "N승 M패") */
  records: Record<string, { wins: number; losses: number }>;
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

  const byKey = new Map<string, { championships: number; diff: number; ids: string[] }>();
  for (const r of known) {
    const diff = r.wins - r.losses;
    const key = `${r.championships}|${diff}`;
    const group = byKey.get(key) ?? { championships: r.championships, diff, ids: [] };
    group.ids.push(r.id);
    byKey.set(key, group);
  }
  const sorted = [...byKey.values()].sort((a, b) => b.championships - a.championships || b.diff - a.diff);
  const groups: RankGroup[] = [];
  let above = 0;
  for (const g of sorted) {
    if (above >= limit) break;
    groups.push({ rank: above + 1, championships: g.championships, diff: g.diff, ids: g.ids.sort(order) });
    above += g.ids.length;
  }
  const ranked = new Set(groups.flatMap((g) => g.ids));
  const once = known.filter((r) => r.championships === 1 && !ranked.has(r.id)).map((r) => r.id).sort(order);
  const shown = new Set([...ranked, ...once]);
  const records: ChampionBoard["records"] = {};
  for (const r of known) if (shown.has(r.id)) records[r.id] = { wins: r.wins, losses: r.losses };
  return { groups, once, records };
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

/** 우승 1회 목록을 접을 때 먼저 보이는 이름 수. 넓은 화면은 2열 × 6줄, 모바일(1열)은 8줄 */
export const ONCE_FOLD_WIDE = 12;
export const ONCE_FOLD_COMPACT = 8;
/** 접어도 숨는 이름이 이만큼 이하이면 접지 않는다("그 밖에 1편 보기"는 버튼이 이름보다 크다) */
export const ONCE_FOLD_SLACK = 2;

/** 우승 1회 목록 접기: 처음 보일 이름 수(shown)와 숨는 수(hidden). 목록이 limit + slack 이하이면 다 보이고 버튼이 없다(hidden 0).
 *  순서는 그대로(가나다), 앞에서부터 shown개 */
export function onceFold(count: number, limit: number, slack = ONCE_FOLD_SLACK): { shown: number; hidden: number } {
  const n = Math.max(0, count);
  if (n <= limit + slack) return { shown: n, hidden: 0 };
  return { shown: limit, hidden: n - limit };
}

/** 표에 오른 게임 id 전부(묶음 순서 → 우승 1회) */
export function boardIds(board: ChampionBoard): string[] {
  return [...board.groups.flatMap((g) => g.ids), ...board.once];
}

// ---------- 공동 넷 이상: 이름 목록을 두른 링 ----------
// 링 지름은 이름 수·길이를 따라 커진다(이름이 링에 닿지 않게). 서버 렌더라 글자를 잴 수 없어 폭을 넉넉히 어림한다:
// 실제 폭 ≤ 어림이면 링 안쪽 여유만 조금 커진다(닿는 쪽보다 낫다). 나눔명조 800 실측: 한글 약 0.98em, 영문 평균 약 0.48em.

/** 링 치수 규칙. 글자 크기는 fontSize부터 minFontSize까지 1px씩 줄여 max 안에 들면 멈춘다 */
export interface NamesRingSpec {
  fontSize: number;
  minFontSize: number;
  /** 줄 높이 배수(CSS line-height와 같게) */
  lineHeight: number;
  /** 이름 사이 틈(px) */
  gap: number;
  /** 이름 한 줄 최대 폭(px). CSS li max-width와 같게 */
  maxLineWidth: number;
  /** 가장 먼 글자 상자 모서리와 링 사이 여유(px) */
  pad: number;
  /** 링 지름 하한·상한(px) */
  min: number;
  max: number;
}

/** 데스크톱: 이름 다섯 개(짧은 이름)면 하한 380(4차 시안 링 380과 같은 크기) */
export const NAMES_RING_WIDE: NamesRingSpec = { fontSize: 24, minFontSize: 18, lineHeight: 1.3, gap: 12, maxLineWidth: 340, pad: 28, min: 380, max: 560 };
/** 모바일(≤640): 상한 328 = 폭 360 화면에서 양옆 16px 안. 그보다 크면 글자를 줄인다 */
export const NAMES_RING_COMPACT: NamesRingSpec = { fontSize: 20, minFontSize: 15, lineHeight: 1.3, gap: 10, maxLineWidth: 240, pad: 18, min: 300, max: 328 };

/** 글자 한 개의 어림 폭(em). 실제보다 조금 넓게 잡는다 */
function charEm(ch: string): number {
  if (ch === " ") return 0.3;
  if (/[A-Z0-9]/.test(ch)) return 0.66;
  if (/[a-z]/.test(ch)) return 0.54;
  // 기본 라틴 문장부호·기호
  if (ch <= "~") return 0.4;
  // 한글·한자·가나 등 그 밖은 전각으로
  return 1;
}

/** 글자열의 어림 폭(em) */
export function textEm(text: string): number {
  let em = 0;
  for (const ch of text) em += charEm(ch);
  return em;
}

/** 이름 하나의 줄 폭(px) 어림. 단어 경계(keep-all)에서 앞에서부터 채워 줄을 바꾸고, 한 줄보다 긴 단어는 글자 단위로 자른다
 *  (overflow-wrap: anywhere). 모든 글자를 실제보다 넓게 잡았으므로 실제 줄 수는 이보다 적거나 같다
 *  (앞에서부터 채우면 실제 각 줄이 같거나 더 뒤에서 끝난다). 두 줄 이상이면 줄 폭은 maxLineWidth로 잡는다(실제 줄은 그 이하) */
export function nameLines(name: string, fontSize: number, maxLineWidth: number): number[] {
  const space = textEm(" ") * fontSize;
  let lines = 1;
  let line = 0;
  for (const word of name.trim().split(/\s+/)) {
    const w = textEm(word) * fontSize;
    const add = line === 0 ? w : space + w;
    if (line + add <= maxLineWidth) {
      line += add;
      continue;
    }
    if (line > 0) lines += 1;
    if (w <= maxLineWidth) {
      line = w;
      continue;
    }
    line = 0;
    for (const ch of word) {
      const c = textEm(ch) * fontSize;
      if (line > 0 && line + c > maxLineWidth) {
        lines += 1;
        line = 0;
      }
      line += c;
    }
  }
  if (lines === 1) return [line];
  return Array.from({ length: lines }, () => maxLineWidth);
}

/** 주어진 글자 크기에서 링 지름(하한 적용, 상한은 보지 않음). 이름 목록은 링 가운데에 세로로 쌓인다 */
function diameterAt(names: readonly string[], spec: NamesRingSpec, fontSize: number): number {
  const lineH = fontSize * spec.lineHeight;
  const lines = names.map((n) => nameLines(n, fontSize, spec.maxLineWidth));
  const total = lines.reduce((h, l) => h + l.length * lineH, 0) + spec.gap * Math.max(0, names.length - 1);
  let y = -total / 2;
  let reach = 0;
  for (const name of lines) {
    for (const w of name) {
      // 줄 상자의 위·아래 모서리 중 가운데에서 먼 쪽
      const far = Math.max(Math.abs(y), Math.abs(y + lineH));
      reach = Math.max(reach, Math.hypot(w / 2, far));
      y += lineH;
    }
    y += spec.gap;
  }
  return Math.max(spec.min, Math.ceil(2 * (reach + spec.pad)));
}

export interface NamesRing {
  /** 링 지름(px). 가장 작은 글자에서도 max를 넘으면 그 값 그대로 */
  diameter: number;
  fontSize: number;
  /** diameter ≤ max. false면 링 안에 들지 않으니 링 없이 이름만 쌓는다(링을 자르면 이름이 링 밖으로 나간다) */
  fits: boolean;
}

/** 공동 넷 이상 이름 목록의 링 지름과 글자 크기 */
export function namesRing(names: readonly string[], spec: NamesRingSpec): NamesRing {
  let fontSize = spec.fontSize;
  let diameter = diameterAt(names, spec, fontSize);
  while (diameter > spec.max && fontSize > spec.minFontSize) {
    fontSize -= 1;
    diameter = diameterAt(names, spec, fontSize);
  }
  return { diameter, fontSize, fits: diameter <= spec.max };
}

/** 링을 뺄 화면. 넓은 화면·모바일 중 링에 들지 않는 쪽(둘 다 들면 null) */
export function unringedScreens(wide: NamesRing, compact: NamesRing): "wide" | "compact" | "both" | null {
  if (wide.fits) return compact.fits ? null : "compact";
  return compact.fits ? "wide" : "both";
}
