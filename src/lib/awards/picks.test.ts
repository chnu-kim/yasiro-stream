import { describe, expect, it } from "vitest";
import { PICK_CUES, PICK_ROULETTE, pickReveal, pickReadyAt, pickStep, wordCount, buildPickSections, isPickCategory, monthDay, numberLine, ratioText, type PickRow } from "./picks";

const row = (p: Partial<PickRow> & Pick<PickRow, "category" | "gameId">): PickRow => ({
  place: 1,
  score: 1,
  hours: 1,
  count: null,
  playedOn: null,
  ...p,
});

describe("numberLine", () => {
  it("비명·웃음·욕은 시간당 횟수와 평균 배수", () => {
    expect(numberLine(row({ category: "scream", gameId: "a", score: 40, hours: 2.85, count: 114 }), 5.1259)).toBe("시간당 약 40번 · 평균의 7.8배");
    expect(numberLine(row({ category: "swear", gameId: "a", score: 27.43, count: 80 }), 10.3231)).toBe("시간당 약 27번 · 평균의 2.7배");
  });
  it("평균이 없으면 비교를 뺀다", () => {
    expect(numberLine(row({ category: "laugh", gameId: "a", score: 50, count: 135 }), undefined)).toBe("시간당 약 50번");
  });
  it("가장 많이 한 게임은 방송한 날 수와 총 시간", () => {
    expect(numberLine(row({ category: "most_played", gameId: "a", score: 45, hours: 193.97 }), undefined)).toBe("45번 방송 (총 194시간)");
  });
  it("한 방송 최장은 날짜·시간·평균 배수", () => {
    expect(numberLine(row({ category: "longest_stream", gameId: "a", score: 13.02, hours: 13.02, playedOn: "2026-12-17" }), 3.5542)).toBe(
      "12월 17일 약 13시간 · 평균의 3.7배",
    );
  });
  it("날짜가 없으면 날짜를 뺀다", () => {
    expect(numberLine(row({ category: "longest_stream", gameId: "a", score: 9, hours: 9 }), undefined)).toBe("약 9시간");
  });
});

describe("ratioText·monthDay·isPickCategory", () => {
  it("평균이 0 이하면 null", () => {
    expect(ratioText(4, 0)).toBeNull();
    expect(ratioText(4, -1)).toBeNull();
    expect(ratioText(4, 2)).toBe("2.0");
  });
  it("날짜 모양이 아니면 null", () => {
    expect(monthDay("2026-03-05")).toBe("3월 5일");
    expect(monthDay("2026-3-5")).toBeNull();
    expect(monthDay(null)).toBeNull();
  });
  it("부문 판별", () => {
    expect(isPickCategory("scream")).toBe(true);
    expect(isPickCategory("alltime")).toBe(false);
    expect(isPickCategory(3)).toBe(false);
  });
});

describe("buildPickSections", () => {
  const names: Record<string, string> = { a: "나비", b: "가람", c: "다리", d: "라면", e: "마루" };
  const nameOf = (id: string) => names[id];

  it("부문 순서대로, 후보는 가나다순, 수상작은 score 최대", () => {
    const rows = [
      row({ category: "laugh", gameId: "e", score: 3 }),
      row({ category: "scream", gameId: "a", score: 40 }),
      row({ category: "scream", gameId: "b", score: 30 }),
      row({ category: "scream", gameId: "c", score: 20 }),
    ];
    const s = buildPickSections(rows, { scream: 10 }, nameOf);
    expect(s.map((x) => x.category)).toEqual(["scream", "laugh"]);
    expect(s[0]!.title).toBe("비명");
    expect(s[0]!.description).toBe("2026년 방송에서 비명이 가장 많았던 게임");
    expect(s[0]!.nominees.map((n) => [n.name, n.winner])).toEqual([
      ["가람", false],
      ["나비", true],
      ["다리", false],
    ]);
    expect(s[0]!.nominees[1]!.line).toBe("시간당 약 40번 · 평균의 4.0배");
  });

  it("같은 점수는 공동 수상", () => {
    const rows = [row({ category: "swear", gameId: "a", score: 5 }), row({ category: "swear", gameId: "b", score: 5 }), row({ category: "swear", gameId: "c", score: 1 })];
    expect(buildPickSections(rows, {}, nameOf)[0]!.nominees.filter((n) => n.winner).map((n) => n.id)).toEqual(["b", "a"]);
  });

  it("보이지 않는 게임은 빼고 남은 후보로 수상작을 정한다. 다 빠지면 부문도 뺀다", () => {
    const rows = [
      row({ category: "most_played", gameId: "zz", score: 45 }),
      row({ category: "most_played", gameId: "c", score: 34 }),
      row({ category: "longest_stream", gameId: "hidden", score: 13 }),
    ];
    const s = buildPickSections(rows, {}, nameOf);
    expect(s).toHaveLength(1);
    expect(s[0]!.nominees).toEqual([{ id: "c", name: "다리", winner: true, line: "34번 방송 (총 1시간)" }]);
  });
});

describe("wordCount", () => {
  it("띄어쓰기로 나눈 어절 수", () => {
    expect(wordCount("앙빅")).toBe(1);
    expect(wordCount(" 우리, 찰떡일까? ")).toBe(2);
    expect(wordCount("이용약관에  동의하고 싶어")).toBe(3);
    expect(wordCount("  ")).toBe(0);
  });
});

describe("pickStep", () => {
  it("부문에서 가장 긴 이름을 읽을 시간만큼 간격을 늘린다", () => {
    expect(pickStep(["앙빅", "포지택스", "우리, 찰떡일까?", "프랫폴"])).toBe(0.95);
    expect(pickStep(["이용약관에 동의하고 싶어", "넷마블 윷놀이"])).toBe(1.25);
    expect(pickStep([])).toBe(PICK_CUES.step);
  });
});

describe("pickReadyAt", () => {
  it("마지막 후보도 같은 간격만큼 보여 준 뒤 클릭을 받는다", () => {
    expect(pickReadyAt(4, 0.95)).toBeCloseTo(PICK_CUES.nominee + 3 * 0.95 + 0.95);
    expect(pickReadyAt(1, 1.25)).toBeCloseTo(PICK_CUES.nominee + 1.25);
  });
  it("간격이 떠오르기보다 짧으면 다 떠오를 때까지 기다린다", () => {
    expect(pickReadyAt(4, 0.35)).toBeCloseTo(PICK_CUES.nominee + 3 * 0.35 + PICK_CUES.enter);
    expect(pickReadyAt(0, 0.35)).toBeCloseTo(PICK_CUES.nominee + PICK_CUES.enter);
  });
});

describe("pickReveal", () => {
  it("바퀴를 돈 뒤 수상작에서 끝나고, 마지막 빛은 사라지지 않으며, run초에 닿아 hold초 뒤 금빛 → 숫자 줄(누른 뒤 금빛까지 5~8초)", () => {
    const r = pickReveal(4, 1);
    expect(r.glints).toHaveLength(PICK_ROULETTE.laps * 4 + 1 + 1);
    expect(r.glints.map((g) => g.index).slice(0, 5)).toEqual([0, 1, 2, 3, 0]);
    const last = r.glints[r.glints.length - 1];
    expect(last.index).toBe(1);
    expect(last.fade).toBeNull();
    expect(last.at).toBeCloseTo(PICK_ROULETTE.run, 2);
    expect(r.glints.slice(0, -1).every((g) => g.fade !== null)).toBe(true);
    expect(r.winner).toBeCloseTo(PICK_ROULETTE.run + PICK_ROULETTE.hold);
    expect(r.winner).toBeGreaterThanOrEqual(5);
    expect(r.winner).toBeLessThanOrEqual(8);
    expect(r.done).toBeCloseTo(r.winner + PICK_ROULETTE.numbers);
  });
  it("처음엔 느리게, 점점 촘촘하게, 다시 느려진다. 느릴 땐 힌트 3과 같은 스침(0.4초 밝아짐·0.5초 사라짐), 빠를 땐 간격에 맞춰 짧게", () => {
    const { glints } = pickReveal(4, 3);
    const gaps = glints.slice(1).map((g, i) => g.at - glints[i].at);
    const mid = Math.floor(gaps.length / 2);
    expect(gaps[0]).toBeGreaterThan(gaps[mid] * 3);
    expect(gaps[gaps.length - 1]).toBeGreaterThan(gaps[mid] * 3);
    for (const g of gaps) expect(g).toBeGreaterThan(0);
    expect(glints[0].rise).toBe(PICK_ROULETTE.rise);
    expect(glints[0].fade).toBe(PICK_ROULETTE.fade);
    expect(glints[mid].rise).toBeLessThan(PICK_ROULETTE.rise);
    expect(glints[mid].fade).toBeLessThanOrEqual(gaps[mid] * PICK_ROULETTE.fadeGaps + 0.001);
  });
  it("수상작 자리를 범위 안으로 맞추고, 후보가 없으면 곧바로 금빛", () => {
    expect(pickReveal(4, 9).glints.at(-1)?.index).toBe(3);
    expect(pickReveal(4, -1).glints.at(-1)?.index).toBe(0);
    expect(pickReveal(0, 0)).toEqual({ glints: [], winner: 0, done: PICK_ROULETTE.numbers });
  });
});
