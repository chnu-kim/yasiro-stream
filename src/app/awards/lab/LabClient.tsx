'use client';

import { useEffect, useMemo, useRef } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

// 실험 페이지 화면: 무대 + 오프닝 키트를 띄우고 window.__lab으로 정지 프레임·고정 구도를 찍게 한다
export default function LabClient({ entries }: { entries: readonly AwardEntry[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wallItems = useMemo(() => orbitItems(entries, 200).map((it) => ({ id: it.id, url: stageTextureUrl(it.url) })), [entries]);
  // 2026 부문 전부(그림 없는 게임은 이름 칸)
  const posters = useMemo(
    () =>
      entries
        .filter((e) => e.divisions.includes('2026'))
        .map((e) => {
          const m = stillMedia(e);
          return { id: e.id, name: e.name, no: e.no, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url) };
        }),
    [entries],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const qs = new URLSearchParams(location.search);
    const compact = qs.get('q') === 'mobile' || window.matchMedia('(max-width: 640px)').matches;
    let dispose = () => {};
    let cancelled = false;
    void (async () => {
      const [{ createStage }, kitMod, demo] = await Promise.all([import('../stage/createStage'), import('../stage/opening'), import('./demo')]);
      if (cancelled) return;
      let kit: import('../stage/opening').OpeningKit | null = null;
      const t0 = performance.now();
      const stage = createStage(canvas, {
        items: wallItems,
        intro: 'none',
        reducedMotion: false,
        compact,
        extend: (ctx) => {
          kit = kitMod.createOpeningKit(ctx, { posters });
          kit.choreograph = demo.demoChoreography;
          return kit;
        },
        onReady: () => void kit!.ready.then(() => {
          const k = kit!;
          const still = qs.has('t') || qs.has('shot');
          if (still) stage.setPaused(true);
          const lab = {
            quality: compact ? 'mobile' : 'desktop',
            posters: posters.length,
            readyMs: Math.round(performance.now() - t0),
            kit: k,
            renderAt(t: number) {
              k.manual = true;
              k.time = t;
              k.choreograph = demo.demoChoreography;
              stage.renderAt(99);
            },
            shot(name: string) {
              k.manual = true;
              k.choreograph = demo.shotChoreography(name);
              k.time = 0;
              stage.renderAt(99);
            },
            play() {
              k.manual = false;
              k.choreograph = demo.demoChoreography;
              k.start(-1e9);
              stage.setPaused(false);
            },
            /** 데모를 처음부터 재생하며 sec초 동안 평균 fps */
            fps(sec: number) {
              return new Promise<number>((resolve) => {
                k.manual = true;
                k.choreograph = demo.demoChoreography;
                let n = 0;
                const s = performance.now();
                const tick = (now: number) => {
                  k.time = (now - s) / 1000;
                  stage.renderAt(99);
                  n++;
                  if (now - s < sec * 1000) requestAnimationFrame(tick);
                  else resolve((n * 1000) / (now - s));
                };
                requestAnimationFrame(tick);
              });
            },
          };
          (window as unknown as { __lab: typeof lab }).__lab = lab;
          if (qs.has('shot')) lab.shot(qs.get('shot')!);
          else if (qs.has('t')) lab.renderAt(Number(qs.get('t')));
          else lab.play();
        }),
      });
      dispose = () => stage.dispose();
    })();
    return () => {
      cancelled = true;
      dispose();
    };
  }, [wallItems, posters]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', zIndex: 1000 }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />
    </div>
  );
}
