// 오프닝 4차 키트 실험 페이지(proto/opening4-kit 브랜치 전용, 머지하지 않는다). /awards와 같은 관리자 게이트.
//   /awards/lab?t=3.2           데모 오프닝의 t초 정지 프레임
//   /awards/lab?shot=wide       확인용 고정 구도(statue-<id>, wide, macro1, macro2, posters, posters-floating …)
//   /awards/lab?q=mobile        모바일 품질(compact) 강제
// window.__lab: renderAt(t) · shot(name) · fps(초) · play()
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { loadAwardsPage, type AwardsPageResult } from '@/lib/awards/api';
import { getAwardsDeps } from '../../api/awards/_deps';
import LabClient from './LabClient';

export const metadata: Metadata = { title: '오프닝 키트 실험', robots: { index: false, follow: false } };

export default async function LabPage() {
  let result: AwardsPageResult;
  try {
    result = await loadAwardsPage(await getAwardsDeps(), (await headers()).get('cookie'));
  } catch {
    result = { kind: 'error' };
  }
  if (result.kind !== 'ok') notFound();
  return <LabClient entries={result.entries} />;
}
