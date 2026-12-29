import { describe, expect, it } from "vitest";
import { ARM_MS, armed, CHOSEN_EXIT_MS, CHOSEN_GAP_MS, CHOSEN_LABEL_OVERLAP_MS, CHOSEN_REDUCED_MS, chosenPlan, HOLD_MS, isCloseKey, isHoldKey, LOSER_FADE_MS, ROUND_BEAT_MS, ROUND_CARD_AT_MS, ROUND_OVERLAP_MS, startsRound } from "./hold.ts";

describe("hold", () => {
  it("시간 상수: 꾹 누르기 0.5초, 고른 뒤 1.01초(진 쪽 0.2 + 이동 0.3 + 머묾 0.3 + 꺼짐 0.17 + 비움 0.04), 새 판 뒤 0.4초 잠금", () => {
    expect(HOLD_MS).toBe(500);
    expect(ROUND_BEAT_MS).toBe(600);
    expect(ROUND_CARD_AT_MS).toBe(ROUND_BEAT_MS - ROUND_OVERLAP_MS);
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
  it("isCloseKey: Esc만. 고르기 키(Enter·Space)와 겹치지 않는다", () => {
    expect(isCloseKey("Escape", false, false)).toBe(true);
    for (const key of ["Enter", " ", "a"]) expect(isCloseKey(key, false, false)).toBe(false);
    expect(isHoldKey("Escape", false)).toBe(false);
  });
  it("isCloseKey: 다른 곳에서 이미 처리한 Esc와 전체 화면을 나가는 Esc는 재생을 닫지 않는다", () => {
    expect(isCloseKey("Escape", true, false)).toBe(false);
    expect(isCloseKey("Escape", false, true)).toBe(false);
  });
  it("chosenPlan: 이동 0.3 + 머묾 0.3 + 꺼짐 0.17 + 비움 0.04", () => {
    expect(chosenPlan(false)).toEqual({ ms: 970, moveMs: 300, exitAtMs: 800 });
  });
  it("chosenPlan: 같은 라운드는 꺼짐이 끝나고 비움만큼 지나야 다음 판(겹침 0)", () => {
    const p = chosenPlan(false);
    expect(p.exitAtMs + CHOSEN_EXIT_MS + CHOSEN_GAP_MS).toBe(p.ms);
    // 옮기기는 진 쪽이 꺼진 뒤에 시작하고 꺼짐 전에 끝난다
    expect(LOSER_FADE_MS + p.moveMs).toBeLessThanOrEqual(p.exitAtMs);
  });
  it("chosenPlan: 라운드가 바뀌면 꺼짐 끝자락에 라벨이 겹쳐 뜨도록 비움 대신 일찍 넘긴다", () => {
    const p = chosenPlan(false, false, true);
    expect(p).toEqual({ ms: 950, moveMs: 300, exitAtMs: 800 });
    expect(p.exitAtMs + CHOSEN_EXIT_MS - CHOSEN_LABEL_OVERLAP_MS).toBe(p.ms);
  });
  it("chosenPlan: 결승은 혼자 서 있는 시간을 늘이고 꺼지지 않는다", () => {
    expect(chosenPlan(true)).toEqual({ ms: 600, moveMs: 300, exitAtMs: 600 });
  });
  it("chosenPlan: 동작 줄이기는 0.3초", () => {
    expect(chosenPlan(false, true).ms).toBe(CHOSEN_REDUCED_MS);
    expect(chosenPlan(true, true).ms).toBe(CHOSEN_REDUCED_MS);
    expect(chosenPlan(false, true, true).moveMs).toBe(0);
  });
  it("startsRound: 라운드 라벨이 바뀌면 새 라운드", () => {
    expect(startsRound("16강", "16강")).toBe(false);
    expect(startsRound("16강", "8강")).toBe(true);
  });
});
