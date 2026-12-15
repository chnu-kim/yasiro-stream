import Link from 'next/link';
import { championshipsText, emptyRankingText, RANKINGS_FAILURE_TEXT, rankText, recordText, runsSummaryText } from '@/lib/awards/client';
import { DIVISIONS, DIVISION_LABEL, rankingsHref } from '@/lib/awards/entries';
import { RANKINGS_PAGE_TITLE } from '@/lib/awards/labels';
import type { CSSProperties } from 'react';
import { NAMES_RING_COMPACT, NAMES_RING_WIDE, namesRing, unringedScreens, winnerLayout, type ChampionBoard, type RankGroup } from '@/lib/awards/rankings';
import type { AwardEntry, Division } from '@/lib/awards/types';
import OnceList from './OnceList';
import RankPoster from './RankPoster';
import styles from './rankings.module.css';

// 집계 순위(서버 렌더, 3차 시안). 화면은 우승 횟수 하나만: 1위 포스터 → 2위 이하 표 → 우승 1회 이름 단락(길면 접힘, OnceList).
// 승률 목록은 API(GET /api/awards/rankings)에 남기고 여기서는 쓰지 않는다. 순서 규칙은 lib/awards/rankings.ts championBoard.
// 부문 전환은 ?division= 링크라 새로고침·공유해도 같은 부문이 열린다.
// board null = 순위를 읽지 못함(0013 미적용 등). 다시 읽으려면 페이지를 새로 연다.
export default function RankingsView({
  division,
  runs,
  board,
  entries,
  proto = null,
}: {
  division: Division;
  runs: number | null;
  board: ChampionBoard | null;
  entries: readonly AwardEntry[];
  /** TEMP(시안): a = 빼기, b = 결과 문법 */
  proto?: 'a' | 'b' | null;
}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  // entries에 없는 게임(순위를 읽은 뒤 숨긴 게임 등)은 그리지 않는다
  const known = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const groups = (board?.groups ?? []).map((group) => ({ group, games: known(group.ids) })).filter((g) => g.games.length > 0);
  const first = groups[0]?.group.rank === 1 ? groups[0] : null;
  const rest = first === null ? groups : groups.slice(1);
  const once = known(board?.once ?? []);
  const records = board?.records ?? {};
  const rec = (id: string) => (records[id] === undefined ? '' : recordText(records[id].wins, records[id].losses));

  return (
    <div className={styles.inner} data-short={groups.length + once.length <= 8 || undefined}>
      <header>
        <h1 className={styles.title}>{RANKINGS_PAGE_TITLE}</h1>
        {runs !== null && <p className={styles.meta}>{runsSummaryText(runs)}</p>}
        <nav aria-label="부문">
          <ul className={styles.tabs}>
            {DIVISIONS.map((d) => (
              <li key={d}>
                <Link
                  href={rankingsHref(d)}
                  replace
                  scroll={false}
                  aria-current={d === division ? 'page' : undefined}
                  className={styles.tab}
                >
                  {DIVISION_LABEL[d]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {board === null ? (
        <p role="alert" className={styles.note}>
          {RANKINGS_FAILURE_TEXT}
        </p>
      ) : groups.length === 0 && once.length === 0 ? (
        <p className={styles.note}>{emptyRankingText(runs ?? 0, 'championships')}</p>
      ) : (
        <>
          {first !== null && <Winner group={first.group} games={first.games} rec={rec} />}
          {rest.length > 0 && (
            <ol className={styles.table} aria-label="우승 횟수">
              {rest.flatMap(({ group, games }) =>
                games.map((e, i) => (
                  <li key={e.id} className={styles.row} data-cont={(proto !== null && i > 0) || undefined}>
                    <RankCell group={group} />
                    <span className={styles.name}>{e.name}</span>
                    <span className={styles.wins}>
                      {championshipsText(group.championships)}
                      <span className={styles.rec}> · {rec(e.id)}</span>
                    </span>
                  </li>
                )),
              )}
            </ol>
          )}
          {/* 클라이언트로는 id·이름만 넘긴다 */}
          {once.length > 0 && <OnceList names={once.map((e) => ({ id: e.id, name: e.name }))} />}
        </>
      )}

      <div>
        <Link href="/awards" className={styles.back}>
          <span aria-hidden="true">←</span>
          어워즈로 돌아가기
        </Link>
      </div>
    </div>
  );
}

/** 1위 묶음. 모양은 lib/awards/rankings.ts winnerLayout:
 *  - solo: 포스터 한 장 + 금 링(포스터 대각선보다 크게, 모서리까지 감싼다) + 빛 웅덩이. 이름 → "1위 · 우승 N"
 *  - posters(공동 둘·셋): 묶음 라벨 "공동 1위 · 우승 N"을 포스터 줄 위에 한 번, 각 포스터 아래는 이름만. 링 없음
 *  - names(공동 넷 이상): 포스터 없이 라벨 아래 명조 이름 목록을 금 링 하나로 두른다(단독과 같은 말투, 4차 결정 4-4).
 *    링 지름·글자 크기는 이름 수·길이로 정한다(lib namesRing, 데스크톱·모바일 따로)
 *  그림이 없는 칸: 단독은 상자 없이 그림 자리에 이름 글자만, 공동은 아주 옅은 판 + 캡션 줄 이름(RankPoster) */
function Winner({ group, games, rec }: { group: RankGroup; games: readonly AwardEntry[]; rec: (id: string) => string }) {
  const layout = winnerLayout(games.length);
  const label = rankText(1, layout !== 'solo');
  const line = (
    <p className={styles.winLine} data-place={layout === 'solo' ? 'below' : 'above'}>
      <strong>{label}</strong> · {championshipsText(group.championships)}
      {layout === 'solo' && <span className={styles.rec}> · {rec(games[0].id)}</span>}
    </p>
  );
  return (
    <section className={styles.win} data-layout={layout} aria-label={label}>
      {layout !== 'solo' && line}
      {layout === 'names' ? (
        <ul className={styles.coNames} {...namesRingProps(games.map((e) => e.name))}>
          {games.map((e) => (
            <li key={e.id}>
              {e.name}
              <span className={styles.coRec}>{rec(e.id)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.stage} data-layout={layout} data-count={games.length}>
          {games.map((e) => (
            <RankPoster key={e.id} entry={e} shared={layout === 'posters'} record={layout === 'posters' ? rec(e.id) : undefined} />
          ))}
        </div>
      )}
      {layout === 'solo' && line}
    </section>
  );
}

/** 이름 링 치수(CSS 변수). 넓은 화면 --ring-d·--names-*, 모바일 --ring-dm·--names-*-m.
 *  가장 작은 글자에서도 링에 들지 않으면 그 화면에서는 링 없이 이름만 쌓는다(data-unringed="wide|compact|both") */
function namesRingProps(names: readonly string[]): { style: CSSProperties; 'data-unringed'?: string } {
  const wide = namesRing(names, NAMES_RING_WIDE);
  const compact = namesRing(names, NAMES_RING_COMPACT);
  const style = {
    '--ring-d': `${wide.diameter}px`,
    '--names-fs': `${wide.fontSize}px`,
    '--names-w': `${NAMES_RING_WIDE.maxLineWidth}px`,
    '--names-gap': `${NAMES_RING_WIDE.gap}px`,
    '--ring-dm': `${compact.diameter}px`,
    '--names-fs-m': `${compact.fontSize}px`,
    '--names-w-m': `${NAMES_RING_COMPACT.maxLineWidth}px`,
    '--names-gap-m': `${NAMES_RING_COMPACT.gap}px`,
  } as CSSProperties;
  const unringed = unringedScreens(wide, compact);
  return unringed === null ? { style } : { style, 'data-unringed': unringed };
}

/** "공동 2위"는 "공동"만 흐리게. 낭독기에는 글자 그대로 읽힌다 */
function RankCell({ group }: { group: RankGroup }) {
  const shared = group.ids.length > 1;
  return (
    <span className={styles.rank}>
      {shared && <span className={styles.co}>공동 </span>}
      {group.rank}위
    </span>
  );
}
