import { describe, expect, it } from "vitest";
import {
  COMPACT_NAME_SHARE,
  HANDOFF_FADE_S,
  HANDOFF_FRESH_MS,
  HANDOFF_LIT_AT,
  HANDOFF_LIT_S,
  HANDOFF_MOVE_S,
  handoffFadeAt,
  handoffTarget,
  HERO_LATE_FADE_S,
  PHOTO_CARD_SCALE,
  photoResultScale,
  usableHandoff,
  type Handoff,
  MIN_POSTER,
  NAME_AFTER_ART,
  NAME_ART_LIMIT,
  NAME_RING_CLEAR,
  PHOTO_CELL,
  POSTER_ASPECT,
  restRows,
  resultFrame,
  revealCues,
  RING_END_DROP,
  stackRestNames,
  TROPHY_SINK,
  WIDE_CAPTION,
  WIDE_PHOTO_SCALE,
  type ResultFrameInput,
} from "./result.ts";
import { PHOTO_ASPECT, PHOTO_TRIM } from "./orbit.ts";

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
    expect(f.stageH).toBe(f.posterH);
    expect(f.artBottom).toBe(f.posterTop + f.posterH);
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

  it("머리말이 짧으면 링은 포스터 위 한 줄 + 띄움(16 + 14 + 18)과 포스터 위 모서리 + 16 중 큰 만큼", () => {
    const f = resultFrame({ ...desk, kickerW: 0 });
    const corner = Math.hypot((f.posterH * POSTER_ASPECT) / 2, f.posterH / 2) + 16 - f.posterH / 2;
    expect(f.ringR - f.posterH / 2).toBeCloseTo(Math.max(48, corner), 0);
    const small = resultFrame({ width: 1366, height: 640, navH: 64, bodyH: 230, kickerW: 0 });
    expect(small.ringR - small.posterH / 2).toBe(12 + 14 + 14);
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

    it("링이 이름 상자 위 모서리와 머리말 양 끝을 감싼다(16px 이상)", () => {
      const f = resultFrame(input);
      const center = f.posterTop + f.posterH / 2;
      const up = center - f.bodyTop; // 링 중심 → 이름 윗변
      expect(f.ringR - Math.hypot(180, up)).toBeGreaterThanOrEqual(16 - 0.5);
      expect(f.ringR - Math.hypot(190 / 2, up + 18 + 14)).toBeGreaterThanOrEqual(16 - 0.5);
      expect(f.kickerBottom).toBe(f.bodyTop - 18);
      expect(f.artBottom).toBe(f.bodyTop);
    });

    it("링 끝이 이름 아랫변보다 8px 아래(두 줄 이름의 둘째 줄이 링 끝에 걸리지 않게)", () => {
      for (const n of [name, { w: 300, h: 126 }, { w: 120, h: 63 }]) {
        const f = resultFrame({ ...input, name: n });
        const ringEnd = f.posterTop + f.posterH / 2 + f.ringR * RING_END_DROP;
        expect(ringEnd).toBeGreaterThanOrEqual(f.bodyTop + n.h + NAME_RING_CLEAR - 1);
      }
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
      const up = f.posterTop + f.posterH / 2 - f.bodyTop;
      expect(f.ringR).toBeCloseTo(up + 18 + 14 + 16, 0);
    });

    it("링 끝이 이미 이름 아래면 링 중심 = 이름 가운데", () => {
      // 아주 큰 링(긴 머리말)이면 RING_END_DROP × 반지름이 이름 반 높이 + 8을 넘는다
      const f = resultFrame({ ...input, width: 4000, height: 2000, kickerW: 1400, name: { w: 100, h: 40 } });
      expect(f.posterTop + f.posterH / 2 - f.bodyTop).toBe(20);
    });

    it("모바일: 남는 높이를 위에 더 준다(아래가 비지 않게)", () => {
      const m = { width: 390, height: 844, navH: 56, bodyH: 200, kickerW: 150, name: { w: 260, h: 42 } };
      const f = resultFrame(m);
      const ringTop = f.posterTop + f.posterH / 2 - f.ringR;
      const above = ringTop - f.trophyH * (1 - TROPHY_SINK) - 6 - 56;
      const below = 844 - (f.bodyTop + 200 + 56);
      expect(above / (above + below)).toBeCloseTo(COMPACT_NAME_SHARE, 1);
    });

    it("모바일: 링이 화면 양옆 안", () => {
      const f = resultFrame({ width: 390, height: 844, navH: 56, bodyH: 200, kickerW: 150, name: { w: 400, h: 80 } });
      expect(f.ringR).toBe(390 / 2 - 6);
    });
  });
});

describe("현장 사진 우승작", () => {
  const desk: ResultFrameInput = { width: 1568, height: 764, navH: 64, bodyH: 230, kickerW: 190 };

  it("기본 칸은 사진 칸(wide, 사용자 결정)", () => {
    expect(PHOTO_CELL).toBe("wide");
  });

  it("frame: 칸은 포스터 그대로, 사진 아랫변은 칸 가운데 + 사진 반 높이", () => {
    const base = resultFrame(desk);
    const f = resultFrame({ ...desk, photo: { aspect: PHOTO_ASPECT, cell: "frame" } });
    expect({ ...f, artBottom: 0 }).toEqual({ ...base, artBottom: 0 });
    expect(f.artBottom).toBe(Math.round(f.posterTop + f.posterH / 2 + f.posterW / PHOTO_ASPECT / 2));
  });

  it("wide: 칸 = 사진 비율, 폭 = 3:4 포스터 폭 × 1.4, 무대 크기는 그대로", () => {
    const base = resultFrame(desk);
    const f = resultFrame({ ...desk, photo: { aspect: PHOTO_ASPECT, cell: "wide" } });
    expect(f.stageH).toBe(base.posterH);
    expect(Math.abs(f.posterW - base.posterW * WIDE_PHOTO_SCALE)).toBeLessThanOrEqual(1);
    expect(f.posterW / f.posterH).toBeCloseTo(PHOTO_ASPECT, 1);
    // 링이 칸 위 모서리와 머리말 양 끝을 감싼다
    expect(f.ringR - Math.hypot(f.posterW / 2, f.posterH / 2)).toBeGreaterThanOrEqual(16 - 0.5);
    expect(f.ringR - Math.hypot(190 / 2, f.posterH / 2 + 18 + 14)).toBeGreaterThanOrEqual(16 - 0.5);
    expect(f.kickerBottom).toBe(f.posterTop - 18);
    // 칸 아래 꼬리말 줄 자리
    expect(f.bodyTop).toBe(f.posterTop + f.posterH + WIDE_CAPTION + 24);
    expect(f.artBottom).toBe(f.posterTop + f.posterH);
    // 덩어리 세로 가운데
    const ringTop = f.posterTop + f.posterH / 2 - f.ringR;
    const above = ringTop - f.trophyH * (1 - TROPHY_SINK) - 6 - 64;
    const below = 764 - (f.bodyTop + 230 + 54);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1.5);
  });

  it("wide, 모바일: 링이 화면 양옆 안에 들어오게 칸을 줄인다", () => {
    const m = { width: 390, height: 844, navH: 56, bodyH: 280, kickerW: 150, photo: { aspect: PHOTO_ASPECT, cell: "wide" as const } };
    const f = resultFrame(m);
    expect(f.ringR).toBeLessThanOrEqual(390 / 2 - 6 + 0.5);
    expect(f.posterW).toBeLessThan(resultFrame({ ...m, photo: undefined }).posterW * WIDE_PHOTO_SCALE);
  });

  it("wide, 아주 좁은 화면(포스터 하한): 칸을 줄여 링을 화면 양옆 안에", () => {
    const f = resultFrame({ width: 200, height: 844, navH: 56, bodyH: 280, kickerW: 100, photo: { aspect: PHOTO_ASPECT, cell: "wide" } });
    expect(f.ringR).toBeCloseTo(200 / 2 - 6, 0);
  });

  it("wide, 머리말이 아주 길면 머리말이 링을 정한다", () => {
    const f = resultFrame({ ...desk, kickerW: 900, photo: { aspect: PHOTO_ASPECT, cell: "wide" } });
    expect(f.ringR).toBeCloseTo(Math.hypot(450, f.posterH / 2 + 18 + 14) + 16, 0);
  });
});

describe("revealCues", () => {
  const base = { name: 1.1, cta: 1.7 };
  it("그림이 연출 전에 왔거나 그림이 없으면 그대로", () => {
    expect(revealCues(base, 0)).toEqual(base);
    expect(revealCues(base, -1)).toEqual(base);
    expect(revealCues(base, "none")).toEqual(base);
  });
  it("그림이 늦게 오면 그림 뒤에 이름, 목록·버튼은 같은 간격 뒤", () => {
    const c = revealCues(base, 2);
    expect(c.name).toBeCloseTo(2 + NAME_AFTER_ART);
    expect(c.cta).toBeCloseTo(c.name + 0.6);
  });
  it("아직 안 왔으면 한도까지 기다리고, 한도를 넘겨 와도 한도", () => {
    expect(revealCues(base, null).name).toBe(NAME_ART_LIMIT);
    expect(revealCues(base, 9).name).toBe(NAME_ART_LIMIT);
  });
  it("동작 줄이기(0초)는 그대로", () => {
    expect(revealCues({ name: 0, cta: 0 }, null)).toEqual({ name: 0, cta: 0 });
  });
});

describe("stackRestNames", () => {
  it("한 이름은 쌓지 않는다", () => {
    expect(stackRestNames(["If On A Winter's Night, Four Travelers"])).toBe(false);
  });
  it("짧은 공동 3위 둘은 한 줄", () => {
    expect(stackRestNames(["연옥꽃", "츠바사 헤븐"])).toBe(false);
  });
  it("긴 공동 3위는 각자 한 줄로", () => {
    expect(stackRestNames(["If On A Winter's Night, Four Travelers", "사이하테역"])).toBe(true);
    expect(stackRestNames(["어 펫 샵 애프터 다크", "Poppy Playtime - Chapter 5"])).toBe(true);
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

describe("결승 이음", () => {
  const h: Handoff = { id: "a", kind: "poster", lift: 0.9, from: { left: 10, top: 20, width: 300, height: 400 }, at: 1000 };

  it("우승작이 같고 넘긴 지 HANDOFF_FRESH_MS 안이면 쓴다", () => {
    expect(usableHandoff(h, "a", 1000)).toBe(h);
    expect(usableHandoff(h, "a", 1000 + HANDOFF_FRESH_MS)).toBe(h);
  });

  it("없거나, 다른 우승작이거나, 오래됐거나, 시계가 거꾸로면 쓰지 않는다", () => {
    expect(usableHandoff(null, "a", 1000)).toBeNull();
    expect(usableHandoff(h, "b", 1000)).toBeNull();
    expect(usableHandoff(h, "a", 1001 + HANDOFF_FRESH_MS)).toBeNull();
    expect(usableHandoff(h, "a", 999)).toBeNull();
  });

  it("도착 상자는 무대 가로 가운데, 포스터 위 끝(무대 좌표 → 화면 좌표)", () => {
    expect(handoffTarget({ posterTop: 120, posterW: 300, posterH: 400 }, { left: 0, top: 0, width: 1920 })).toEqual({ left: 810, top: 120, width: 300, height: 400 });
    expect(handoffTarget({ posterTop: 120, posterW: 300, posterH: 400 }, { left: 5, top: -10, width: 1000 })).toEqual({ left: 355, top: 110, width: 300, height: 400 });
  });

  it("3D 포스터는 옮기기가 거의 끝난 뒤 켜진다", () => {
    expect(HANDOFF_LIT_AT).toBeGreaterThan(HANDOFF_MOVE_S);
    expect(HANDOFF_LIT_AT + HANDOFF_LIT_S).toBeLessThan(HANDOFF_MOVE_S + 0.3);
  });

  it("흐리기: 그림이 제때 오면 3D 포스터가 다 켜진 뒤, 늦게 오면 나타난 뒤, 못 읽으면 옮기기 끝, 아직이면 기다린다", () => {
    const lit = HANDOFF_LIT_AT + HANDOFF_LIT_S;
    expect(handoffFadeAt(0)).toBeCloseTo(lit + 0.6);
    expect(handoffFadeAt(-1)).toBeCloseTo(lit + 0.6);
    expect(handoffFadeAt(0.3)).toBeCloseTo(lit + 0.6);
    expect(handoffFadeAt(2)).toBeCloseTo(2 + HERO_LATE_FADE_S + 0.6);
    expect(handoffFadeAt("none")).toBe(HANDOFF_MOVE_S);
    expect(handoffFadeAt(null)).toBeNull();
    expect(HANDOFF_FADE_S).toBeGreaterThan(0);
  });

  it("현장 사진: 카드는 1.334배(16:9 띠로 3:4 채움), 결과는 좌우 PHOTO_TRIM.x만 잘림", () => {
    expect(PHOTO_CARD_SCALE).toBeCloseTo(4 / 3, 2);
    expect(photoResultScale(PHOTO_TRIM.x)).toBeCloseTo(1 / 0.95);
    expect(photoResultScale(0)).toBe(1);
  });
});
