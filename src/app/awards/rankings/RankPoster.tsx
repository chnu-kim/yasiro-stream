'use client';

import { useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import type { AwardEntry } from '@/lib/awards/types';
import styles from './rankings.module.css';

// 1위 포스터 한 장. 포스터 → 현장 사진 → 그림 없음(빈 판 위 이름). 읽기에 실패해도 그림 없음으로 내린다.
// 재생은 하지 않는다(하이라이트가 있어도 정지 그림). 이름은 아래 figcaption이 말하므로 그림은 aria-hidden
export default function RankPoster({ entry }: { entry: AwardEntry }) {
  const media = stillMedia(entry);
  const [failed, setFailed] = useState(false);
  const url = media.kind === 'specimen' || failed ? null : media.url;
  return (
    <span className={styles.poster} aria-hidden="true">
      {url === null ? (
        <span className={styles.posterEmpty}>{entry.name}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- next/image는 unoptimized라 쓰지 않는다(CLAUDE.md)
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={styles.posterImg} />
      )}
    </span>
  );
}
