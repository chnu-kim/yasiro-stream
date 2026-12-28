import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { loadAwardsPicksPage, type AwardsPicksPageResult } from '@/lib/awards/api';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { getAwardsDeps } from '../../api/awards/_deps';
import PicksShow from './PicksShow';
import styles from '../page.module.css';

// 선정 부문 발표(방송 기록으로 정한 부문). /awards와 같은 게이트(관리자 전용, noindex, Nav·sitemap 미등록)
export const metadata: Metadata = {
  title: PAGE_TITLE,
  robots: { index: false, follow: false },
};

// 권한이 없거나 D1을 못 읽으면(award_picks 0015·award_pick_means 0017 미적용 포함) 404. notFound()는 try 밖에서 부른다
export default async function AwardsPicksPage() {
  let result: AwardsPicksPageResult;
  try {
    result = await loadAwardsPicksPage(await getAwardsDeps(), (await headers()).get('cookie'));
  } catch {
    result = { kind: 'error' };
  }
  if (result.kind !== 'ok') notFound();

  return (
    // data-ceremony: nav를 무대 위에 투명하게 띄운다. data-hide-footer: 푸터를 그리지 않는다
    <div className={styles.page} data-stage="gala" data-ceremony="" data-hide-footer="">
      <PicksShow sections={result.sections} entries={result.entries} />
    </div>
  );
}
