import { describe, expect, it } from 'vitest';
import { bezier, cardPlacement, LAUNCH_TIMELINES, launchClock, launchKind, launchPhase, pairColumns, smootherstep, span } from './launch';

const full = LAUNCH_TIMELINES.full;
const short = LAUNCH_TIMELINES.short;

describe('시간표', () => {
  it('첫 방문은 10~16초, 재방문은 3초 이하', () => {
    expect(full.endAt).toBeGreaterThanOrEqual(10);
    expect(full.endAt).toBeLessThanOrEqual(16);
    expect(short.endAt).toBeLessThanOrEqual(3);
  });
  it('같은 화면이 4초를 넘지 않는다(매크로·물러남·벽)', () => {
    expect(full.pullAt - full.macroAt).toBeLessThanOrEqual(4);
    expect(full.pullEnd - full.pullAt).toBeLessThanOrEqual(4);
    expect(full.arriveAt - full.wallAt).toBeLessThanOrEqual(4 + 1e-9);
    expect(full.handoffAt - full.liftEnd).toBeLessThanOrEqual(4);
  });
  it('순서: 매크로 → 물러남 → 벽 → 모임 → 들림 → 넘김', () => {
    for (const tl of [full, short]) {
      expect(tl.pullAt).toBeLessThanOrEqual(tl.pullEnd);
      expect(tl.pullEnd).toBeLessThanOrEqual(tl.wallAt);
      expect(tl.wallAt).toBeLessThan(tl.gatherAt);
      expect(tl.gatherAt).toBeLessThan(tl.liftAt);
      expect(tl.liftAt).toBeLessThan(tl.liftEnd);
      expect(tl.liftEnd).toBeLessThan(tl.handoffAt);
      expect(tl.handoffAt).toBeLessThan(tl.endAt);
    }
  });
  it('건너뛰기는 2초 뒤', () => {
    expect(full.skipAt).toBe(2);
  });
});

describe('launchKind', () => {
  it('본 적 있으면 짧은 판', () => {
    expect(launchKind(false)).toBe('full');
    expect(launchKind(true)).toBe('short');
  });
});

describe('launchClock', () => {
  it('응답이 오기 전에는 pullAt에서 기다린다', () => {
    expect(launchClock(2, null, full)).toBe(2);
    expect(launchClock(9, null, full)).toBe(full.pullAt);
  });
  it('일찍 온 응답은 그대로', () => {
    expect(launchClock(7, 0.3, full)).toBe(7);
  });
  it('늦게 온 응답은 받은 순간부터 이어 간다', () => {
    expect(launchClock(3, 6, full)).toBe(3);
    expect(launchClock(6, 6, full)).toBe(full.pullAt);
    expect(launchClock(7, 6, full)).toBeCloseTo(full.pullAt + 1);
  });
});

describe('launchPhase', () => {
  it('첫 방문 단계', () => {
    expect(launchPhase(0.2, full)).toBe('cover');
    expect(launchPhase(1, full)).toBe('macro');
    expect(launchPhase(5, full)).toBe('pull');
    expect(launchPhase(9, full)).toBe('wall');
    expect(launchPhase(13, full)).toBe('still');
    expect(launchPhase(13.6, full)).toBe('handoff');
    expect(launchPhase(14.2, full)).toBe('done');
  });
  it('짧은 판은 매크로·물러남이 없다', () => {
    expect(launchPhase(0.1, short)).toBe('cover');
    expect(launchPhase(0.5, short)).toBe('wall');
    expect(launchPhase(2.2, short)).toBe('still');
  });
});

describe('곡선', () => {
  it('span은 0~1로 자른다', () => {
    expect(span(-1, 0, 2)).toBe(0);
    expect(span(1, 0, 2)).toBe(0.5);
    expect(span(3, 0, 2)).toBe(1);
    expect(span(1, 1, 1)).toBe(1);
    expect(span(0, 1, 1)).toBe(0);
  });
  it('smootherstep 양 끝', () => {
    expect(smootherstep(-1)).toBe(0);
    expect(smootherstep(0.5)).toBeCloseTo(0.5);
    expect(smootherstep(2)).toBe(1);
  });
  it('bezier 양 끝과 가운데', () => {
    expect(bezier(0, 1, 2, 3, 0)).toBe(0);
    expect(bezier(0, 1, 2, 3, 1)).toBe(3);
    expect(bezier(0, 1, 2, 3, 0.5)).toBeCloseTo(1.5);
  });
});

describe('cardPlacement', () => {
  it('화면 가운데 높이 절반 카드: 거리 = tileH / tan(fov/2)', () => {
    const p = cardPlacement({ left: 350, top: 250, width: 300, height: 500 }, { width: 1000, height: 1000 }, 90, 2);
    expect(p.distance).toBeCloseTo(2);
    expect(p.right).toBeCloseTo(0);
    expect(p.up).toBeCloseTo(0);
  });
  it('오른쪽 위 카드는 오른쪽·위로 비킨다', () => {
    const p = cardPlacement({ left: 600, top: 100, width: 150, height: 200 }, { width: 1000, height: 1000 }, 90, 1);
    // 거리 = 1 × 1000 / (2 × 200 × 1) = 2.5, 1px = 2 × 2.5 / 1000 = 0.005
    expect(p.distance).toBeCloseTo(2.5);
    expect(p.right).toBeCloseTo(175 * 0.005);
    expect(p.up).toBeCloseTo(300 * 0.005);
  });
});

describe('pairColumns', () => {
  it('오른쪽 끝에서 셋째·둘째 칸', () => {
    expect(pairColumns(15)).toEqual([12, 13]);
    expect(pairColumns(9)).toEqual([6, 7]);
  });
});
