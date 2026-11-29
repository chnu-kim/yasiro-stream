import { describe, expect, it } from 'vitest';
import { bracketFloorLayout, segTiming, solveFinalCamera, D304 } from './launch.ts';

const opts = { cardW: 1, cardH: 4 / 3, gap: 0.25, pairGap: 0.6, level: 0.7 };

describe('bracketFloorLayout', () => {
  it('한 줄 16칸: 카드 16, 줄 15판×3 + 받침 줄 1', () => {
    const l = bracketFloorLayout(16, { ...opts, sides: 1 });
    expect(l.cards).toHaveLength(16);
    expect(l.segs).toHaveLength(46);
    expect(l.rounds).toBe(4);
    expect(l.segs.filter((s) => s.round === 0)).toHaveLength(24);
    expect(l.champion.z).toBeLessThan(0);
  });
  it('두 줄 16칸: 앞 8 · 뒤 8, 받침은 가운데', () => {
    const l = bracketFloorLayout(16, { ...opts, sides: 2 });
    expect(l.cards.filter((c) => c.flip)).toHaveLength(8);
    expect(l.segs).toHaveLength(44);
    expect(l.champion).toEqual({ x: 0, z: 0 });
  });
  it('작은 대진은 한 줄', () => {
    const l = bracketFloorLayout(4, { ...opts, sides: 2 });
    expect(l.cards.every((c) => !c.flip)).toBe(true);
  });
});

describe('segTiming', () => {
  it('16강 줄은 착지 때, 결승은 3.3초', () => {
    const l = bracketFloorLayout(16, { ...opts, sides: 1 });
    const s0 = l.segs.find((s) => s.round === 0)!;
    expect(segTiming(s0, 4, () => 1).start).toBe(1);
    const fin = l.segs.find((s) => s.round === 3)!;
    expect(segTiming(fin, 4, () => 1).start).toBe(D304.final);
  });
});

describe('solveFinalCamera', () => {
  it('화면 가운데 칸이면 카메라가 카드 가운데 앞', () => {
    const c = solveFinalCamera({
      vw: 1000,
      vh: 800,
      fovDeg: 40,
      a: { x: 300, y: 300, w: 180, h: 240 },
      b: { x: 520, y: 300, w: 180, h: 240 },
      cardW: 1,
      cardH: 4 / 3,
      centerX: 2,
      floorY: 0,
      plane: 5,
    });
    expect(c.x).toBeCloseTo(2);
    expect(c.y).toBeCloseTo(240 / 180 / 2 + (420 - 400) / 180);
    expect(c.z).toBeGreaterThan(5);
  });
});
