'use client';

import { useEffect, useMemo, useRef } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

// 실험 페이지 화면: 무대 + 오프닝 키트를 띄우고 window.__lab으로 정지 프레임·고정 구도를 찍게 한다.
// ?opening=O4-08이면 그 오프닝 안무(카드 자리는 실측값 window.__cards 또는 기본 추정), __lab.check(t)로 92편·석상 크기를 잰다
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
      const [{ createStage }, kitMod, demo, op, THREE, o5, o5cam, o5wide, o5app] = await Promise.all([
        import('../stage/createStage'),
        import('../stage/opening'),
        import('./demo'),
        import('../stage/opening/O4-08'),
        import('three'),
        import('../stage/opening/O5'),
        import('../stage/opening/O5cam'),
        import('../stage/opening/O5wide'),
        import('../stage/opening/O5app'),
      ]);
      if (cancelled) return;
      const isO5 = qs.get('opening') === 'O5';
      // ?opening=O5&cam=E1|E2: 실제 앱 안무(O5app, 들어가기 안 E1·E2). 입장 장면은 실험 페이지 무대 그대로
      const appEntry = isO5 && (qs.get('cam') === 'E1' || qs.get('cam') === 'E2') ? (qs.get('cam') as 'E1' | 'E2') : null;
      const opening = qs.get('opening') === 'O4-08' ? op.O4_08 : appEntry ? o5app.makeO5App(appEntry) : isO5 ? o5.O5 : null;
      const portraitGuess = window.innerWidth / window.innerHeight < 1.1;
      const run: import('../stage/opening/O4-08').OpeningRun = { pair: [0, 1], cards: null };
      let kit: import('../stage/opening').OpeningKit | null = null;
      const t0 = performance.now();
      const stage = createStage(canvas, {
        items: wallItems,
        intro: 'none',
        reducedMotion: false,
        compact,
        extend: (ctx) => {
          kit = kitMod.createOpeningKit(ctx, { posters, ...(opening ? { placement: opening.placement(portraitGuess) } : {}), ...(isO5 ? { statues: [], debris: 0 } : {}) });
          kit.choreograph = isO5 ? null : demo.demoChoreography;
          return kit;
        },
        onReady: () => void kit!.ready.then(() => (isO5 ? o5.O5.prepare(kit!) : undefined)).then(() => {
          const k = kit!;
          const still = qs.has('t') || qs.has('shot');
          if (still) stage.setPaused(true);
          // 실험용 덮어쓰기: window.__post(kit, t)가 있으면 안무 뒤에 부른다
          const post = () => (window as unknown as { __post?: (kk: typeof k, t: number) => void }).__post;
          // ?cam=A|B|C: O5 카메라 비교 클립(룩은 O5 그대로)
          const camV = isO5 ? (qs.get('cam') as import('../stage/opening/O5cam').CamVariant | null) : null;
          const chor = opening
            ? (t: number, kk: typeof k) => {
                if (appEntry) opening.choreograph(t, kk, run);
                else if (camV && ['P1', 'P2', 'T2b'].includes(camV)) o5wide.moveClip(camV as unknown as import('../stage/opening/O5wide').MoveVariant, t, kk, run);
                else if (camV && ['A2', 'T1', 'T2', 'T3', 'A3', 'A4'].includes(camV)) o5wide.wideClip(camV as unknown as import('../stage/opening/O5wide').WideVariant, t, kk, run);
                else if (camV) o5cam.camClip(camV, t, kk, run);
                else opening.choreograph(t, kk, run);
                post()?.(kk, t);
              }
            : demo.demoChoreography;
          if (opening) {
            opening.setup(k);
            opening.idle(k);
            k.choreograph = null;
            stage.renderAt(99);
            if (isO5) o5.beginO5(k);
            else op.beginO408(k);
            const cam = opening.handoffCamera(k);
            const vw = { w: window.innerWidth, h: window.innerHeight };
            const rects = (window as unknown as { __cards?: Rect[] }).__cards ?? defaultCards(vw.w, vw.h);
            run.cards = [op.cardSlot(rects[0], vw, cam), op.cardSlot(rects[1], vw, cam)];
          }
          const rc = new THREE.Raycaster();
          const lab = {
            /** 실험: A4 문구 끝 화면 좌표(NDC) */
            edges: () => o5wide.a4Edges(k),
            quality: compact ? 'mobile' : 'desktop',
            posters: posters.length,
            readyMs: Math.round(performance.now() - t0),
            kit: k,
            renderAt(t: number) {
              k.manual = true;
              k.time = t;
              k.choreograph = chor;
              stage.renderAt(99);
            },
            /** 오프닝 t초 검사: 92편 화면 안·판 짧은 변 px·가림, 석상 화면 높이 */
            check(t: number) {
              lab.renderAt(t);
              return checkFrame(THREE, k, rc);
            },
            shot(name: string) {
              k.manual = true;
              k.choreograph = demo.shotChoreography(name);
              k.time = 0;
              stage.renderAt(99);
            },
            play() {
              k.manual = false;
              k.choreograph = chor;
              k.start(-1e9);
              stage.setPaused(false);
            },
            /** 데모를 처음부터 재생하며 sec초 동안 평균 fps */
            fps(sec: number) {
              return new Promise<number>((resolve) => {
                k.manual = true;
                k.choreograph = chor;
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

type Rect = { x: number; y: number; w: number; h: number };

/** 대결 화면 카드 그림 자리 추정(실측 전 기본값, px). 실측은 window.__cards로 덮어쓴다 */
function defaultCards(w: number, h: number): Rect[] {
  if (w < 700) {
    const cw = (w - 16 * 2 - 12) / 2;
    const ch = (cw * 4) / 3;
    const y = h * 0.42 - ch / 2;
    return [
      { x: 16, y, w: cw, h: ch },
      { x: w - 16 - cw, y, w: cw, h: ch },
    ];
  }
  const ch = Math.min(440, Math.max(260, h - 64 - 292));
  const cw = (ch * 3) / 4;
  const y = 64 + 16 + 87 + 32;
  return [
    { x: w / 2 - 38 - cw, y, w: cw, h: ch },
    { x: w / 2 + 38, y, w: cw, h: ch },
  ];
}

/** 지금 그린 장면 검사: 92편이 모두 화면 안인지, 판 짧은 변(px), 석상·트로피에 가린 판 수, 석상 화면 높이 비율 */
function checkFrame(THREE: typeof import('three'), k: import('../stage/opening').OpeningKit, rc: import('three').Raycaster) {
  const cam = k.ctx.camera;
  cam.updateMatrixWorld();
  const W = window.innerWidth;
  const H = window.innerHeight;
  const out: Record<string, unknown> = {};
  const f = k.posters;
  if (f) {
    const blockers: import('three').Object3D[] = [];
    for (const s of Object.values(k.statues)) if (s?.mesh?.visible) blockers.push(s.mesh);
    k.ctx.trophy.traverse((o) => {
      if ((o as import('three').Mesh).isMesh && o.visible) blockers.push(o);
    });
    const corners: [number, number][] = [[-0.47, -0.627], [0.47, -0.627], [-0.47, 0.627], [0.47, 0.627], [0, 0]];
    let inView = 0;
    let minPx = 1e9;
    let occluded = 0;
    let topPx = 1e9;
    const occ: number[] = [];
    for (let i = 0; i < f.count; i++) {
      const s = f.slots[i];
      let all = true;
      const px: { x: number; y: number }[] = [];
      let hidden = false;
      for (const [cx, cy] of corners) {
        const p = new THREE.Vector3(cx * s.s, cy * s.s, 0).applyQuaternion(s.q).add(s.p);
        const n = p.clone().project(cam);
        if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || n.z > 1) all = false;
        px.push({ x: ((n.x + 1) / 2) * W, y: ((1 - n.y) / 2) * H });
        const dir = p.clone().sub(cam.position);
        const dist = dir.length();
        rc.set(cam.position, dir.normalize());
        rc.far = dist - 0.1;
        if (rc.intersectObjects(blockers, false).length > 0) hidden = true;
      }
      for (const q of px) topPx = Math.min(topPx, q.y);
      if (all) inView++;
      if (hidden) {
        occluded++;
        occ.push(i);
      }
      const wpx = Math.hypot(px[1].x - px[0].x, px[1].y - px[0].y);
      const hpx = Math.hypot(px[2].x - px[0].x, px[2].y - px[0].y);
      minPx = Math.min(minPx, wpx, hpx);
    }
    Object.assign(out, { visible: f.group.visible, inView, count: f.count, minPx: Math.round(minPx), topPx: Math.round(topPx), occluded, occ: occ.slice(0, 12) });
  }
  const st: Record<string, number> = {};
  for (const [id, s] of Object.entries(k.statues)) {
    if (!s?.mesh) continue;
    s.mesh.geometry.computeBoundingBox();
    const bb = s.mesh.geometry.boundingBox!.clone().applyMatrix4(s.mesh.matrixWorld);
    let y0 = 1e9;
    let y1 = -1e9;
    let x0 = 1e9;
    let x1 = -1e9;
    for (let c = 0; c < 8; c++) {
      const p = new THREE.Vector3(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).project(cam);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
    }
    const onScreen = x1 > -1 && x0 < 1 && y1 > -1 && y0 < 1 && s.mesh.visible;
    st[id] = onScreen ? Math.round(((Math.min(y1, 1) - Math.max(y0, -1)) / 2) * 100) / 100 : 0;
  }
  out.statueH = st;
  out.cam = { pos: cam.position.toArray().map((v) => Math.round(v * 100) / 100), fov: Math.round(cam.fov * 10) / 10 };
  return out;
}
