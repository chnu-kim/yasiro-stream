// TEMP(시안 전용, 머지 전에 지운다): ?fx=0|5|7|many 로 가짜 집계 네 상태를 그린다. D1 집계는 읽지 않는다.
import { stillMedia } from '@/lib/awards/media';
import type { TallyRow } from '@/lib/awards/rankings';
import type { AwardEntry } from '@/lib/awards/types';

export type Fixture = '0' | '5' | '7' | 'many';

export function parseFixture(v: string | string[] | undefined): Fixture | null {
  return v === '0' || v === '5' || v === '7' || v === 'many' ? v : null;
}

// [우승, 승, 패]. 그림 있는 게임부터 차례로 붙이고, many는 3번째 칸에 그림 없는 게임을 넣는다
const SHAPES: Record<Fixture, { runs: number; rows: [number, number, number][]; blankAt?: number }> = {
  '0': { runs: 0, rows: [] },
  // 운영 2026 부문(2026-12-15)과 같은 모양: 16강 우승 둘(4승 0패), 4강 우승 셋(2승 0패)
  '5': { runs: 5, rows: [[1, 4, 0], [1, 4, 0], [1, 2, 0], [1, 2, 0], [1, 2, 0]] },
  '7': { runs: 7, rows: [[2, 6, 0], [1, 4, 0], [1, 4, 1], [1, 3, 1], [1, 2, 0], [1, 2, 0]] },
  many: {
    runs: 34,
    blankAt: 2,
    rows: [
      [4, 15, 2], [3, 12, 1], [3, 11, 3], [2, 9, 2], [2, 8, 1], [2, 6, 2],
      [1, 6, 3], [1, 5, 2], [1, 5, 2], [1, 4, 1], [1, 4, 0], [1, 4, 0], [1, 3, 2], [1, 2, 0],
      [1, 2, 0], [1, 2, 0], [1, 2, 1], [1, 2, 0], [1, 4, 0], [1, 2, 0], [1, 4, 2], [1, 2, 0],
    ],
  },
};

export function fixtureRows(fx: Fixture, entries: readonly AwardEntry[]): { runs: number; rows: TallyRow[] } {
  const shape = SHAPES[fx];
  const pool = entries.filter((e) => e.divisions.includes('2026'));
  const pictured = pool.filter((e) => stillMedia(e).kind !== 'specimen');
  const blank = pool.filter((e) => stillMedia(e).kind === 'specimen');
  const picked: AwardEntry[] = [];
  let p = 0;
  for (let i = 0; i < shape.rows.length; i++) {
    picked.push(i === shape.blankAt && blank.length > 0 ? blank[0] : pictured[p++ % pictured.length]);
  }
  const rows = shape.rows.map(([championships, wins, losses], i) => ({ id: picked[i].id, appearances: championships + 1, championships, wins, losses }));
  return { runs: shape.runs, rows };
}
