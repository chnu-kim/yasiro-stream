import { describe, expect, it } from "vitest";
import {
  flyStartAt,
  landAt,
  lapStartAt,
  lapStartSlot,
  launchMode,
  launchPlan,
  ringEntries,
  ringGeometry,
  slotAngle,
  slotCount,
  slotDelay,
  slotPoint,
} from "./launch";

describe("launchMode", () => {
  it("이어 하기가 먼저, 그다음 본 적 있으면 짧은 판", () => {
    expect(launchMode(false, false)).toBe("first");
    expect(launchMode(true, false)).toBe("again");
    expect(launchMode(true, true)).toBe("resume");
    expect(launchMode(false, true)).toBe("resume");
  });
});

describe("launchPlan", () => {
  it("첫 출발: 막은 클릭 즉시, 막이 덮인 뒤 마운트, 링이 열린 뒤 칸 준비, 점 → 링 → 이름 → 관문 순서, 착지 약 3.25초", () => {
    const p = launchPlan("first");
    expect(p.veilAt).toBe(0);
    expect(p.veilAt + p.veilDur).toBeLessThanOrEqual(p.mountAt);
    // 붙이는 렌더가 링 열림(크기 애니메이션) 전에 끝날 여유
    expect(p.ringAt - p.mountAt).toBeGreaterThanOrEqual(250);
    expect(p.ringAt + p.ringDur).toBeLessThanOrEqual(p.prepAt);
    expect(p.nameAt + p.nameDur).toBeLessThanOrEqual(p.prepAt);
    expect(p.gate - p.prepAt).toBeGreaterThanOrEqual(500);
    expect(p.dotAt + p.dotDur).toBeLessThanOrEqual(p.dotGoAt);
    // 클릭 뒤 0.5초 안에 첫 움직임(점이 내려오기 시작)
    expect(p.dotGoAt).toBeLessThanOrEqual(500);
    expect(p.dotGoAt).toBeLessThan(p.ringAt);
    expect(p.ringAt).toBeLessThan(p.nameAt);
    expect(p.nameAt + p.nameDur).toBeLessThanOrEqual(p.gate);
    const lap = lapStartAt(p, 300);
    const fly = flyStartAt(p, lap, 300, 500);
    expect(landAt(p, fly)).toBe(3250);
    // 지금(약 3.2초)보다 줄이지 않는다
    expect(landAt(p, fly)).toBeGreaterThanOrEqual(3200);
    // 막 걷힘은 착지 전에 끝난다
    expect(p.veilOutAt + p.veilOutDur).toBeLessThanOrEqual(p.fly);
  });
  it("다시 하기는 더 짧고 순서는 같다", () => {
    const f = launchPlan("first");
    const a = launchPlan("again");
    const land = (p: typeof a) => landAt(p, flyStartAt(p, lapStartAt(p, 0), 0, 0));
    expect(land(a)).toBeLessThan(land(f));
    expect(land(a)).toBe(2450);
    expect(a.dotAt + a.dotDur).toBeLessThanOrEqual(a.dotGoAt);
    expect(a.dotGoAt).toBeLessThan(a.ringAt);
    expect(a.veilAt + a.veilDur).toBeLessThanOrEqual(a.mountAt);
    expect(a.mountAt).toBeLessThan(a.ringAt);
    expect(a.ringAt + a.ringDur).toBeLessThanOrEqual(a.prepAt);
    expect(a.prepAt).toBeLessThan(a.gate);
  });
  it("이어 하기: 처음부터 막, 점·공전 없음, 1.3초", () => {
    const r = launchPlan("resume");
    expect(r.veilDur).toBe(0);
    expect(r.dotAt).toBe(-1);
    expect(r.lap).toBe(0);
    expect(r.prepAt).toBe(0);
    expect(landAt(r, flyStartAt(r, lapStartAt(r, 0), 0, 0))).toBe(1300);
  });
});

describe("관문·날기", () => {
  const p = launchPlan("first");
  it("대진이 관문보다 늦으면 도착 시각에 공전", () => {
    expect(lapStartAt(p, 100)).toBe(p.gate);
    expect(lapStartAt(p, 3000)).toBe(3000);
  });
  it("decode가 늦으면 상한(도착 + decodeCap)까지만 기다린다", () => {
    const lap = lapStartAt(p, 3000);
    const base = lap + p.lap + p.gather;
    expect(flyStartAt(p, lap, 3000, 3100)).toBe(base);
    // 공전이 없는 이어 하기: decode 기다림이 드러난다
    const r = launchPlan("resume");
    expect(flyStartAt(r, 800, 0, null)).toBe(800);
    expect(flyStartAt(r, 800, 600, null)).toBe(1000);
    expect(flyStartAt(r, 800, 600, 900)).toBe(900);
    expect(flyStartAt(r, 800, 600, 5000)).toBe(1000);
  });
});

describe("칸", () => {
  it("slotCount: 16 상한, 4의 배수, 최소 2", () => {
    expect(slotCount(32)).toBe(16);
    expect(slotCount(16)).toBe(16);
    expect(slotCount(11)).toBe(8);
    expect(slotCount(4)).toBe(4);
    expect(slotCount(3)).toBe(2);
    expect(slotCount(2)).toBe(2);
  });
  it("각도·좌표: 12시 0, 시계 방향", () => {
    expect(slotAngle(4, 16)).toBe(90);
    expect(slotAngle(0, 2)).toBe(90);
    expect(slotAngle(1, 2)).toBe(270);
    expect(slotPoint(0, 16, 100)).toEqual({ x: 0, y: -100 });
    expect(slotPoint(4, 16, 100)).toEqual({ x: 100, y: 0 });
    expect(slotPoint(12, 16, 100)).toEqual({ x: -100, y: 0 });
    expect(slotPoint(8, 16, 100)).toEqual({ x: 0, y: 100 });
  });
  it("ringEntries: 첫 판 a는 9시, b는 3시, 부전승 칸은 빼고 16개까지", () => {
    const slots = Array.from({ length: 32 }, (_, i) => `g${i}`);
    const r = ringEntries({ size: 32, slots }, { a: "g0", b: "g1" });
    expect(r).toHaveLength(16);
    expect(r[12]).toBe("g0");
    expect(r[4]).toBe("g1");
    expect(r[0]).toBe("g2");
    expect(new Set(r).size).toBe(16);
    const byes = ringEntries({ size: 8, slots: ["a", "b", "c", null, "d", null, "e", null] }, { a: "a", b: "b" });
    expect(byes).toEqual(["c", "b", "d", "a"]);
    expect(ringEntries({ size: 2, slots: ["x", "y"] }, { a: "x", b: "y" })).toEqual(["y", "x"]);
  });
  it("lapStartSlot: 기다린 점의 자리에서 가장 가까운 칸", () => {
    expect(lapStartSlot(0, 2400, 16)).toBe(0);
    expect(lapStartSlot(-5, 2400, 16)).toBe(0);
    expect(lapStartSlot(600, 2400, 16)).toBe(4);
    expect(lapStartSlot(2400 + 1200, 2400, 16)).toBe(8);
    expect(lapStartSlot(2390, 2400, 16)).toBe(0);
  });
  it("slotDelay: 시작 칸부터 시계 방향으로", () => {
    expect(slotDelay(0, 16, 0, 800)).toBe(0);
    expect(slotDelay(4, 16, 0, 800)).toBe(200);
    expect(slotDelay(2, 16, 4, 800)).toBe(14 * 50);
  });
  it("ringGeometry: 데스크톱·낮은 화면·모바일", () => {
    expect(ringGeometry(1568, 900)).toEqual({ ring: 360, orbit: 236, poster: 44 });
    expect(ringGeometry(1568, 640).ring).toBeLessThan(360);
    expect(ringGeometry(390, 844)).toEqual({ ring: 208, orbit: 140, poster: 28 });
    expect(ringGeometry(320, 600).ring).toBeLessThan(208);
  });
});
