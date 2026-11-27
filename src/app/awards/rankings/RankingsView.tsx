import Link from 'next/link';
import { championshipsText, emptyRankingText, ONCE_LABEL, RANKINGS_FAILURE_TEXT, rankText, runsSummaryText } from '@/lib/awards/client';
import { DIVISIONS, DIVISION_LABEL, rankingsHref } from '@/lib/awards/entries';
import { RANKINGS_PAGE_TITLE } from '@/lib/awards/labels';
import type { ChampionBoard, RankGroup } from '@/lib/awards/rankings';
import type { AwardEntry, Division } from '@/lib/awards/types';
import RankPoster from './RankPoster';
import styles from './rankings.module.css';

// 집계 순위(서버 렌더, 3차 시안). 화면은 우승 횟수 하나만: 1위 포스터 → 2위 이하 표 → 우승 1회 이름 단락.
// 승률 목록은 API(GET /api/awards/rankings)에 남기고 여기서는 쓰지 않는다. 순서 규칙은 lib/awards/rankings.ts championBoard.
// 부문 전환은 ?division= 링크라 새로고침·공유해도 같은 부문이 열린다.
// board null = 순위를 읽지 못함(0013 미적용 등). 다시 읽으려면 페이지를 새로 연다.
export default function RankingsView({
  division,
  runs,
  board,
  entries,
}: {
  division: Division;
  runs: number | null;
  board: ChampionBoard | null;
  entries: readonly AwardEntry[];
}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  // entries에 없는 게임(순위를 읽은 뒤 숨긴 게임 등)은 그리지 않는다
  const known = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const groups = (board?.groups ?? []).map((group) => ({ group, games: known(group.ids) })).filter((g) => g.games.length > 0);
  const first = groups[0]?.group.rank === 1 ? groups[0] : null;
  const rest = first === null ? groups : groups.slice(1);
  const once = known(board?.once ?? []);

  return (
    <div className={styles.inner}>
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
          {first !== null && <Winner group={first.group} games={first.games} />}
          {rest.length > 0 && (
            <ol className={styles.table} aria-label="우승 횟수">
              {rest.flatMap(({ group, games }) =>
                games.map((e) => (
                  <li key={e.id} className={styles.row}>
                    <RankCell group={group} />
                    <span className={styles.name}>{e.name}</span>
                    <span className={styles.wins}>{championshipsText(group.championships)}</span>
                  </li>
                )),
              )}
            </ol>
          )}
          {once.length > 0 && (
            <section className={styles.ones} aria-labelledby="rank-once">
              <h2 id="rank-once" className={styles.onesLabel}>
                {ONCE_LABEL}
              </h2>
              <ul className={styles.names}>
                {once.map((e) => (
                  <li key={e.id}>{e.name}</li>
                ))}
              </ul>
            </section>
          )}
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

/** 1위(단독 또는 공동). 이름은 포스터 아래 한 번, 그 아래 "1위 · 우승 N"(공동이면 "공동 1위 · 우승 N") 한 줄.
 *  금 링은 단독일 때만(data-solo), 빛 웅덩이는 늘 */
function Winner({ group, games }: { group: RankGroup; games: readonly AwardEntry[] }) {
  const shared = games.length > 1;
  return (
    <section className={styles.win} aria-label={rankText(1, shared)}>
      <div className={styles.stage} data-count={games.length > 3 ? 'many' : games.length} data-solo={shared ? undefined : ''}>
        {games.map((e) => (
          <figure key={e.id} className={styles.figure}>
            <RankPoster entry={e} />
            <figcaption className={styles.winName}>{e.name}</figcaption>
          </figure>
        ))}
      </div>
      <p className={styles.winLine}>
        <strong>{rankText(1, shared)}</strong> · {championshipsText(group.championships)}
      </p>
    </section>
  );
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
