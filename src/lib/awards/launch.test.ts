import { describe, expect, it } from 'vitest';
import {
  fanAngles,
  avoidItems,
  beatLevel,
  bezier,
  cardPlacement,
  glide,
  knotProgress,
  launchFade,
  travelKnots,
  HANDOFF_FADE,
  LAUNCH_TIMELINES,
  launchClock,
  launchKind,
  launchPhase,
  macroLevels,
  MACRO_LIGHT,
  pairCenter,
  pairColumn,
  pairLayout,
  poolFalloff,
  smootherstep,
  STAGE_FADE,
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
  it('매크로는 4초 이하, 컷 뒤 0.6초는 새 빛 없이 내려가기만, 그 뒤 1초 안쪽마다 새 빛', () => {
    expect(full.pullAt - full.macroAt).toBeLessThanOrEqual(4);
    expect(full.beats).toHaveLength(4);
    expect(full.beats[0] - full.macroAt).toBeGreaterThanOrEqual(0.6);
    full.beats.forEach((b, i) => {
      expect(b).toBeGreaterThanOrEqual(full.macroAt);
      expect(b + 0.5).toBeLessThanOrEqual(full.pullAt);
      if (i > 0) {
        expect(b - full.beats[i - 1]).toBeGreaterThanOrEqual(0.7);
        expect(b - full.beats[i - 1]).toBeLessThanOrEqual(1);
      }
    });
  });
  it('순서: 매크로 → 물러남 → 조명 → 모임 → 초점 → 웅덩이 → 정지 → 대결 화면 → 물러남 → 끝', () => {
    for (const tl of [full, short]) {
      expect(Math.max(tl.macroAt, 0)).toBeLessThanOrEqual(tl.pullAt);
      expect(tl.pullAt).toBeLessThanOrEqual(tl.lightsAt);
      expect(tl.lightsAt).toBeLessThan(tl.gatherAt);
      expect(tl.focusAt).toBeLessThanOrEqual(tl.focusEnd);
      expect(tl.gatherAt).toBeLessThan(tl.poolAt);
      expect(tl.poolAt).toBeLessThan(tl.arriveAt);
      expect(tl.arriveAt).toBeLessThan(tl.handoffAt);
      expect(tl.handoffAt).toBeLessThan(tl.fadeAt);
      expect(tl.fadeAt).toBeLessThan(tl.endAt);
    }
  });
  it('웅덩이는 정지 0.6초 전, 글자는 정지 뒤에, 무대는 글자가 다 오른 뒤 천천히 물러난다', () => {
    expect(full.arriveAt - full.poolAt).toBeCloseTo(0.6);
    expect(full.fadeAt - full.handoffAt).toBeGreaterThanOrEqual(HANDOFF_FADE);
    for (const tl of [full, short]) expect(tl.endAt - tl.fadeAt).toBeLessThanOrEqual(STAGE_FADE + 0.01);
  });
  it('벽·스포트라이트는 7초 전에 오르기 시작한다(트로피가 빠지기 전)', () => {
    expect(full.gatherAt).toBeLessThan(7);
    expect(full.lightsAt).toBeGreaterThanOrEqual(6);
  });
  it('건너뛰기는 2초 뒤', () => {
    expect(full.skipAt).toBe(2);
  });
});

describe('launchFade', () => {
  it('막을 내리기까지 무대가 물러나는 시간', () => {
    expect(launchFade('full')).toBeCloseTo(1.2);
    expect(launchFade('short')).toBeCloseTo(0.75);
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
    expect(launchPhase(11.2, full)).toBe('travel');
    expect(launchPhase(12, full)).toBe('handoff');
    expect(launchPhase(13.5, full)).toBe('fade');
    expect(launchPhase(14.5, full)).toBe('done');
  });
  it('짧은 판은 매크로 없이 바로 이동', () => {
    expect(launchPhase(0, short)).toBe('travel');
    expect(launchPhase(2.2, short)).toBe('handoff');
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
  it('macroLevels: 컷 순간은 거의 어둠, 비트마다 오르기만, 다 켜지면 예산 끝값', () => {
    const at0 = macroLevels(full.macroAt, full);
    expect(at0).toEqual({ rim: 0, line1: 0, line2: 0, sheen: 0, env: MACRO_LIGHT.envBase, back: 0 });
    let prev = at0;
    for (let t = full.macroAt; t <= full.pullAt; t += 0.05) {
      const cur = macroLevels(t, full);
      for (const k of Object.keys(cur) as (keyof typeof cur)[]) expect(cur[k]).toBeGreaterThanOrEqual(prev[k] - 1e-12);
      prev = cur;
    }
    const end = macroLevels(full.pullAt, full);
    expect(end.rim).toBe(1);
    expect(end.line1).toBeCloseTo(0.8);
    expect(end.line2).toBeCloseTo(0.7);
    expect(end.sheen).toBeCloseTo(MACRO_LIGHT.sheen);
    expect(end.env).toBeCloseTo(MACRO_LIGHT.envBase + MACRO_LIGHT.envSteps.reduce((a, b) => a + b, 0));
    expect(end.back).toBeCloseTo(MACRO_LIGHT.back);
    // 반사선 하나가 켜지는 동안 다음 반사선은 아직 꺼져 있다(한 비트에 빛 하나)
    const mid = macroLevels(full.beats[1] + 0.25, full);
    expect(mid.line1).toBeGreaterThan(0);
    expect(mid.line2).toBe(0);
  });
  it('macroLevels: 짧은 판(비트 없음)은 바탕 환경만', () => {
    expect(macroLevels(5, short)).toEqual({ rim: 0, line1: 0, line2: 0, sheen: 0, env: MACRO_LIGHT.envBase, back: 0 });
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

describe('knotProgress · travelKnots', () => {
  const k: [number, number][] = [
    [0, 0],
    [1, 0.5],
    [3, 0.6],
    [4, 1],
  ];
  it('매듭을 지나고 양 끝 밖은 잘린다', () => {
    expect(knotProgress(-1, k)).toBe(0);
    expect(knotProgress(1, k)).toBeCloseTo(0.5);
    expect(knotProgress(3, k)).toBeCloseTo(0.6);
    expect(knotProgress(9, k)).toBe(1);
    expect(knotProgress(0, [])).toBe(0);
  });
  it('단조: 되돌아가지 않고, 중간 매듭에서 서지 않는다', () => {
    let prev = -1;
    for (let t = 0; t <= 4; t += 0.01) {
      const u = knotProgress(t, k);
      expect(u).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = u;
    }
    expect(knotProgress(1.01, k) - knotProgress(0.99, k)).toBeGreaterThan(0);
  });
  it('끝은 속도 0', () => {
    expect((knotProgress(4, k) - knotProgress(3.99, k)) / 0.01).toBeLessThan(0.05);
  });
  it('평평한 구간·급한 구간(기울기 제한)', () => {
    expect(knotProgress(1.5, [[0, 0], [1, 0.5], [2, 0.5], [3, 1]])).toBeCloseTo(0.5);
    const steep: [number, number][] = [[0, 0], [1, 0.01], [1.1, 0.99], [2, 1]];
    let prev = -1;
    for (let t = 0; t <= 2; t += 0.01) {
      const u = knotProgress(t, steep);
      expect(u).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = u;
    }
  });
  it('첫 방문: 넓은 화면(0.4)은 6.5~7초, 고개 돌림(0.4→0.6)은 1.5초 이상', () => {
    const f = travelKnots(LAUNCH_TIMELINES.full, 'full');
    expect(f).toHaveLength(6);
    expect(f[2][0]).toBeGreaterThanOrEqual(6.5);
    expect(f[2][0]).toBeLessThanOrEqual(7);
    expect(f[3][0] - f[2][0]).toBeGreaterThanOrEqual(1.5);
    expect(f[5]).toEqual([LAUNCH_TIMELINES.full.arriveAt, 1]);
    const s = travelKnots(LAUNCH_TIMELINES.short, 'short');
    expect(s[0]).toEqual([0, 0]);
    expect(s[5][0]).toBeCloseTo(LAUNCH_TIMELINES.short.arriveAt);
  });
});

describe('poolFalloff', () => {
  it('가운데 1, 멀수록 floor로', () => {
    expect(poolFalloff(0, 0, 1.5, 0.2)).toBe(1);
    expect(poolFalloff(1, 0, 1.5, 0.2)).toBeGreaterThan(poolFalloff(2, 1, 1.5, 0.2));
    expect(poolFalloff(30, 0, 1.5, 0.2)).toBeCloseTo(0.2);
  });
});

describe('avoidItems', () => {
  it('첫 판 두 게임이면 건너뛴다', () => {
    expect(avoidItems(3, [3, 9], 10)).toBe(8);
    expect(avoidItems(3, [3, 8], 10)).toBe(4);
    expect(avoidItems(3, [3, 8, 4], 10)).toBe(5);
    expect(avoidItems(2, [3, 8], 10)).toBe(2);
  });
  it('빈 칸·후보가 모자라면 그대로', () => {
    expect(avoidItems(-1, [3], 10)).toBe(-1);
    expect(avoidItems(1, [0, 1], 2)).toBe(1);
  });
});

describe('pairColumn', () => {
  it('가운데에서 오른쪽으로 각만큼(소수 칸)', () => {
    expect(pairColumn(15, 1.25, 0)).toBe(7);
    expect(pairColumn(15, 1.25, 0.25)).toBeCloseTo(10);
  });
});

describe('fanAngles (D3-12)', () => {
  it('접힌 부채는 모두 정면 가까이, 다 펼친 한 바퀴 뒤 0·1번은 정면 좌우', () => {
    const shut = fanAngles(16, 0, 0);
    expect(shut.every((a) => a === 0 || Math.abs(a) < 1e-12)).toBe(true);
    const done = fanAngles(16, 1, 1);
    expect(done[0] - Math.PI * 2).toBeCloseTo(-Math.PI / 16);
    expect(done[1] - Math.PI * 2).toBeCloseTo(Math.PI / 16);
    const set = new Set(fanAngles(16, 1, 0).map((a) => (((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).toFixed(4)));
    expect(set.size).toBe(16);
  });
});
