'use client';

import { useState, type CSSProperties } from 'react';
import { photoCaption, stillChain } from '@/lib/awards/media';
import type { AwardEntry } from '@/lib/awards/types';
import { useBrightness } from './artBrightness';
import styles from './awards.module.css';

// 어워즈 대결 카드의 그림(무대판). /games Poster는 건드리지 않는 어워즈 전용 변형이다(3차 시안, 2차 리포트 P1-2).
// 포스터 → 현장 사진 → 그림 없음(stillChain). 읽기에 실패하면 다음 것으로 내려간다.
// - 그림(포스터·사진)은 원본 휘도로 밝기 상한을 건다(--lift, lib/awards/brightness 원칙 11). 밝은 원색 포스터만 낮아진다.
// - 현장 사진: 거의 검은 면 위 세로 가운데에 16:9 한 장(액자) + 바로 아래 꼬리말. 흐린 채움은 쓰지 않는다(진흙처럼 보였다, 3차 v1 심사 1).
//   사진 위 + 아래 빈 면에 명조 이름(비교안 다)은 이름이 세 번(썸네일 글자·카드 안·카드 아래) 나와 버렸다.
// - 그림 없음: 검은 면 위 명조 이름 한 줄(b2). 링·점·바닥 빛은 쓰지 않는다(VS 링과 링이 둘이 됐다).
// 장식이라 통째로 aria-hidden(부모 .cardCover). 미리 푼 그림(MatchScreen 미리 읽기)과 같은 주소·referrerPolicy를 쓴다.
export default function AwardArt({ entry }: { entry: AwardEntry }) {
  const chain = stillChain(entry);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const media = chain.find((m) => m.kind === 'specimen' || !failed.has(m.url))!;
  const fail = (url: string) => setFailed((prev) => new Set(prev).add(url));
  const lift = useBrightness(media.kind === 'specimen' ? null : media.url);
  const liftStyle = { ['--lift' as string]: lift } as CSSProperties;

  if (media.kind === 'poster') {
    return (
      <span className={styles.art} style={liftStyle}>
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
      <span className={styles.art} data-kind="photo" style={liftStyle}>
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
        <span className={styles.artCap}>{photoCaption(media.date, entry.firstPlayed)}</span>
      </span>
    );
  }
  return (
    <span className={styles.art} data-kind="none">
      <span className={styles.artTitle}>{entry.name}</span>
    </span>
  );
}
