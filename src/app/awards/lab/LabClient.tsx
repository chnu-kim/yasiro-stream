'use client';

import { useEffect, useMemo, useRef } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';
import type { CardRect } from '../opening/registry';
import type { OpeningController } from '../opening/runtime';
import type { PosterItem } from '../stage/opening';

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
          return { id: e.id, name: e.name, no: e.no, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url), kind: m.kind === 'photo' ? ('photo' as const) : ('poster' as const) };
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
      const openingId = qs.get('opening');
      if (openingId) {
        const d = await runOpeningLab(canvas, openingId, compact, wallItems, posters, createStage, qs);
        if (cancelled) d();
        else dispose = d;
        return;
      }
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

/** 대결 화면 카드 그림 상자(화면 비율). 1568×764·390×844 대결 화면에서 잰 값 */
const LAB_CARDS: Record<'wide' | 'tall', [CardRect, CardRect]> = {
  wide: [
    { cx: 0.378, cy: 0.527, w: 0.195, h: 0.534 },
    { cx: 0.622, cy: 0.527, w: 0.195, h: 0.534 },
  ],
  tall: [
    { cx: 0.27, cy: 0.45, w: 0.4, h: 0.25 },
    { cx: 0.73, cy: 0.45, w: 0.4, h: 0.25 },
  ],
};

/** ?opening=O4-xx: 등록부 안무를 실제 실행기(runtime)로 띄운다. pair = 포스터 0·1번, cards = LAB_CARDS */
async function runOpeningLab(
  canvas: HTMLCanvasElement,
  id: string,
  compact: boolean,
  wallItems: { id: string; url: string }[],
  posters: PosterItem[],
  createStage: typeof import('../stage/createStage').createStage,
  qs: URLSearchParams,
): Promise<() => void> {
  const [{ OPENINGS }, { createOpeningExtension }, { slotOnScreen }, THREE] = await Promise.all([
    import('../opening/registry'),
    import('../opening/runtime'),
    import('../opening/handoff'),
    import('three'),
  ]);
  const opening = OPENINGS[id];
  let ctrl: OpeningController | null = null;
  const t0 = performance.now();
  const stage = createStage(canvas, {
    items: wallItems,
    intro: 'none',
    reducedMotion: false,
    compact,
    extend: (ctx) => {
      const made = createOpeningExtension(ctx, opening, posters);
      ctrl = made.ctrl;
      return made.ext;
    },
    onReady: () =>
      void ctrl!.ready.then(() => {
        const c = ctrl!;
        const begin = () => {
          if (c.phase === 'running') return;
          c.start();
          c.setPair([0, 1]);
          c.setCards(LAB_CARDS[c.run.portrait ? 'tall' : 'wide']);
        };
        const lab = {
          readyMs: Math.round(performance.now() - t0),
          kit: c.kit,
          ctrl: c,
          length: opening.length,
          renderAt(t: number) {
            begin();
            c.manual = true;
            c.time = t;
            stage.renderAt(99);
          },
          /** 지금 카메라로 92편 판 전부가 화면 안인지, 가장 작은 짧은 변(px), 석상에 가린 판 수 */
          allInView() {
            const k = c.kit;
            const f = k.posters!;
            const cam = k.ctx.camera;
            const H = canvas.clientHeight;
            let all = true;
            let minPx = 1e9;
            let hidden = 0;
            let byTrophy = 0;
            const meshes = Object.values(k.statues).flatMap((s) => (s?.mesh ? [s.mesh] : []));
            const rc = new THREE.Raycaster();
            const dir = new THREE.Vector3();
            for (const s of f.slots) {
              const r = slotOnScreen(cam, s, H);
              if (!r.inView) all = false;
              minPx = Math.min(minPx, r.shortPx);
              dir.copy(s.p).sub(cam.position);
              const d = dir.length();
              rc.set(cam.position, dir.normalize());
              rc.far = d - 0.3;
              if (rc.intersectObjects(meshes, false).length > 0) hidden++;
              // 트로피에 가린 판(판 네 귀퉁이 중 하나라도)
              for (const [x, y] of [[-0.4, -0.55], [0.4, -0.55], [0.4, 0.55], [-0.4, 0.55]] as const) {
                const corner = new THREE.Vector3(x * s.s, y * s.s, 0).applyQuaternion(s.q).add(s.p);
                dir.copy(corner).sub(cam.position);
                const dc = dir.length();
                rc.set(cam.position, dir.normalize());
                rc.far = dc - 0.3;
                if (rc.intersectObject(k.ctx.trophy, true).length > 0) {
                  byTrophy++;
                  break;
                }
              }
            }
            return { all, minPx: Math.round(minPx), hidden, byTrophy };
          },
          play() {
            begin();
            c.manual = false;
            c.time = 0;
            stage.setPaused(false);
          },
        };
        (window as unknown as { __lab: typeof lab }).__lab = lab;
        stage.setPaused(true);
        if (qs.has('t')) lab.renderAt(Number(qs.get('t')));
      }),
  });
  return () => stage.dispose();
}
