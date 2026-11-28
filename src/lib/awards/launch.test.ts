import { describe, expect, it } from "vitest";
import {
  cameraProgress,
  cssDelay,
  DECODE_CAP,
  easeInOutCubic,
  frontDistance,
  frontRingPx,
  LAUNCH_PLANS,
  launchKind,
  launchSchedule,
  MOUNT_NOT_BEFORE,
  MOUNT_SETTLE,
  readyTime,
  showWaitNotice,
  squeezeTarget,
  stageLights,
  WAIT_NOTICE_AFTER,
} from "./launch.ts";

const full = LAUNCH_PLANS.full;
const short = LAUNCH_PLANS.short;

describe("launch plans", () => {
  it("순서가 맞다: 빛줄기 → 카메라 → 불 → 링 → 조임", () => {
    for (const p of [full, short]) {
      expect(p.beamOff).toBeLessThan(p.camTo);
      expect(p.dialogOut).toBeLessThanOrEqual(p.camFrom);
      expect(p.camFrom).toBeLessThan(p.camTo);
      expect(p.ringIn).toBeGreaterThanOrEqual(p.camTo);
      expect(p.ringIn + p.closeDur + p.sweepDur).toBeLessThanOrEqual(p.squeezeAt);
      expect(p.lightsOut).toBeLessThanOrEqual(p.squeezeAt);
      expect(p.handOffAfter).toBeGreaterThanOrEqual(p.squeeze);
      expect(p.unmountAfter).toBeGreaterThan(p.stageOutAfter + p.stageOutDur);
      expect(p.unmountAfter).toBeGreaterThan(p.handOffAfter + 0.15);
      expect(p.readyAfter).toBeGreaterThanOrEqual(p.cardsAfter + p.cardsDur);
    }
  });

  it("대진이 바로 오면 첫 방문은 약 3.4초, 두 번째는 약 2.3초에 누를 수 있다", () => {
    expect(launchSchedule(full, 0.2).readyAt).toBeCloseTo(3.4);
    expect(launchSchedule(short, 0.2).readyAt).toBeCloseTo(2.25);
    expect(short.sweepDur).toBe(0);
  });

  it("launchKind: 이 세션에서 본 적이 있으면 짧게", () => {
    expect(launchKind(false)).toBe("full");
    expect(launchKind(true)).toBe("short");
  });
});

describe("launchSchedule", () => {
  it("빠른 응답: 마운트는 카메라가 선 뒤, 조임은 계획대로", () => {
    const s = launchSchedule(full, 0.3);
    expect(s.mountAt).toBe(MOUNT_NOT_BEFORE(full));
    expect(s.squeezeAt).toBe(full.squeezeAt);
    expect(s.unmountAt).toBeCloseTo(full.squeezeAt + full.unmountAfter);
  });

  it("늦은 응답: 그때 마운트하고 바로 조인다", () => {
    const s = launchSchedule(full, 3.4);
    expect(s.mountAt).toBe(3.4);
    expect(s.squeezeAt).toBeCloseTo(3.4 + MOUNT_SETTLE);
    expect(s.readyAt).toBeCloseTo(3.4 + MOUNT_SETTLE + full.readyAfter);
  });
});

describe("readyTime", () => {
  it("decode가 상한 안에 끝나면 그 시각, 넘거나 모르면 상한", () => {
    expect(readyTime(1, 1.1)).toBe(1.1);
    expect(readyTime(1, 2)).toBe(1 + DECODE_CAP);
    expect(readyTime(1, null)).toBe(1 + DECODE_CAP);
  });
  it("decode가 응답보다 먼저 끝났다고 해도 응답 시각보다 이르지 않다", () => {
    expect(readyTime(1, 0.5)).toBe(1);
  });
});

describe("curves", () => {
  it("easeInOutCubic: 양끝 고정, 가운데 0.5, 범위 밖은 자른다", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625);
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it("cameraProgress: camFrom 전 0, camTo 뒤 1", () => {
    expect(cameraProgress(full, 0)).toBe(0);
    expect(cameraProgress(full, full.camTo)).toBe(1);
    expect(cameraProgress(full, (full.camFrom + full.camTo) / 2)).toBeCloseTo(0.5);
  });

  it("stageLights: 빛줄기가 먼저 꺼지고, 벽·몸은 정면에서 30%, 불이 다 내려가면 0", () => {
    const at0 = stageLights(full, full.dialogOut);
    expect(at0).toEqual({ beam: 1, wall: 1, body: 1, halo: 1 });
    expect(stageLights(full, full.beamOff).beam).toBe(0);
    const front = stageLights(full, full.camTo);
    expect(front.wall).toBeCloseTo(0.3);
    expect(front.body).toBeCloseTo(0.3);
    const out = stageLights(full, full.lightsOut);
    expect(out.wall).toBe(0);
    expect(out.body).toBe(0);
    expect(stageLights(full, full.ringIn + full.ringSwap).halo).toBe(0);
  });

  it("stageLights: 되돌아가면 RETURN_DUR 뒤 평소 밝기", () => {
    const back = 2.5;
    expect(stageLights(full, back, back)).toEqual(stageLights(full, back));
    expect(stageLights(full, back + 1.2, back)).toEqual({ beam: 1, wall: 1, body: 1, halo: 1 });
    const mid = stageLights(full, back + 0.6, back);
    expect(mid.wall).toBeGreaterThan(0);
    expect(mid.wall).toBeLessThan(1);
  });
});

describe("geometry", () => {
  it("frontRingPx: 높이 70%, 좁은 화면은 폭 77%", () => {
    expect(frontRingPx(1568, 764)).toBe(535);
    expect(frontRingPx(390, 844)).toBe(300);
  });

  it("frontDistance: 그 거리에서 링 지름이 ringPx가 된다", () => {
    const d = frontDistance(4.5, 34, 764, 535);
    const px = (2 * 4.5 * 764) / (2 * d * Math.tan((34 * Math.PI) / 360));
    expect(px).toBeCloseTo(535);
  });

  it("squeezeTarget: VS가 보이면 그 자리, 아니면 카드 틈의 점, 그것도 없으면 처음 자리의 점", () => {
    const fb = { x: 10, y: 20, d: 300 };
    expect(squeezeTarget({ x: 1, y: 2, d: 40 }, { x: 5, y: 6 }, fb)).toEqual({ x: 1, y: 2, d: 40 });
    expect(squeezeTarget({ x: 1, y: 2, d: 0 }, { x: 5, y: 6 }, fb)).toEqual({ x: 5, y: 6, d: 0 });
    expect(squeezeTarget(null, null, fb)).toEqual({ x: 10, y: 20, d: 0 });
  });

  it("showWaitNotice: 조임 가능 시각 + 1.2초 뒤, 준비 전에만", () => {
    expect(showWaitNotice(full, full.squeezeAt + WAIT_NOTICE_AFTER - 0.01, false)).toBe(false);
    expect(showWaitNotice(full, full.squeezeAt + WAIT_NOTICE_AFTER, false)).toBe(true);
    expect(showWaitNotice(full, 9, true)).toBe(false);
  });

  it("cssDelay: ms 정수 문자열, 지난 시각은 음수", () => {
    expect(cssDelay(2.5, 1.4)).toBe("1100ms");
    expect(cssDelay(1, 1.25)).toBe("-250ms");
  });
});
