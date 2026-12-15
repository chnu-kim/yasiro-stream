import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { loadAwardsPage, loadAwardsRankingsPage, type AwardsRankingsPageResult } from '@/lib/awards/api';
import { parseDivisionQuery } from '@/lib/awards/entries';
import { RANKINGS_PAGE_TITLE } from '@/lib/awards/labels';
import { boardIds, championBoard } from '@/lib/awards/rankings';
import { getAwardsDeps } from '../../api/awards/_deps';
import { fixtureRows, parseFixture } from './_proto';
import RankingsView from './RankingsView';
import styles from './rankings.module.css';

// /awards와 같은 게이트(관리자 전용, noindex, Nav·sitemap 미등록). pageMetadata는 canonical·og:url을 만들어 쓰지 않는다.
export const metadata: Metadata = {
  title: RANKINGS_PAGE_TITLE,
  robots: { index: false, follow: false },
};

// 권한이 없거나 게임을 못 읽으면 404. 순위만 못 읽으면 페이지는 열고 실패 문구를 보인다. notFound()는 try 밖에서 부른다.
export default async function AwardsRankingsPage({ searchParams }: PageProps<'/awards/rankings'>) {
  const query = await searchParams;
  const division = parseDivisionQuery(query.division);
  const cookie = (await headers()).get('cookie');
  // TEMP(시안): ?fx= 가짜 집계, ?proto=a|b 시안
  const fx = parseFixture(query.fx);
  const proto = query.proto === 'a' || query.proto === 'b' ? query.proto : null;
  let result: AwardsRankingsPageResult;
  try {
    if (fx !== null) {
      const page = await loadAwardsPage(await getAwardsDeps(), cookie);
      if (page.kind !== 'ok') {
        result = page;
      } else {
        const { runs, rows } = fixtureRows(fx, page.entries);
        const names = new Map(page.entries.map((e) => [e.id, e.name]));
        const board = championBoard(rows, (id) => names.get(id));
        const ranked = new Set(boardIds(board));
        const rankings = { runs, minMatches: 10, byChampionships: [], byWinRate: [] };
        result = { kind: 'ok', division, rankings, board, entries: page.entries.filter((e) => ranked.has(e.id)) };
      }
    } else {
      result = await loadAwardsRankingsPage(await getAwardsDeps(), cookie, division);
    }
  } catch {
    result = { kind: 'error' };
  }
  if (result.kind !== 'ok') notFound();

  return (
    // data-ceremony: nav를 의식 화면(입장·결과)처럼 무대 위에 투명하게 띄운다. nav 흐림(data-nav-quiet)은 awards/layout.tsx가 맡는다.
    // data-hide-footer: 사이트 푸터를 그리지 않는다
    <div className={styles.page} data-stage="gala" data-ceremony="" data-hide-footer="" data-proto={proto ?? undefined}>
      <RankingsView division={result.division} runs={result.rankings?.runs ?? null} board={result.board} entries={result.entries} proto={proto} />
    </div>
  );
}
