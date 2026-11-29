'use client';

import { useEffect, useMemo, useRef } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

// 실험 페이지 화면: 무대 + 오프닝 키트를 띄우고 window.__lab으로 정지 프레임·고정 구도를 찍게 한다

/** 대결 화면 카드 그림 상자(px). 1568×764·390×844에서 잰 값을 화면 크기에 맞춘다(실험 페이지 전용) */
const LAB_CARDS = {
  desktop: (vw: number, vh: number) => {
    const ch = Math.min(440, Math.max(260, vh - 64 - 292));
    const cw = (ch * 3) / 4;
    const top = 64 + 16 + (vh - 64 - 80 - (87 + 32 + ch + 90)) / 2 + 87 + 32;
    const x0 = (vw - (cw * 2 + 76)) / 2;
    return { a: { x: x0, y: top, w: cw, h: ch }, b: { x: x0 + cw + 76, y: top, w: cw, h: ch }, viewW: vw, viewH: vh };
  },
  mobile: (vw: number, vh: number) => {
    const cw = (vw - 16 * 2 - 16) / 2;
    const ch = (cw * 4) / 3;
    const top = vh * 0.3;
    return { a: { x: 16, y: top, w: cw, h: ch }, b: { x: 16 + cw + 16, y: top, w: cw, h: ch }, viewW: vw, viewH: vh };
  },
};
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
      const [{ createStage }, kitMod, demo, o411, ctlMod] = await Promise.all([
        import('../stage/createStage'),
        import('../stage/opening'),
        import('./demo'),
        import('../opening/O4-11'),
        import('../opening/controller'),
      ]);
      // ?opening=O4-11: 실제 오프닝 안무(대진 쌍 = 포스터 0·1번, 카드 자리 = 대결 화면에서 잰 상수)
      const openingMode = qs.get('opening') === 'O4-11';
      const ctl = new ctlMod.OpeningController();
      let handle: import('../opening/O4-11').O411Handle | null = null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cards = vw < 700 ? LAB_CARDS.mobile(vw, vh) : LAB_CARDS.desktop(vw, vh);
      if (cancelled) return;
      let kit: import('../stage/opening').OpeningKit | null = null;
      const t0 = performance.now();
      const stage = createStage(canvas, {
        items: wallItems,
        intro: 'none',
        reducedMotion: false,
        compact,
        extend: (ctx) => {
          if (openingMode) {
            const portrait = canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.1;
            kit = kitMod.createOpeningKit(ctx, { posters, placement: o411.o411Placement(portrait), debris: 0 });
            handle = o411.attachO411(kit, ctl);
            kit.choreograph = handle.choreograph;
            return kit;
          }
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
              if (handle) {
                ctl.run = { pair: [0, 1], cards, drawn: true };
                handle.seek(t);
                stage.renderAt(99);
                return;
              }
              k.manual = true;
              k.time = t;
              k.choreograph = demo.demoChoreography;
              stage.renderAt(99);
            },
            /** 오프닝 92편 검사(?opening): 시각 t에 화면 안 판 수·가장 작은 판 변(px) */
            check(t: number) {
              return handle?.check(t) ?? null;
            },
            shot(name: string) {
              k.manual = true;
              k.choreograph = demo.shotChoreography(name);
              k.time = 0;
              stage.renderAt(99);
            },
            play() {
              if (handle) {
                ctl.run = { pair: [0, 1], cards, drawn: true };
                handle.start();
                stage.setPaused(false);
                return;
              }
              k.manual = false;
              k.choreograph = demo.demoChoreography;
              k.start(-1e9);
              stage.setPaused(false);
            },
            /** 데모를 처음부터 재생하며 sec초 동안 평균 fps */
            fps(sec: number) {
              return new Promise<number>((resolve) => {
                k.manual = true;
                if (handle) {
                  let n = 0;
                  const s = performance.now();
                  const tick = (now: number) => {
                    ctl.run = { pair: [0, 1], cards, drawn: true };
                    handle!.seek(((now - s) / 1000) % o411.O4_11.length);
                    stage.renderAt(99);
                    n++;
                    if (now - s < sec * 1000) requestAnimationFrame(tick);
                    else resolve((n * 1000) / (now - s));
                  };
                  requestAnimationFrame(tick);
                  return;
                }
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
          if (openingMode && qs.has('t')) lab.renderAt(Number(qs.get('t')));
          else if (openingMode) lab.play();
          else if (qs.has('shot')) lab.shot(qs.get('shot')!);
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
