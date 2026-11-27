'use client';

import { useState } from 'react';
import { photoDateLabel, stillChain } from '@/lib/awards/media';
import type { AwardEntry } from '@/lib/awards/types';
import styles from './awards.module.css';

// 어워즈 대결 카드의 그림(무대판). /games Poster는 건드리지 않는 어워즈 전용 변형이다(3차 시안, 2차 리포트 P1-2).
// 포스터 → 현장 사진 → 그림 없음(stillChain). 읽기에 실패하면 다음 것으로 내려간다.
// - 현장 사진: 기울이지 않고 위에 폭 가득(16:9, hqdefault 위아래 띠는 cover로 잘림), 아래는 같은 사진을 아주 어둡게 흐려 채운다.
// - 그림 없음: 검은 면 + 위에서 떨어지는 옅은 빛 + 작은 링(안에 한 점). 이름은 카드 아래에 한 번만 있고 SPECIMEN 쪽지는 없다.
// 장식이라 통째로 aria-hidden(부모 .cardCover). 미리 푼 그림(MatchScreen 미리 읽기)과 같은 주소·referrerPolicy를 쓴다.
export default function AwardArt({ entry }: { entry: AwardEntry }) {
  const chain = stillChain(entry);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const media = chain.find((m) => m.kind === 'specimen' || !failed.has(m.url))!;
  const fail = (url: string) => setFailed((prev) => new Set(prev).add(url));

  if (media.kind === 'poster') {
    return (
      <span className={styles.art}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/image는 unoptimized라 쓰지 않는다(CLAUDE.md) */}
        <img
          key={media.url}
          src={media.url}
          alt=""
          width={300}
          height={400}
          decoding="async"
          referrerPolicy="no-referrer"
          className={styles.artImg}
          onError={() => fail(media.url)}
        />
      </span>
    );
  }
  if (media.kind === 'photo') {
    return (
      <span className={styles.art} data-kind="photo">
        {/* eslint-disable-next-line @next/next/no-img-element -- 아래 채움: 같은 사진을 아주 어둡게 */}
        <img src={media.url} alt="" decoding="async" referrerPolicy="no-referrer" className={styles.artFill} />
        <span className={styles.artShot}>
          {/* eslint-disable-next-line @next/next/no-img-element -- 사진 본판 */}
          <img
            key={media.url}
            src={media.url}
            alt=""
            width={480}
            height={360}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => fail(media.url)}
          />
        </span>
        <span className={styles.artCap}>그날 방송 장면 · {photoDateLabel(media.date)}</span>
      </span>
    );
  }
  return (
    <span className={styles.art} data-kind="none">
      <span className={styles.artRing} />
    </span>
  );
}
