'use client';

import { useEffect, useRef, useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { stageTextureUrl } from '@/lib/awards/orbit';
import { currentMatch } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import type { BracketLaunch as Ctl, BracketSlot } from './stage/d3-04';
import styles from './awards.module.css';

// 출발 3차 D3-04 거친 시안: '시작하기' 순간 화면 전체를 덮는 3D 대진판. 대결 화면(MatchScreen)은 대진이 오면 바로 아래에 붙고,
// 끝(인계)에서 이 무대는 대결 화면 뒤 배경으로 내려간다(data-phase="back"). 장식이라 aria-hidden.
export default function BracketLaunch({ run, byId }: { run: TournamentState | null; byId: ReadonlyMap<string, AwardEntry> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctlRef = useRef<Ctl | null>(null);
  const [phase, setPhase] = useState<'front' | 'back'>('front');
  const [loaded, setLoaded] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let disposed = false;
    import('./stage/d3-04').then(({ createBracketLaunch }) => {
      if (disposed) return;
      ctlRef.current = createBracketLaunch(canvas, {
        compact: window.matchMedia('(max-width: 640px)').matches,
        getTargets: () => {
          const els = document.querySelectorAll(`[data-screen="match"] .${styles.cardCover}`);
          if (els.length < 2) return null;
          const r = (el: Element) => {
            const b = el.getBoundingClientRect();
            return { x: b.left, y: b.top, w: b.width, h: b.height };
          };
          return { a: r(els[0]), b: r(els[1]) };
        },
        onHandoff: () => setPhase('back'),
      });
      setLoaded(true);
    });
    return () => {
      disposed = true;
      ctlRef.current?.dispose();
      ctlRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctl = ctlRef.current;
    if (!loaded || ctl === null || run === null || sent.current) return;
    sent.current = true;
    ctl.setRun(displaySlots(run, byId, ctl.firstPair()));
  }, [loaded, run, byId]);

  return (
    <div className={styles.bracketLaunch} data-phase={phase} data-bracket-front={phase === 'front' || undefined} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}

/** 대진 첫 16칸(8판)을 표시 칸으로. 첫 판은 firstPair 자리(a 왼쪽, b 오른쪽), 나머지 판은 순서대로 채운다 */
function displaySlots(run: TournamentState, byId: ReadonlyMap<string, AwardEntry>, firstPair: number): (BracketSlot | null)[] {
  const slots = run.bracket.slots;
  const first = currentMatch(run);
  const matches: [string | null, string | null][] = [];
  for (let i = 0; i + 1 < slots.length; i += 2) matches.push([slots[i], slots[i + 1]]);
  const firstIdx = first === null ? 0 : matches.findIndex(([a, b]) => a === first.a && b === first.b);
  const head = firstIdx < 0 ? matches[0] : matches[firstIdx];
  const rest = matches.filter((_, i) => i !== (firstIdx < 0 ? 0 : firstIdx));
  const pairs: [string | null, string | null][] = [];
  const total = Math.min(8, matches.length);
  let ri = 0;
  for (let p = 0; p < 8; p++) {
    if (p === firstPair) pairs.push(head);
    else if (ri < rest.length && pairs.length < 8 && p < Math.max(total, 8)) pairs.push(rest[ri++] ?? [null, null]);
    else pairs.push([null, null]);
  }
  const toSlot = (id: string | null): BracketSlot | null => {
    if (id === null) return null;
    const e = byId.get(id);
    if (e === undefined) return null;
    const m = stillMedia(e);
    return { url: m.kind === 'specimen' ? null : stageTextureUrl(m.url) };
  };
  return pairs.flatMap(([a, b]) => [toSlot(a), toSlot(b)]);
}
