// 대결 카드 그림의 밝기 상한(순수). 2차 리포트 원칙 11 "그림 처리 규칙은 상대값이 아니라 데이터로":
// 그림마다 원본 휘도를 재서 밝은 그림(원색 포스터, 흰 글자 썸네일)만 낮춘다. 손으로 맞춘 표는 쓰지 않는다.
// 화면(src/app/awards/artBrightness.ts)이 그림을 작은 canvas에 그려 RGBA를 읽고 이 함수들로 값을 정한다.

/** 그림 휘도 요약. Rec.709 계수의 감마 휘도(0~255) 평균과 가장 밝은 10%의 평균 */
export interface LumaStats {
  mean: number;
  top: number;
}

/** 밝기 하한(아주 밝은 그림도 이 아래로는 내리지 않는다) */
export const LIFT_MIN = 0.68;
/** 평균 휘도 목표(이보다 밝으면 비율만큼 낮춘다) */
export const MEAN_TARGET = 64;
/** 상위 10% 휘도 목표(흰 글자·하늘 같은 큰 밝은 면) */
export const TOP_TARGET = 180;
/** 아직 재지 못한 그림의 밝기. 재고 나서 밝아지는 쪽이 어두워지는 쪽보다 덜 눈에 띈다 */
export const LIFT_UNKNOWN = LIFT_MIN;

/** RGBA 바이트 배열(canvas getImageData().data) → 휘도 요약. 투명한 화소는 뺀다. 화소가 없으면 null */
export function lumaStats(rgba: ArrayLike<number>): LumaStats | null {
  const ys: number[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    ys.push(0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]);
  }
  if (ys.length === 0) return null;
  ys.sort((x, y) => x - y);
  const topFrom = Math.min(ys.length - 1, Math.floor(ys.length * 0.9));
  let sum = 0;
  let topSum = 0;
  for (let i = 0; i < ys.length; i++) {
    sum += ys[i];
    if (i >= topFrom) topSum += ys[i];
  }
  return { mean: sum / ys.length, top: topSum / (ys.length - topFrom) };
}

/** 그림에 곱할 밝기: clamp(min(64/mean, 180/top), 0.68, 1). 어두운 그림은 1(올리지 않는다), 못 쟀으면 LIFT_UNKNOWN */
export function artBrightness(stats: LumaStats | null): number {
  if (stats === null) return LIFT_UNKNOWN;
  const byMean = stats.mean > 0 ? MEAN_TARGET / stats.mean : 1;
  const byTop = stats.top > 0 ? TOP_TARGET / stats.top : 1;
  const v = Math.min(byMean, byTop);
  return Math.round(Math.min(1, Math.max(LIFT_MIN, v)) * 1000) / 1000;
}
