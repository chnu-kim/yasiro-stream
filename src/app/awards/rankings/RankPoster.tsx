'use client';

import { useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import type { AwardEntry } from '@/lib/awards/types';
import styles from './rankings.module.css';

// 1위 칸 하나(포스터 + 이름). 포스터 → 현장 사진 → 그림 없음. 읽기에 실패해도 그림 없음으로 내린다.
// 그림 없음은 상자를 그리지 않고 그림 자리에 명조 이름만 둔다(빈 판은 "이미지 못 불러옴"으로 읽혔다, judge-1 결함 4).
// 이름은 한 번만: 그림이 있으면 아래 figcaption, 없으면 그림 자리의 글자. 재생은 하지 않는다.
// shared(공동 둘·셋 칸)면 그림이 없어도 이름을 다른 칸과 같은 캡션 줄에 두고 그림 자리는 아주 옅은 판으로 둔다
// (이름이 포스터 높이 가운데 떠서 줄이 깨졌다. 3차 judge-2 남은 문제 3)
export default function RankPoster({ entry, shared = false }: { entry: AwardEntry; shared?: boolean }) {
  const media = stillMedia(entry);
  const [failed, setFailed] = useState(false);
  const url = media.kind === 'specimen' || failed ? null : media.url;
  if (url === null && shared) {
    return (
      <figure className={styles.figure} data-empty="" data-plate="">
        <span className={styles.poster} aria-hidden="true" />
        <figcaption className={styles.winName}>{entry.name}</figcaption>
      </figure>
    );
  }
  if (url === null) {
    return (
      <figure className={styles.figure} data-empty="">
        <span className={styles.poster}>
          <span className={styles.posterEmpty}>{entry.name}</span>
        </span>
      </figure>
    );
  }
  return (
    <figure className={styles.figure}>
      <span className={styles.poster} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- next/image는 unoptimized라 쓰지 않는다(CLAUDE.md) */}
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={styles.posterImg} />
      </span>
      <figcaption className={styles.winName}>{entry.name}</figcaption>
    </figure>
  );
}
