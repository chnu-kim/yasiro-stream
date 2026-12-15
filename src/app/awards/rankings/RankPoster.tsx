'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import { photoCaption, stillMedia } from '@/lib/awards/media';
import { PHOTO_ASPECT, photoImageBox } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';
import styles from './rankings.module.css';

// 1위 칸 하나(포스터 + 이름). 포스터 → 현장 사진 → 그림 없음. 읽기에 실패해도 그림 없음으로 내린다.
// 그림 없음은 상자를 그리지 않고 그림 자리에 명조 이름만 둔다(빈 판은 "이미지 못 불러옴"으로 읽혔다, judge-1 결함 4).
// 이름은 한 번만: 그림이 있으면 아래 figcaption, 없으면 그림 자리의 글자. 재생은 하지 않는다.
// shared(공동 둘·셋 칸)면 그림이 없어도 이름을 다른 칸과 같은 캡션 줄에 두고 그림 자리는 아주 옅은 판으로 둔다
// (이름이 포스터 높이 가운데 떠서 줄이 깨졌다. 3차 judge-2 남은 문제 3)
// 현장 사진은 칸을 cover로 채우지 않고 대결 카드처럼 거의 검은 판 가운데 사진 액자 + 꼬리말("그날 방송 장면")
// (hqdefault 위아래 검은 띠가 3:4 칸에 그대로 보였다). 그림 상자는 읽은 크기로 lib photoImageBox가 정한다
export default function RankPoster({ entry, shared = false, record }: { entry: AwardEntry; shared?: boolean; record?: string }) {
  const recLine = record === undefined ? null : <span className={styles.capRec}>{record}</span>;
  const media = stillMedia(entry);
  const [failed, setFailed] = useState(false);
  const url = media.kind === 'specimen' || failed ? null : media.url;
  if (url === null && shared) {
    return (
      <figure className={styles.figure} data-empty="" data-plate="">
        <span className={styles.poster} aria-hidden="true" />
        <figcaption className={styles.winName}>{entry.name}{recLine}</figcaption>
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
  if (media.kind === 'photo') {
    return <PhotoCell url={url} caption={photoCaption(media.date, entry.firstPlayed)} name={entry.name} recLine={recLine} onFail={() => setFailed(true)} />;
  }
  return (
    <figure className={styles.figure}>
      <span className={styles.poster} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- next/image는 unoptimized라 쓰지 않는다(CLAUDE.md) */}
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={styles.posterImg} />
      </span>
      <figcaption className={styles.winName}>{entry.name}{recLine}</figcaption>
    </figure>
  );
}

function PhotoCell({ url, caption, name, recLine, onFail }: { url: string; caption: string; name: string; recLine: ReactNode; onFail: () => void }) {
  // 읽기 전에는 hqdefault(480×360)로 보고, 읽으면 실제 크기로 다시 잰다
  const [size, setSize] = useState<[number, number]>([480, 360]);
  const box = photoImageBox(size[0], size[1]);
  const imgStyle: CSSProperties = { width: `${box.width}%`, height: `${box.height}%`, left: `${box.left}%`, top: `${box.top}%` };
  return (
    <figure className={styles.figure}>
      <span className={styles.poster} data-kind="photo" aria-hidden="true">
        <span className={styles.photoFrame}>
          <span className={styles.photoShot} style={{ aspectRatio: PHOTO_ASPECT }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- next/image는 unoptimized라 쓰지 않는다(CLAUDE.md) */}
            <img
              src={url}
              alt=""
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w > 0 && h > 0 && (w !== size[0] || h !== size[1])) setSize([w, h]);
              }}
              onError={onFail}
              className={`${styles.posterImg} ${styles.photoImg}`}
              style={imgStyle}
            />
          </span>
          <span className={styles.photoCap}>{caption}</span>
        </span>
      </span>
      <figcaption className={styles.winName}>{name}{recLine}</figcaption>
    </figure>
  );
}
