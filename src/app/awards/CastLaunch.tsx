'use client';

import { useEffect, useRef, useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { stageTextureUrl } from '@/lib/awards/orbit';
import { currentMatch } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import type { CastLaunch as Ctl, CastSlot } from './stage/d3-14';
import styles from './awards.module.css';

// 출발 3차 D3-14 '금 주조' 거친 시안: '시작하기' 순간 화면 전체를 덮는 3D 주조 무대. 대결 화면(MatchScreen)은 대진이 오면 바로 아래에 붙고,
// 끝(인계)에서 이 무대는 대결 화면 뒤 배경으로 내려간다(data-phase="back"). 장식이라 aria-hidden.
// 층 CSS·Nav 숨김은 D3-04와 같은 훅(.bracketLaunch, data-bracket-front)을 쓴다.
export default function CastLaunch({ run, byId }: { run: TournamentState | null; byId: ReadonlyMap<string, AwardEntry> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctlRef = useRef<Ctl | null>(null);
  const [phase, setPhase] = useState<'front' | 'back'>('front');
  const [loaded, setLoaded] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let disposed = false;
    import('./stage/d3-14').then(({ createCastLaunch }) => {
      if (disposed) return;
      ctlRef.current = createCastLaunch(canvas, {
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
    const m = currentMatch(run);
    const toSlot = (id: string | null | undefined): CastSlot => {
      const e = id == null ? undefined : byId.get(id);
      if (e === undefined) return { url: null };
      const s = stillMedia(e);
      return { url: s.kind === 'specimen' ? null : stageTextureUrl(s.url) };
    };
    ctl.setPair(toSlot(m?.a), toSlot(m?.b));
  }, [loaded, run, byId]);

  return (
    <div className={styles.bracketLaunch} data-phase={phase} data-bracket-front={phase === 'front' || undefined} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
