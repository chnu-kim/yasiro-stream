'use client';

import { useEffect, useMemo, useRef } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

type Rect = { x: number; y: number; width: number; height: number };
/** 대결 화면 카드 그림 자리(px). 1568×764·390×844에서 잰 값(?opening 이음 확인용) */
const CARD_RECTS: Record<'wide' | 'tall', [Rect, Rect]> = {
  wide: [
    { x: 440, y: 190, width: 306, height: 408 },
    { x: 822, y: 190, width: 306, height: 408 },
  ],
  tall: [
    { x: 24, y: 250, width: 160, height: 213 },
    { x: 206, y: 250, width: 160, height: 213 },
  ],
};

// 실험 페이지 화면: 무대 + 오프닝 키트를 띄우고 window.__lab으로 정지 프레임·고정 구도를 찍게 한다.
// ?opening=O4-07이면 등록부의 안무(첫 판 = 포스터 0·1번, 카드 자리 = CARD_RECTS)를 재생한다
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
          return { id: e.id, name: e.name, no: e.no, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url), photo: m.kind === 'photo' };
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
      const [{ createStage }, kitMod, demo, reg, THREE] = await Promise.all([
        import('../stage/createStage'),
        import('../stage/opening'),
        import('./demo'),
        import('../opening/registry'),
        import('three'),
      ]);
      if (cancelled) return;
      const op = qs.has('opening') ? (reg.OPENINGS[qs.get('opening')!] ?? null) : null;
      const portrait = window.innerWidth / window.innerHeight < 1.1;
      let kit: import('../stage/opening').OpeningKit | null = null;
      const t0 = performance.now();
      const run: import('../opening/registry').OpeningRun = {
        pair: [0, 1],
        cards: null,
        portrait,
        // 입장 대기 자리(createStage CAM_JUDGE·LOOK_JUDGE). 화각은 무대가 정한 값을 준비 뒤에 읽는다
        from: { pos: new THREE.Vector3(0, 5.0, 19.8), look: new THREE.Vector3(0, 4.85, 0), fov: 34 },
      };
      const opChoreo = op
        ? (t: number, k: import('../stage/opening').OpeningKit) => {
            op.choreograph(t, k, run);
            if (!run.cards) {
              const path = op.path(k, run);
              run.cards = reg.cardSlots(path, op.handoffAt, CARD_RECTS[portrait ? 'tall' : 'wide'], { width: window.innerWidth, height: window.innerHeight }, k.camera.portraitFov);
            }
          }
        : demo.demoChoreography;
      const stage = createStage(canvas, {
        items: wallItems,
        intro: 'none',
        reducedMotion: false,
        compact,
        extend: (ctx) => {
          kit = kitMod.createOpeningKit(ctx, { posters, placement: op?.placement?.(portrait) });
          kit.choreograph = op ? (_t, k) => op.dormant(k) : demo.demoChoreography;
          return kit;
        },
        onReady: () =>
          void kit!.ready.then(() => {
            const k = kit!;
            const still = qs.has('t') || qs.has('shot');
            if (still) stage.setPaused(true);
            const lab = {
              quality: compact ? 'mobile' : 'desktop',
              posters: posters.length,
              readyMs: Math.round(performance.now() - t0),
              kit: k,
              run,
              renderAt(t: number) {
                k.manual = true;
                k.time = t;
                k.choreograph = opChoreo;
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
                k.choreograph = opChoreo;
                k.start(-1e9);
                stage.setPaused(false);
              },
              /** 92편 판 네 모서리가 모두 화면 안인지(밖으로 나간 모서리 수), 판 그림 짧은 변(px) 최솟값 */
              postersInView() {
                const f = k.posters;
                if (!f) return null;
                const cam = k.ctx.camera;
                cam.updateMatrixWorld();
                let out = 0;
                let minPx = Infinity;
                const v = new THREE.Vector3();
                for (let i = 0; i < f.count; i++) {
                  const s = f.slots[i];
                  const hw = s.s * 0.47;
                  const hh = (s.s / 0.75) * 0.47;
                  const pts: [number, number][] = [];
                  for (const [dx, dy] of [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, 1],
                  ]) {
                    v.set(dx * hw, dy * hh, 0).applyQuaternion(s.q).add(s.p).project(cam);
                    if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) out++;
                    pts.push([v.x, v.y]);
                  }
                  const wpx = (Math.hypot(pts[1][0] - pts[0][0], (pts[1][1] - pts[0][1]) * (window.innerHeight / window.innerWidth)) * window.innerWidth) / 2;
                  const hpx = (Math.hypot((pts[2][0] - pts[1][0]) * (window.innerWidth / window.innerHeight), pts[2][1] - pts[1][1]) * window.innerHeight) / 2;
                  minPx = Math.min(minPx, wpx, hpx);
                }
                // 가림: 판 가운데 → 카메라 광선이 석상·트로피에 먼저 닿는가
                const ray = new THREE.Raycaster();
                const blockers: import('three').Object3D[] = [k.ctx.trophy];
                for (const st of Object.values(k.statues)) if (st?.mesh) blockers.push(st.mesh);
                let hidden = 0;
                const dir = new THREE.Vector3();
                for (let i = 0; i < f.count; i++) {
                  const p = f.slots[i].p;
                  dir.copy(p).sub(cam.position);
                  const d = dir.length();
                  ray.set(cam.position, dir.normalize());
                  ray.far = d - 0.2;
                  if (ray.intersectObjects(blockers, true).length > 0) hidden++;
                }
                return { outCorners: out, minPx: Math.round(minPx), hidden };
              },
              /** 처음부터 재생하며 sec초 동안 평균 fps */
              fps(sec: number) {
                return new Promise<number>((resolve) => {
                  k.manual = true;
                  k.choreograph = opChoreo;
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
