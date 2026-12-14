import { describe, expect, it } from "vitest";
import { ARM_MS, armed, CHOSEN_EXIT_MS, CHOSEN_GAP_MS, CHOSEN_MS, CHOSEN_REDUCED_MS, chosenPlan, HOLD_MS, isHoldKey, LOSER_FADE_MS, parseDwell, ROUND_BEAT_MS, startsRound } from "./hold.ts";

describe("hold", () => {
  it("시간 상수: 꾹 누르기 0.5초, 고른 뒤 0.75초(진 쪽 0.2 + 혼자 0.55), 새 판 뒤 0.4초 잠금", () => {
    expect(HOLD_MS).toBe(500);
    expect(CHOSEN_MS).toBe(750);
    expect(ROUND_BEAT_MS).toBe(600);
    expect(ARM_MS).toBe(400);
  });
  it("armed: 판이 뜬 뒤 ARM_MS가 지나야 true", () => {
    expect(armed(1000, 1000 + ARM_MS - 1)).toBe(false);
    expect(armed(1000, 1000 + ARM_MS)).toBe(true);
  });
  it("isHoldKey: Enter·Space의 첫 keydown만", () => {
    expect(isHoldKey("Enter", false)).toBe(true);
    expect(isHoldKey(" ", false)).toBe(true);
    expect(isHoldKey("Enter", true)).toBe(false);
    expect(isHoldKey("a", false)).toBe(false);
  });
  it("chosenPlan now: 지금 값 — 이동 0.3 + 머묾 0.1 + 꺼짐 0.11 + 비움 0.04, 고른 뒤 0.75초", () => {
    expect(chosenPlan(false)).toEqual({ ms: 750, moveMs: 300, exitAtMs: 600 });
    expect(chosenPlan(false).ms).toBe(CHOSEN_MS);
  });
  it("chosenPlan: 꺼짐이 끝나고 비움만큼 지나야 다음 판(겹침 0)", () => {
    for (const d of ["now", "long", "fast"] as const) {
      const p = chosenPlan(false, false, d);
      expect(p.exitAtMs + CHOSEN_EXIT_MS + CHOSEN_GAP_MS).toBe(p.ms);
      // 옮기기는 진 쪽이 꺼진 뒤에 시작하고 꺼짐 전에 끝난다
      expect(LOSER_FADE_MS + p.moveMs).toBeLessThanOrEqual(p.exitAtMs);
    }
  });
  it("chosenPlan long·fast", () => {
    expect(chosenPlan(false, false, "long")).toEqual({ ms: 950, moveMs: 300, exitAtMs: 800 });
    expect(chosenPlan(false, false, "fast")).toEqual({ ms: 800, moveMs: 200, exitAtMs: 650 });
  });
  it("chosenPlan: 결승은 혼자 서 있는 시간을 now 기준 1초 비율로 늘이고 꺼지지 않는다", () => {
    expect(chosenPlan(true)).toEqual({ ms: 1200, moveMs: 300, exitAtMs: 1200 });
    expect(chosenPlan(true, false, "long").ms).toBe(1560);
    expect(chosenPlan(true, false, "fast").ms).toBe(1290);
  });
  it("chosenPlan: 동작 줄이기는 시안과 무관하게 0.3초", () => {
    for (const d of ["now", "long", "fast"] as const) {
      expect(chosenPlan(false, true, d).ms).toBe(CHOSEN_REDUCED_MS);
      expect(chosenPlan(true, true, d).ms).toBe(CHOSEN_REDUCED_MS);
    }
  });
  it("parseDwell: 모르는 값은 now", () => {
    expect(parseDwell("long")).toBe("long");
    expect(parseDwell("fast")).toBe("fast");
    expect(parseDwell("now")).toBe("now");
    expect(parseDwell(null)).toBe("now");
    expect(parseDwell("x")).toBe("now");
  });
  it("startsRound: 라운드 라벨이 바뀌면 새 라운드", () => {
    expect(startsRound("16강", "16강")).toBe(false);
    expect(startsRound("16강", "8강")).toBe(true);
  });
});
