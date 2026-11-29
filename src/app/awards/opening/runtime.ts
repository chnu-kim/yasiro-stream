// 오프닝 실행기(O4-00 2·3·5): 입장 무대에 키트를 얹어 두고(입장 동안은 키트 메시를 숨기고 아무것도 바꾸지 않는다),
// '시작하기'에 오프닝 시계를 돌린다. 대진·카드 자리를 받아 안무에 넘기고, 마운트·이음 시각에 알린다.
// 빛은 숨기지 않는다: 석상 림·키 등 광원 개수가 바뀌면 무대 재질이 전부 다시 컴파일돼 첫 컷이 끊긴다. 메시만 숨긴다.
import * as THREE from 'three';
import type { StageContext, StageExtension } from '../stage/createStage';
import { createOpeningKit, STATUE_RING, STATUE_TOWER, type OpeningKit, type PosterItem } from '../stage/opening';
import type { CardRect, Opening, OpeningRun } from './registry';

export type OpeningPhase = 'loading' | 'idle' | 'running' | 'aborted';

export interface OpeningEvents {
  /** 대결 화면을 미리 마운트할 때(카드 자리를 재야 한다) */
  onMount?(): void;
  /** 이음 시각: DOM 카드를 보이고 캔버스를 걷는다 */
  onHandoff?(): void;
}

export interface OpeningController {
  readonly opening: Opening;
  readonly phase: OpeningPhase;
  readonly ready: Promise<void>;
  readonly kit: OpeningKit;
  /** 오프닝 시계(초) */
  time: number;
  /** 실험·녹화용: true면 시계를 직접 넣는다 */
  manual: boolean;
  events: OpeningEvents;
  start(): void;
  /** 대진이 왔다(pair null = 92편 밖이거나 없음) */
  setPair(pair: [number, number] | null): void;
  setCards(cards: [CardRect, CardRect] | null): void;
  /** 대진 실패 등: 키트를 무대에서 걷고 입장 대기 장면으로 */
  abort(): void;
  run: OpeningRun;
}

export function createOpeningExtension(ctx: StageContext, opening: Opening, posters: readonly PosterItem[]): { ext: StageExtension; ctrl: OpeningController } {
  const el = ctx.renderer.domElement;
  const portrait = el.clientWidth > 0 && el.clientHeight > 0 ? el.clientWidth / el.clientHeight < 1.1 : window.innerWidth / window.innerHeight < 1.1;
  const placement = { ...(portrait ? STATUE_TOWER : STATUE_RING), ...(opening.placement?.(portrait) ?? {}) };
  const kit = createOpeningKit(ctx, { posters, placement });
  kit.manual = true;
  kit.choreograph = null;
  const root = ctx.scene.getObjectByName('opening-kit')!;

  let phase: OpeningPhase = 'loading';
  let runKnown = false;
  let runAt = 0;
  let mounted = false;
  let handed = false;
  let lastWall = -1;
  const run: OpeningRun = { pair: null, cards: null, portrait };

  /** 키트 메시(광원 제외) 보이기/숨기기 */
  const meshes = (on: boolean) => {
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.visible = on;
    });
    if (kit.engraving) kit.engraving.visible = on;
    if (!on) {
      kit.fill.intensity = 0;
      kit.burst.intensity = 0;
      kit.macroKey.intensity = 0;
    }
  };
  meshes(false);

  /** 무대를 입장 대기 상태로(키트가 바꾼 노출·환경·바닥·조명 배율을 되돌린다) */
  const resetStage = () => {
    Object.assign(ctx.gains, { wall: 1, beams: 1, halo: 1, dust: 1, haze: 1, lights: 1 });
    kit.macro = 0;
    kit.macroKeyGain = 1;
    kit.exposure = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.stepGloss = 1;
    kit.backdrop.level = 0;
    kit.camera.path = null;
    kit.choreograph = null;
    for (const s of Object.values(kit.statues)) if (s) s.rimLevel = s.keyLevel = s.glowLevel = 0;
    kit.update(0, 1);
  };

  // 준비: 석상·포스터가 오면 잠깐 보이게 해 셰이더를 컴파일하고 아틀라스를 올린 뒤 다시 숨긴다(첫 컷 끊김 방지).
  // 안무의 비트마다 상태(투명 바닥·환경·노출·보이는 메시)가 달라 재질 프로그램이 따로 생긴다. 실제로 돌렸더니 매그너스 컷 첫 프레임에서
  // 프로그램 하나가 2~3초 컴파일됐다(lab _stall.mjs). 그래서 비트마다 상태를 한 번씩 놓고 compileAsync를 걸어 둔 뒤 같은 동기 구간에서
  // 무대를 되돌린다(그 사이 그려지는 프레임이 없어 입장 화면에는 보이지 않는다). 실제 컴파일은 병렬 확장으로 뒤에서 끝난다
  const warmTimes = opening.warmTimes ?? [0.05, 0.7, 1.7, 2.7, 3.7, 4.7, 5.7, 7, 9.8, 10.5, 13.5, 15.5];
  const warmRun: OpeningRun = { pair: [0, 1], cards: null, portrait };
  const ready = kit.ready.then(async () => {
    meshes(true);
    // 무대는 후처리(composer) 렌더 타깃에 그린다: 캔버스에 맞춰 컴파일하면 색 공간·톤 매핑이 달라 프로그램 키가 어긋나
    // 실제 첫 프레임에서 다시 컴파일됐다(lab _progdiff.mjs: srgb→srgb-linear, toneMapping 4→0). 같은 조건의 타깃을 잠깐 건다
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    const prevTarget = ctx.renderer.getRenderTarget();
    ctx.renderer.setRenderTarget(rt);
    try {
      const pending: Promise<unknown>[] = [ctx.renderer.compileAsync(ctx.scene, ctx.camera)];
      const cam = ctx.camera;
      const pos0 = cam.position.clone();
      const q0 = cam.quaternion.clone();
      const fov0 = cam.fov;
      for (const t of warmTimes) {
        kit.time = t;
        kit.choreograph = (tt, k, d) => opening.choreograph(tt, k, warmRun, d);
        kit.update(0, 1 / 60);
        pending.push(ctx.renderer.compileAsync(ctx.scene, ctx.camera));
      }
      resetStage();
      meshes(false);
      cam.position.copy(pos0);
      cam.quaternion.copy(q0);
      cam.fov = fov0;
      cam.updateProjectionMatrix();
      ctx.renderer.setRenderTarget(prevTarget);
      await Promise.all(pending);
      // 피사계 심도(BokehPass): 깊이 덮어쓰기·흐림 셰이더는 장면 컴파일에 안 든다. 임시 타깃에 한 번 그려 둔다(첫 석상 컷 140ms 끊김)
      const a = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
      const b = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
      // 같은 그리기에서 키트 메시를 화면 밖 것까지 모두 그려 정점 버퍼도 미리 올린다(매그너스 컷 첫 프레임 180ms)
      meshes(true);
      const culled: THREE.Object3D[] = [];
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
      });
      kit.dof.set(10, 0.001);
      kit.dof.pass.render(ctx.renderer, a, b, 0, false);
      ctx.renderer.setRenderTarget(a);
      ctx.renderer.render(ctx.scene, ctx.camera);
      kit.dof.set(10, 0);
      for (const o of culled) o.frustumCulled = true;
      meshes(false);
      ctx.renderer.setRenderTarget(prevTarget);
      a.dispose();
      b.dispose();
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const mm of ([] as THREE.Material[]).concat(m ?? [])) {
          const map = (mm as THREE.MeshStandardMaterial).map;
          if (map) ctx.renderer.initTexture(map);
        }
      });
    } catch {
      // 예열 실패는 첫 프레임이 조금 늦을 뿐
    }
    ctx.renderer.setRenderTarget(prevTarget);
    rt.dispose();
    if (phase === 'loading') {
      meshes(false);
      phase = 'idle';
    }
  });

  const ext: StageExtension = {
    // 무대는 확장의 ready를 기다려 시계를 출발시키므로 넘기지 않는다(입장은 키트 준비와 상관없이 시작)
    update(t, dt) {
      if (phase !== 'running') return;
      if (!ctrl.manual) {
        // 무대 dt는 0.05로 잘려 온다. 실제 경과(벽시계)를 따르되 한 프레임에 0.1초까지만 건너뛴다(느린 기기에서도 16초 리듬을 지키고, 긴 멈춤 뒤에 크게 튀지 않게)
        const now = performance.now();
        const wall = lastWall < 0 ? dt : (now - lastWall) / 1000;
        lastWall = now;
        let next = ctrl.time + Math.min(Math.max(wall, 0), 0.1);
        // 대진을 기다린다: holdAt부터는 시계를 0.12배로 늦춰(화면이 멈추지 않고 아주 느리게 흐른다) 첫 판이 움직이기 직전에서 멈춘다
        if (!runKnown && next > opening.holdAt) next = Math.min(Math.max(ctrl.time, opening.holdAt) + Math.min(Math.max(wall, 0), 0.1) * 0.12, opening.holdCap ?? opening.holdAt);
        // 카드 자리를 기다린다(대결 화면 마운트 뒤 한 박자). 1초 넘게 안 오면 카드 없이 간다
        else if (run.cards === null && performance.now() - runAt < 1000) next = Math.min(next, opening.handoffAt - 0.02);
        ctrl.time = next;
      }
      const ot = ctrl.time;
      if (!mounted && runKnown && ot >= opening.mountAt) {
        mounted = true;
        ctrl.events.onMount?.();
      }
      if (!handed && ot >= opening.handoffAt) {
        handed = true;
        ctrl.events.onHandoff?.();
      }
      kit.time = ot;
      kit.choreograph = (tt, k, d) => opening.choreograph(tt, k, run, d);
      kit.update(t, dt);
    },
    dispose() {
      kit.dispose();
    },
  };

  const ctrl: OpeningController = {
    opening,
    get phase() {
      return phase;
    },
    ready,
    kit,
    time: 0,
    manual: false,
    events: {},
    run,
    start() {
      if (phase !== 'idle') return;
      meshes(true);
      phase = 'running';
      ctrl.time = 0;
      lastWall = -1;
    },
    setPair(pair) {
      run.pair = pair;
      runKnown = true;
      runAt = performance.now();
    },
    setCards(cards) {
      run.cards = cards;
    },
    abort() {
      if (phase !== 'running') return;
      phase = 'aborted';
      resetStage();
      meshes(false);
      phase = 'idle';
      runKnown = mounted = handed = false;
      run.pair = run.cards = null;
    },
  };
  return { ext, ctrl };
}
