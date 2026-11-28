import { describe, expect, it } from 'vitest';
import {
  beatLevel,
  bezier,
  cardPlacement,
  glide,
  HANDOFF_FADE,
  LAUNCH_TIMELINES,
  launchClock,
  launchKind,
  launchPhase,
  pairCenter,
  pairColumn,
  pairLayout,
  smootherstep,
  span,
} from './launch';

const full = LAUNCH_TIMELINES.full;
const short = LAUNCH_TIMELINES.short;

describe('시간표', () => {
  it('첫 방문은 10~16초, 재방문은 3초 이하', () => {
    expect(full.endAt).toBeGreaterThanOrEqual(10);
    expect(full.endAt).toBeLessThanOrEqual(16);
    expect(short.endAt).toBeLessThanOrEqual(3);
  });
  it('매크로는 4초 이하, 그 안에서 1초마다 새 빛', () => {
    expect(full.pullAt - full.macroAt).toBeLessThanOrEqual(4);
    expect(full.beats).toHaveLength(4);
    full.beats.forEach((b, i) => {
      expect(b).toBeGreaterThanOrEqual(full.macroAt);
      expect(b).toBeLessThan(full.pullAt);
      if (i > 0) expect(b - full.beats[i - 1]).toBeCloseTo(1);
    });
  });
  it('순서: 매크로 → 물러남 → 모임 → 초점 → 대결 화면 → 정지 → 끝', () => {
    for (const tl of [full, short]) {
      expect(Math.max(tl.macroAt, 0)).toBeLessThanOrEqual(tl.pullAt);
      expect(tl.pullAt).toBeLessThan(tl.gatherAt);
      expect(tl.focusAt).toBeLessThanOrEqual(tl.focusEnd);
      expect(tl.gatherAt).toBeLessThan(tl.handoffAt);
      expect(tl.handoffAt).toBeLessThan(tl.arriveAt);
      expect(tl.arriveAt).toBeLessThan(tl.endAt);
    }
  });
  it('대결 화면은 정지 0.3초 전부터, 막은 DOM이 다 올라오고 VS 링 비트 뒤에 내린다', () => {
    for (const tl of [full, short]) {
      expect(tl.arriveAt - tl.handoffAt).toBeCloseTo(0.3);
      expect(tl.endAt - tl.handoffAt).toBeGreaterThan(HANDOFF_FADE + 0.3);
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
    expect(launchPhase(5, full)).toBe('travel');
    expect(launchPhase(10.6, full)).toBe('handoff');
    expect(launchPhase(12.1, full)).toBe('done');
  });
  it('짧은 판은 매크로 없이 바로 이동', () => {
    expect(launchPhase(0, short)).toBe('travel');
    expect(launchPhase(1.6, short)).toBe('handoff');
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
  it('glide: 양 끝 0·1, 끝 구간이 smootherstep보다 느리게 내려앉는다', () => {
    expect(glide(-1)).toBe(0);
    expect(glide(2)).toBe(1);
    // 마지막 10%에서 남은 거리가 더 크다(더 길게 내려앉음)
    expect(1 - glide(0.9)).toBeLessThan(1 - smootherstep(0.9) + 0.02);
    expect(glide(0.5)).toBeGreaterThan(smootherstep(0.5));
    const v = (f: (x: number) => number) => (f(1) - f(0.97)) / 0.03;
    expect(v(glide)).toBeLessThan(0.05);
  });
  it('beatLevel: 켜지면 꺼지지 않는다, 없는 비트는 0', () => {
    expect(beatLevel(0, full, 0)).toBe(0);
    expect(beatLevel(full.beats[0] + 0.25, full, 0)).toBeCloseTo(0.5);
    expect(beatLevel(9, full, 0)).toBe(1);
    expect(beatLevel(9, short, 0)).toBe(0);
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

describe('pairLayout · pairCenter', () => {
  const a = { left: 100, top: 200, width: 300, height: 400 };
  const b = { left: 500, top: 200, width: 300, height: 400 };
  it('카드 a 높이를 tileH로, 간격·크기는 같은 비율', () => {
    const [ta, tb] = pairLayout(a, b, 2);
    expect(ta.h).toBeCloseTo(2);
    expect(ta.w).toBeCloseTo(1.5);
    expect(ta.dx).toBeCloseTo(-1);
    expect(tb.dx).toBeCloseTo(1);
    expect(ta.dy).toBeCloseTo(0);
  });
  it('높이가 다르면 위아래로 비킨다', () => {
    const [ta, tb] = pairLayout(a, { ...b, top: 100 }, 2);
    expect(ta.dy).toBeCloseTo(-0.25);
    expect(tb.dy).toBeCloseTo(0.25);
  });
  it('두 칸을 둘러싼 사각형', () => {
    expect(pairCenter(a, b)).toEqual({ left: 100, top: 200, width: 700, height: 400 });
  });
});

describe('pairColumn', () => {
  it('가운데에서 오른쪽으로 각만큼(소수 칸)', () => {
    expect(pairColumn(15, 1.25, 0)).toBe(7);
    expect(pairColumn(15, 1.25, 0.25)).toBeCloseTo(10);
  });
});
