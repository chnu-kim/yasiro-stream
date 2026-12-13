import { describe, expect, it } from "vitest";
import { ARM_MS, armed, CHOSEN_MS, chosenMs, HOLD_MS, isHoldKey, ROUND_BEAT_MS, startsRound } from "./hold.ts";

describe("hold", () => {
  it("시간 상수: 꾹 누르기 0.5초, 고른 뒤 0.65초(진 쪽 0.2 + 혼자 0.45), 새 판 뒤 0.4초 잠금", () => {
    expect(HOLD_MS).toBe(500);
    expect(CHOSEN_MS).toBe(650);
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
  it("chosenMs: 결승은 혼자 서 있는 시간이 1초", () => {
    expect(chosenMs(false)).toBe(650);
    expect(chosenMs(true)).toBe(1200);
  });
  it("startsRound: 라운드 라벨이 바뀌면 새 라운드", () => {
    expect(startsRound("16강", "16강")).toBe(false);
    expect(startsRound("16강", "8강")).toBe(true);
  });
});
