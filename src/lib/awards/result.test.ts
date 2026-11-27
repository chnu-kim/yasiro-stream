import { describe, expect, it } from "vitest";
import { MIN_POSTER, POSTER_ASPECT, restRows, resultFrame, TROPHY_SINK, type ResultFrameInput } from "./result.ts";

/** 머리말 양 끝 모서리에서 링까지(링 안쪽으로 떨어진 거리) */
function kickerClearance(input: ResultFrameInput, kicker: number, kickerToPoster: number) {
  const f = resultFrame(input);
  const corner = Math.hypot(input.kickerW / 2, f.posterH / 2 + kickerToPoster + kicker);
  return f.ringR - corner;
}

describe("resultFrame", () => {
  const desk: ResultFrameInput = { width: 1568, height: 764, navH: 64, bodyH: 230, kickerW: 190 };

  it("데스크톱 낮은 화면: 글자 덩어리를 빼고 남는 높이를 포스터가 다 쓴다", () => {
    const f = resultFrame(desk);
    expect(f.compact).toBe(false);
    expect(f.trophyH).toBe(84);
    expect(f.posterW).toBe(Math.round(f.posterH * POSTER_ASPECT));
    expect(f.kickerBottom).toBe(f.posterTop - 18);
    expect(f.bodyTop).toBe(f.posterTop + f.posterH + 24);
    // 아래: 글자 덩어리 + 54px(알림 줄 자리 + 아래 여백) 안에 꼭 맞는다
    expect(Math.abs(f.bodyTop + desk.bodyH + 54 - desk.height)).toBeLessThanOrEqual(1);
    // 위: 트로피 꼭대기가 nav 아래 6px
    const ringTop = f.posterTop + f.posterH / 2 - f.ringR;
    expect(ringTop - f.trophyH * (1 - TROPHY_SINK) - 6).toBeCloseTo(64, 0);
  });

  it("링이 머리말 양 끝을 지나가지 않는다(링 안쪽으로 16px 이상)", () => {
    expect(kickerClearance(desk, 14, 18)).toBeGreaterThanOrEqual(16 - 0.5);
    // 긴 머리말("Best Game of All Time")은 링을 더 키운다
    const wide = resultFrame({ ...desk, kickerW: 260 });
    expect(wide.ringR - wide.posterH / 2).toBeGreaterThan(resultFrame(desk).ringR - resultFrame(desk).posterH / 2);
    expect(kickerClearance({ ...desk, kickerW: 260 }, 14, 18)).toBeGreaterThanOrEqual(16 - 0.5);
  });

  it("머리말이 짧으면 링은 포스터 위 한 줄 + 띄움만큼(16 + 14 + 18)", () => {
    const f = resultFrame({ ...desk, kickerW: 0 });
    expect(f.ringR - f.posterH / 2).toBe(48);
  });

  it("데스크톱 높은 화면: 높이 상한(56%)에 걸리면 남는 높이를 위아래 반씩", () => {
    const input = { width: 1920, height: 1400, navH: 64, bodyH: 230, kickerW: 190 };
    const f = resultFrame(input);
    expect(f.posterH).toBe(Math.round(0.56 * 1400));
    const above = f.posterTop - 64 - (6 + 84 * (1 - TROPHY_SINK) + (f.ringR - f.posterH / 2));
    const below = 1400 - (f.bodyTop + 230 + 54);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1.5);
  });

  it("모바일: 링이 화면 양옆 안에 들어오게 포스터를 줄인다", () => {
    const input = { width: 390, height: 844, navH: 56, bodyH: 280, kickerW: 150 };
    const f = resultFrame(input);
    expect(f.compact).toBe(true);
    expect(f.trophyH).toBe(72);
    expect(f.ringR * 2).toBeLessThanOrEqual(390 - 12 + 1);
    expect(f.kickerBottom).toBe(f.posterTop - 14);
    expect(kickerClearance(input, 12, 14)).toBeGreaterThanOrEqual(12 - 0.5);
  });

  it("낮은 데스크톱(높이 720 이하): 트로피 72px·띄움을 줄여 포스터에 높이를 준다", () => {
    const input = { width: 1366, height: 640, navH: 64, bodyH: 140, kickerW: 182 };
    const f = resultFrame(input);
    expect(f.compact).toBe(false);
    expect(f.trophyH).toBe(72);
    expect(f.kickerBottom).toBe(f.posterTop - 14);
    expect(f.bodyTop).toBe(f.posterTop + f.posterH + 16);
    // 1366×640에서 포스터 높이 36% 이상(결과 3차 심사 1의 5)
    expect(f.posterH / 640).toBeGreaterThanOrEqual(0.36);
    expect(kickerClearance(input, 14, 14)).toBeGreaterThanOrEqual(12 - 0.5);
  });

  it("아주 낮은 화면은 포스터 하한", () => {
    const f = resultFrame({ width: 1366, height: 400, navH: 64, bodyH: 260, kickerW: 190 });
    expect(f.posterH).toBe(MIN_POSTER);
  });

  describe("그림 없는 우승작(name)", () => {
    const name = { w: 360, h: 63 };
    const input = { ...desk, bodyH: 180, name };

    it("링이 이름 상자 모서리와 머리말 양 끝을 감싼다(16px 이상)", () => {
      const f = resultFrame(input);
      const center = f.posterTop + f.posterH / 2;
      expect(f.bodyTop).toBe(center - Math.round(63 / 2));
      expect(f.ringR - Math.hypot(180, 31.5)).toBeGreaterThanOrEqual(16 - 0.5);
      expect(f.ringR - Math.hypot(190 / 2, 31.5 + 18 + 14)).toBeGreaterThanOrEqual(16 - 0.5);
      expect(f.kickerBottom).toBe(f.bodyTop - 18);
    });

    it("무대 크기(포스터 높이)는 그림이 있을 때와 같다", () => {
      const withImage = resultFrame({ ...desk, bodyH: 180 });
      expect(resultFrame(input).posterH).toBe(withImage.posterH);
    });

    it("트로피 → 링 → 글자 덩어리를 세로 가운데에 둔다", () => {
      const f = resultFrame(input);
      const ringTop = f.posterTop + f.posterH / 2 - f.ringR;
      const above = ringTop - f.trophyH * (1 - TROPHY_SINK) - 6 - 64;
      const below = 764 - (f.bodyTop + 180 + 54);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(1.5);
    });

    it("짧은 이름·짧은 머리말은 머리말 줄 위 띄움으로 정한다", () => {
      const f = resultFrame({ ...input, kickerW: 0, name: { w: 40, h: 63 } });
      expect(f.ringR).toBeCloseTo(31.5 + 18 + 14 + 16);
    });

    it("모바일: 링이 화면 양옆 안", () => {
      const f = resultFrame({ width: 390, height: 844, navH: 56, bodyH: 200, kickerW: 150, name: { w: 400, h: 80 } });
      expect(f.ringR).toBe(390 / 2 - 6);
    });
  });
});

describe("restRows", () => {
  it("공동 3위 둘은 한 줄로", () => {
    expect(
      restRows([
        { rank: "runnerUp", id: "b" },
        { rank: "jointThird", id: "c" },
        { rank: "jointThird", id: "d" },
      ]),
    ).toEqual([
      { label: "준우승", ids: ["b"] },
      { label: "공동 3위", ids: ["c", "d"] },
    ]);
  });

  it("3·4위전이 있으면 3위·4위 따로", () => {
    expect(
      restRows([
        { rank: "runnerUp", id: "b" },
        { rank: "third", id: "c" },
        { rank: "fourth", id: "d" },
      ]).map((r) => r.label),
    ).toEqual(["준우승", "3위", "4위"]);
  });

  it("결승만이면 빈 목록", () => {
    expect(restRows([])).toEqual([]);
  });
});
