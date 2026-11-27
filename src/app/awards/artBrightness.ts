'use client';

import { useEffect, useState } from 'react';
import { artBrightness, LIFT_UNKNOWN, lumaStats } from '@/lib/awards/brightness';
import { stageTextureUrl } from '@/lib/awards/orbit';

// 대결 카드 그림의 밝기 상한을 브라우저에서 잰다(규칙은 lib/awards/brightness).
// 화소를 읽으려면 CORS가 열린 주소가 필요하다: 치지직 포스터는 같은 출처 중계, 유튜브·Steam은 그대로(orbit stageTextureUrl).
// 같은 주소는 한 번만 잰다(페이지 수명 동안 캐시). 실패하면 1(낮추지 않음)로 둔다.

const SAMPLE_W = 36;
const SAMPLE_H = 48;
const done = new Map<string, number>();
const pending = new Map<string, Promise<number>>();

function measure(url: string): Promise<number> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE_W;
        canvas.height = SAMPLE_H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx === null) return resolve(1);
        ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
        resolve(artBrightness(lumaStats(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data)));
      } catch {
        resolve(1);
      }
    };
    img.onerror = () => resolve(1);
    img.src = stageTextureUrl(url);
  });
}

/** 그림 주소의 밝기(0.68~1). 다음 판 미리 읽기(MatchScreen)도 이것을 불러 둔다 */
export function measureBrightness(url: string): Promise<number> {
  const known = done.get(url);
  if (known !== undefined) return Promise.resolve(known);
  let p = pending.get(url);
  if (p === undefined) {
    p = measure(url).then((v) => {
      done.set(url, v);
      pending.delete(url);
      return v;
    });
    pending.set(url, p);
  }
  return p;
}

/** 카드가 쓸 밝기. 이미 쟀으면 첫 그림부터 그 값, 아니면 재는 동안 LIFT_UNKNOWN(어둡게 시작해 밝아진다) */
export function useBrightness(url: string | null): number {
  const [measured, setMeasured] = useState<{ url: string; v: number } | null>(null);
  useEffect(() => {
    if (url === null || done.has(url)) return;
    let live = true;
    void measureBrightness(url).then((v) => {
      if (live) setMeasured({ url, v });
    });
    return () => {
      live = false;
    };
  }, [url]);
  if (url === null) return 1;
  return done.get(url) ?? (measured?.url === url ? measured.v : LIFT_UNKNOWN);
}
