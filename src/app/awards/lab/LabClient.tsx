'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { photoCaption, stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

// 실험 페이지 화면: 무대 + 오프닝 키트를 띄우고 window.__lab으로 정지 프레임·고정 구도를 찍게 한다.
// ?opening=O4-14 = 그 안무(첫 판 = 포스터 0·1번, 카드 자리 = 잰 상수)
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
          return {
            id: e.id,
            name: e.name,
            no: e.no,
            url: m.kind === 'specimen' ? null : stageTextureUrl(m.url),
            kind: m.kind === 'photo' ? ('photo' as const) : ('poster' as const),
            caption: m.kind === 'photo' ? photoCaption(m.date, e.firstPlayed) : undefined,
          };
        }),
    [entries],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const qs = new URLSearchParams(location.search);
    const compact = qs.get('q') === 'mobile' || window.matchMedia('(max-width: 640px)').matches;
    const opening = qs.get('opening');
    let dispose = () => {};
    let cancelled = false;
    void (async () => {
      const [{ createStage }, kitMod, demo, o414] = await Promise.all([
        import('../stage/createStage'),
        import('../stage/opening'),
        import('./demo'),
        import('../stage/opening/O4-14'),
      ]);
      if (cancelled) return;
      let kit: import('../stage/opening').OpeningKit | null = null;
      const t0 = performance.now();
      const stage = createStage(canvas, {
        items: wallItems,
        intro: 'none',
        reducedMotion: false,
        compact,
        extend: (ctx) => {
          kit = kitMod.createOpeningKit(ctx, opening === 'O4-14' ? { posters, placement: o414.placementFor(canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.1) } : { posters });
          if (opening === 'O4-14') o414.extendO414(kit);
          kit.choreograph = demo.demoChoreography;
          return kit;
        },
        onReady: () => void kit!.ready.then(() => {
          const k = kit!;
          const labRun = { pair: [0, 1] as [number, number], rects: k.portrait ? o414.LAB_RECTS.mobile : o414.LAB_RECTS.desktop, ready: true };
          const choreo = opening === 'O4-14' ? (t: number, kk: typeof k) => o414.choreographO414(t, kk, labRun) : demo.demoChoreography;
          const still = qs.has('t') || qs.has('shot');
          if (still) stage.setPaused(true);
          const lab = {
            quality: compact ? 'mobile' : 'desktop',
            posters: posters.length,
            readyMs: Math.round(performance.now() - t0),
            kit: k,
            /** 안무 뒤에 덧씌울 값(원인 찾기용, 예: 광원 하나 끄기) */
            tweak: null as ((kk: typeof k) => void) | null,
            renderAt(t: number) {
              k.manual = true;
              k.time = t;
              k.choreograph = (tt, kk) => {
                choreo(tt, kk);
                lab.tweak?.(kk);
              };
              stage.renderAt(99);
            },
            /** 지금 장면에서 92편 판이 모두 화면 안인지, 가장 작은 판의 짧은 변(px), 석상에 가린 판 수(가운데·네 모서리 중 셋 이상) */
            posterCheck() {
              const f = k.posters!;
              const cam = k.ctx.camera;
              const W = innerWidth;
              const H = innerHeight;
              const ray = new THREE.Raycaster();
              const meshes: THREE.Object3D[] = [];
              for (const s of Object.values(k.statues)) if (s) s.group.traverse((o) => (o as THREE.Mesh).isMesh && o.visible && !((o as THREE.Mesh).material as THREE.ShaderMaterial).isShaderMaterial && meshes.push(o));
              // 트로피도 가린다(O4-14 손질: 92편 벽이 트로피 머리 뒤에 올 수 있다)
              k.ctx.trophy.traverse((o) => (o as THREE.Mesh).isMesh && o.visible && meshes.push(o));
              let out = 0;
              let minPx = 1e9;
              let occluded = 0;
              for (const sl of f.slots) {
                const hw = (sl.s * 0.94) / 2;
                const hh = hw / 0.75;
                const pts = [[0, 0], [-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]].map(([x, y]) => new THREE.Vector3(x, y, 0.04).applyQuaternion(sl.q).add(sl.p));
                const ndc = pts.map((p) => p.clone().project(cam));
                if (ndc.some((n) => Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || n.z > 1)) out++;
                const px = (n: THREE.Vector3) => [((n.x + 1) * W) / 2, ((1 - n.y) * H) / 2];
                const [a, b, c] = [px(ndc[1]), px(ndc[2]), px(ndc[3])];
                minPx = Math.min(minPx, Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
                let hid = 0;
                for (const p of pts) {
                  const d = p.clone().sub(cam.position);
                  const dist = d.length();
                  ray.set(cam.position, d.normalize());
                  ray.far = dist - 0.05;
                  if (ray.intersectObjects(meshes, false).length) hid++;
                }
                if (hid >= 3) occluded++;
              }
              return { n: f.count, out, minPx: Math.round(minPx), occluded };
            },
            /** 석상마다 화면 높이 대비 크기(투영한 경계 상자, 받침 제외) */
            statueCheck() {
              const cam = k.ctx.camera;
              const res: Record<string, number> = {};
              for (const [id, s] of Object.entries(k.statues)) {
                if (!s?.mesh) continue;
                const box = new THREE.Box3().setFromObject(s.mesh);
                let y0 = 9;
                let y1 = -9;
                for (let i = 0; i < 8; i++) {
                  const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
                  y0 = Math.min(y0, p.y);
                  y1 = Math.max(y1, p.y);
                }
                res[id] = Math.round(((Math.min(y1, 1) - Math.max(y0, -1)) / 2) * 100) / 100;
              }
              return res;
            },
            /** 월드 경계 상자(트로피·석상 메시·받침 포함 그룹) */
            boxes() {
              const r = (b: THREE.Box3) => ({ min: b.min.toArray().map((v) => Math.round(v * 100) / 100), max: b.max.toArray().map((v) => Math.round(v * 100) / 100) });
              const out: Record<string, unknown> = { trophy: r(new THREE.Box3().setFromObject(k.ctx.trophy)) };
              for (const [id, s] of Object.entries(k.statues)) if (s?.mesh) out[id] = r(new THREE.Box3().setFromObject(s.group));
              return out;
            },
            /** 안무 시각 t의 장면을 다른 카메라로(구도 잡기용) */
            view(t: number, pos: [number, number, number], look: [number, number, number], fov = 34) {
              k.manual = true;
              k.time = t;
              k.choreograph = (tt, kk) => {
                choreo(tt, kk);
                kk.camera.path = new kitMod.CameraPath([{ t: 0, pos, look, fov }, { t: 99, pos, look, fov }]);
              };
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
              k.choreograph = choreo;
              k.start(-1e9);
              stage.setPaused(false);
            },
            /** 처음부터 재생하며 sec초 동안 평균 fps */
            fps(sec: number) {
              return new Promise<number>((resolve) => {
                k.manual = true;
                k.choreograph = choreo;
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
