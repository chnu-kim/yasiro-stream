import { describe, expect, it } from 'vitest';
import { atlasGrid } from './atlas';

describe('atlasGrid', () => {
  it('칸은 게임 수와 상관없이 3:4다(133편에서 정사각형 칸이 되어 판 그림이 1.33배 잘렸다)', () => {
    for (const n of [1, 24, 92, 133, 200, 338]) {
      for (const size of [2048, 4096]) {
        const g = atlasGrid(n, size, 3 / 4);
        expect(g.ch).toBe(Math.floor(g.cw / (3 / 4)));
        expect(g.cols * g.cw).toBeLessThanOrEqual(size);
        expect(g.rows * g.ch).toBeLessThanOrEqual(size);
        expect(g.cols * g.rows).toBeGreaterThanOrEqual(n);
        expect(g.rows).toBe(Math.ceil(n / g.cols));
      }
    }
  });

  it('들어가는 칸 중 가장 큰 칸을 고른다', () => {
    // 92편: 12열 × 8줄, 칸 341×454(예전 배치와 같다)
    expect(atlasGrid(92, 4096, 3 / 4)).toEqual({ cols: 12, rows: 8, cw: 341, ch: 454 });
    // 133편: 14열 × 10줄, 칸 292×389
    expect(atlasGrid(133, 4096, 3 / 4)).toEqual({ cols: 14, rows: 10, cw: 292, ch: 389 });
    // 한 칸 더 크게(13열)는 11줄 × 420 = 4620으로 넘친다
    const g13 = Math.floor(4096 / 13);
    expect(Math.ceil(133 / 13) * Math.floor(g13 / (3 / 4))).toBeGreaterThan(4096);
  });

  it('게임이 없어도 한 칸은 둔다', () => {
    expect(atlasGrid(0, 2048, 3 / 4)).toEqual(atlasGrid(1, 2048, 3 / 4));
    // 한 열은 세로(2048 / 0.75)가 넘쳐 두 열
    expect(atlasGrid(1, 2048, 3 / 4)).toEqual({ cols: 2, rows: 1, cw: 1024, ch: 1365 });
  });
});
