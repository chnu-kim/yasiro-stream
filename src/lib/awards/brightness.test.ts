import { describe, expect, it } from "vitest";
import { artBrightness, COMPACT_HERO_TARGETS, LIFT_MIN, LIFT_UNKNOWN, lumaStats } from "./brightness.ts";

const px = (...rgba: number[][]) => rgba.flat();

describe("lumaStats", () => {
  it("Rec.709 휘도 평균과 상위 10% 평균", () => {
    // 휘도 0 아홉 개 + 255 하나 → 평균 25.5, 상위 10%(1개) 255
    const data = px(...Array.from({ length: 9 }, () => [0, 0, 0, 255]), [255, 255, 255, 255]);
    const s = lumaStats(data)!;
    expect(s.mean).toBeCloseTo(25.5, 6);
    expect(s.top).toBeCloseTo(255, 6);
  });
  it("채널 계수: 순수 초록은 0.7152", () => {
    expect(lumaStats(px([0, 100, 0, 255]))!.mean).toBeCloseTo(71.52, 6);
  });
  it("투명한 화소는 뺀다", () => {
    expect(lumaStats(px([255, 255, 255, 0], [10, 10, 10, 255]))).toEqual({ mean: expect.closeTo(10, 6), top: expect.closeTo(10, 6) });
  });
  it("화소가 없으면 null(빈 배열·모두 투명·끝이 잘린 배열)", () => {
    expect(lumaStats([])).toBeNull();
    expect(lumaStats(px([1, 2, 3, 0]))).toBeNull();
    expect(lumaStats([255, 255, 255])).toBeNull();
  });
  it("화소가 열 개 미만이어도 상위 칸은 최소 하나", () => {
    const s = lumaStats(px([0, 0, 0, 255], [200, 200, 200, 255]))!;
    expect(s.top).toBeCloseTo(200, 6);
  });
});

describe("artBrightness", () => {
  it("어두운 그림은 1(올리지 않는다)", () => {
    expect(artBrightness({ mean: 40, top: 120 })).toBe(1);
  });
  it("평균이 밝으면 64/mean", () => {
    expect(artBrightness({ mean: 80, top: 150 })).toBe(0.8);
  });
  it("상위 10%가 밝으면 180/top", () => {
    expect(artBrightness({ mean: 50, top: 225 })).toBe(0.8);
  });
  it("아주 밝으면 하한 0.75", () => {
    expect(LIFT_MIN).toBe(0.75);
    expect(artBrightness({ mean: 200, top: 255 })).toBe(LIFT_MIN);
  });
  it("0 휘도(검은 그림)는 1", () => {
    expect(artBrightness({ mean: 0, top: 0 })).toBe(1);
  });
  it("못 쟀으면 LIFT_UNKNOWN", () => {
    expect(artBrightness(null)).toBe(LIFT_UNKNOWN);
  });
  it("모바일 결과 무대 목표: 더 낮게, 하한 0.5", () => {
    expect(artBrightness({ mean: 60, top: 150 }, COMPACT_HERO_TARGETS)).toBe(0.8);
    expect(artBrightness({ mean: 200, top: 255 }, COMPACT_HERO_TARGETS)).toBe(0.5);
    expect(artBrightness(null, COMPACT_HERO_TARGETS)).toBe(0.5);
    expect(artBrightness({ mean: 40, top: 100 }, COMPACT_HERO_TARGETS)).toBe(1);
  });
});
