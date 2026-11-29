// 오프닝 공용 키트(4차): 지금 입장 무대(createStage) 위에 얹는 석상 6개·92편 포스터 판·떠 있는 파편·카메라 경로·피사계 심도.
// 쓰는 법:
//   createStage(canvas, { ..., extend: (ctx) => { const kit = createOpeningKit(ctx, { posters }); kit.choreograph = (t, k) => {...}; return kit; } })
//   kit.start(stageT) 뒤로 kit.time = 오프닝 시계(초). choreograph(t)가 매 프레임 석상 림·포스터 자리·카메라 경로를 정한다.
//   카메라는 kit.camera.path(CameraPath)가 있으면 그 값을, 없으면 무대 카메라를 그대로 둔다.
// 근거: work/research_notes/…/launch/research4/worlds22/notes.md(포켓몬 WCS 2022 석상 구간), retro-launch.md 회고 4.
import * as THREE from 'three';
import type { StageContext, StageExtension } from '../createStage';
import { CameraPath, createDof, type CamSample } from './camera';
import { createDebris, type Debris } from './debris';
import { pedestal } from './geom';
import { createPosterField, layoutAmphitheater, layoutArcWall, layoutFloating, layoutHelix, layoutRing, type PosterField, type PosterItem, type Slot } from './posters';
import { disposeStatueWorkers, STATUE_ORDER, STATUES, type StatueDef, type StatueId } from './statues';
import { stoneGoldMaterial } from './stoneGold';

export { CameraPath, EASE, dolly, macroOrbit, type CamKey } from './camera';
export { layoutAmphitheater, layoutArcWall, layoutFloating, layoutHelix, layoutRing, type PosterItem, type Slot } from './posters';
export { STATUES, STATUE_ORDER, type StatueId } from './statues';

type V = [number, number, number];

export interface StatuePlacement {
  pos: V;
  /** 바라볼 점(기본: 객석 쪽 (0, 0, 14)) */
  face?: V;
  /** 받침 높이(m) */
  plinth?: number;
  scale?: number;
}

/** 기본 배치: 트로피를 가운데 두고 좌우로 셋씩 둘러선 호(왼쪽부터 스티브·매그너스·일라오이 | 이브·해병·스펠렁키) */
export const STATUE_ARC: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-13.6, 0, 0.2] },
  magnus: { pos: [-11.4, 0, -8.6] },
  illaoi: { pos: [-6.4, 0, -13.2] },
  eve: { pos: [6.4, 0, -13.2] },
  marine: { pos: [11.4, 0, -8.6] },
  spelunky: { pos: [13.6, 0, 0.2] },
};

const PEDESTAL_R: Record<StatueId, number> = { illaoi: 1.25, spelunky: 1.55, magnus: 2.15, steve: 1.05, eve: 0.95, marine: 1.35 };
/** 받침 위 석상 방향 보정(rad): 매그너스는 오토바이 옆모습이 3/4로 보이게 */
const YAW: Partial<Record<StatueId, number>> = { magnus: 0.45 };

export interface StatueInstance {
  def: StatueDef;
  /** 받침 + 석상(배치·회전은 이 그룹에) */
  group: THREE.Group;
  /** 석상 메시(받침 위). 교체 뒤에도 이 자리에 */
  mesh: THREE.Mesh | null;
  /** 석상마다 다른 색 림 라이트(실제 광원, 뒤 위에서) */
  rim: THREE.SpotLight;
  /** 림 기본 세기(rimLevel 1일 때) */
  rimBase: number;
  /** 0~1(이상 가능) 림 세기 배율 */
  rimLevel: number;
  plinthTop: number;
  /** 석상 뒤 색 안개(림 색, 카메라를 보는 부드러운 빛 판). glowLevel로 세기 */
  glow: THREE.Mesh;
  glowLevel: number;
  /** 근접 구도(월드): 'part'(부분) / 'face'(얼굴·정체) */
  shot(kind: 'part' | 'face'): { pos: THREE.Vector3; look: THREE.Vector3 };
  /** 석상 로컬 초점 → 월드 */
  focus(name: keyof StatueDef['focus'] | V, out?: THREE.Vector3): THREE.Vector3;
}

export interface OpeningKitOptions {
  /** 올해 작품 전부(포스터 판) */
  posters: readonly PosterItem[];
  statues?: readonly StatueId[];
  placement?: Partial<Record<StatueId, StatuePlacement>>;
  /** 떠 있는 파편 수(모바일은 절반 이하로) */
  debris?: number;
}

export interface OpeningKit extends StageExtension {
  ready: Promise<void>;
  statues: Partial<Record<StatueId, StatueInstance>>;
  /** ready 뒤에 생긴다 */
  posters: PosterField | null;
  /** 이 포스터 수에 맞춘 배치들(ready 뒤) */
  layouts: { amphitheater: Slot[]; arcWall: Slot[]; floating: Slot[]; ring: Slot[]; helix: Slot[] };
  debris: Debris | null;
  /** 석상 정면 보조광(공용, 약하게) */
  fill: THREE.DirectionalLight;
  /** 역광 한 방(WCS 드래펄트 역광): 대상 뒤에 두고 세기를 올린다 */
  burst: THREE.SpotLight;
  camera: {
    path: CameraPath | null;
    /** 세로 화면(가로/세로 < 1.1)에서 화각 배율 */
    portraitFov: number;
    last: CamSample | null;
  };
  dof: ReturnType<typeof createDof>;
  /** 오프닝 시계(초). start() 뒤 자동, manual이면 직접 넣는다 */
  time: number;
  manual: boolean;
  start(stageT: number): void;
  /** 매 프레임(오프닝 시계 t). 석상 림·포스터·카메라 경로를 여기서 정한다 */
  choreograph: ((t: number, kit: OpeningKit, dt: number) => void) | null;
  ctx: StageContext;
  /** 준비 시간(ms): 석상별 생성, 포스터 아틀라스 */
  timings: Record<string, number>;
}

export function createOpeningKit(ctx: StageContext, opts: OpeningKitOptions): OpeningKit {
  const { scene, compact } = ctx;
  const root = new THREE.Group();
  root.name = 'opening-kit';
  scene.add(root);
  const disposables: { dispose(): void }[] = [];

  // 석상 공용 보조광: 정면 위 왼쪽에서 아주 약하게(형태만 읽히게. 림이 주인공)
  const fill = new THREE.DirectionalLight(0xd2dcff, 5.5);
  fill.position.set(-5, 24, 10);
  fill.target.position.set(0, 2, -6);
  root.add(fill, fill.target);
  const burst = new THREE.SpotLight(0xffd9a8, 0, 40, 0.5, 0.8, 1.4);
  burst.position.set(0, 9, -12);
  root.add(burst, burst.target);

  const statueIds = opts.statues ?? STATUE_ORDER;
  const statues: Partial<Record<StatueId, StatueInstance>> = {};
  const loads: Promise<unknown>[] = [];
  for (const id of statueIds) {
    const def = STATUES[id];
    const place = { ...STATUE_ARC[id], ...opts.placement?.[id] };
    const group = new THREE.Group();
    group.name = `statue-${id}`;
    group.position.set(...place.pos);
    const face = place.face ?? [0, 0, 14];
    group.rotation.y = Math.atan2(face[0] - place.pos[0], face[2] - place.pos[2]) + (YAW[id] ?? 0);
    const scale0 = place.scale ?? 1.9;
    const plinthH = place.plinth ?? 1.25;
    const ped = new THREE.Mesh(pedestal(PEDESTAL_R[id] * scale0 * 0.9, plinthH), stoneGoldMaterial({ grain: 1.2, cracks: 0.7, stone: 0x2c2926 }));
    disposables.push(ped.geometry, ped.material as THREE.Material);
    group.add(ped);
    // 림: 석상 뒤 위(로컬 -z), 한쪽으로 치우쳐 윤곽 한쪽을 그린다
    // 뒤에서 거의 수평으로(앞을 향한 면은 비추지 않고 윤곽만). 거리 한도로 앞 바닥에 색 웅덩이가 생기지 않게
    const rim = new THREE.SpotLight(def.rim, 0, 13, 0.62, 0.5, 1.2);
    rim.position.set(def.rimSide * 2.3 * scale0, plinthH + def.height * 0.75 * scale0, -2.4 * scale0);
    rim.target.position.set(0, plinthH + def.height * 0.6 * scale0, 0.6);
    group.add(rim, rim.target);
    const scale = scale0;
    // 뒤 색 안개: WCS 석상 뒤 색 빛(초록·분홍 역광 번짐)을 실시간에서 싸게. 림과 같은 색, 석상 뒤 아래쪽이 진하다
    const glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(def.rim) }, level: { value: 0 } },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 color;\nuniform float level;\nvarying vec2 vUv;\nvoid main() { vec2 p = (vUv - vec2(0.5, 0.42)) * vec2(1.0, 1.15); float r = length(p) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(color * a * level, 1.0); }',
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
    glow.scale.set(def.height * scale * 2.1, def.height * scale * 2.1, 1);
    glow.position.set(0, plinthH + def.height * scale * 0.55, -2.2 * scale);
    glow.renderOrder = -1;
    group.add(glow);
    disposables.push(glow.geometry, glowMat);
    const inst: StatueInstance = {
      def,
      group,
      mesh: null,
      rim,
      rimBase: 520 * (def.rimGain ?? 1),
      rimLevel: 1,
      glow,
      glowLevel: 0.3 * (def.glowGain ?? 1),
      plinthTop: plinthH,
      shot(kind) {
        const sh = def.shots[kind];
        group.updateMatrixWorld();
        const toWorld = (v: V) => new THREE.Vector3(v[0] * scale, v[1] * scale + plinthH, v[2] * scale).applyMatrix4(group.matrixWorld);
        return { pos: toWorld(sh.cam), look: toWorld(sh.look) };
      },
      focus(name, out = new THREE.Vector3()) {
        const v = Array.isArray(name) ? name : def.focus[name as keyof StatueDef['focus']];
        out.set(v[0] * scale, v[1] * scale + plinthH, v[2] * scale);
        group.updateMatrixWorld();
        return out.applyMatrix4(group.matrixWorld);
      },
    };
    statues[id] = inst;
    root.add(group);
    const tl = performance.now();
    loads.push(
      def.load(compact).then((geo) => {
        kit.timings[id] = Math.round(performance.now() - tl);
        geo.computeBoundingSphere();
        const mat = stoneGoldMaterial({ ...def.material, ao: geo.attributes.ao !== undefined });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = plinthH;
        mesh.scale.setScalar(scale);
        mesh.name = `statue-mesh-${id}`;
        group.add(mesh);
        inst.mesh = mesh;
        disposables.push(geo, mat);
      }),
    );
  }

  const kit: OpeningKit = {
    ready: Promise.resolve(),
    statues,
    posters: null,
    layouts: { amphitheater: [], arcWall: [], floating: [], ring: [], helix: [] },
    debris: null,
    fill,
    burst,
    camera: { path: null, portraitFov: 1.6, last: null },
    dof: createDof(scene, ctx.camera),
    time: 0,
    manual: false,
    choreograph: null,
    ctx,
    timings: {},
    start(stageT) {
      startAt = stageT;
    },
    update(t, dt) {
      if (!kit.manual) kit.time = startAt < 0 ? 0 : t - startAt;
      const ot = kit.time;
      kit.debris?.update(ot);
      kit.choreograph?.(ot, kit, dt);
      for (const s of Object.values(statues)) {
        if (!s) continue;
        s.rim.intensity = s.rimBase * s.rimLevel;
        (s.glow.material as THREE.ShaderMaterial).uniforms.level.value = s.glowLevel * s.rimLevel;
        s.glow.visible = s.glowLevel * s.rimLevel > 0.001;
        s.glow.quaternion.copy(s.group.quaternion).invert().multiply(ctx.camera.quaternion);
      }
      kit.posters?.commit();
      const path = kit.camera.path;
      if (path) {
        const cam = ctx.camera;
        const smp = path.sample(ot, kit.camera.last ?? undefined);
        kit.camera.last = smp;
        cam.position.copy(smp.pos);
        cam.lookAt(smp.look);
        const fov = smp.fov * (cam.aspect < 1.1 ? kit.camera.portraitFov : 1);
        if (Math.abs(cam.fov - fov) > 1e-3) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        kit.dof.set(smp.focus, compact ? 0 : smp.aperture);
      } else kit.dof.set(10, 0);
    },
    dispose() {
      scene.remove(root);
      kit.posters?.dispose();
      kit.debris?.dispose();
      kit.dof.pass.dispose();
      disposeStatueWorkers();
      for (const d of disposables) d.dispose();
    },
  };
  let startAt = -1;
  ctx.insertPass(kit.dof.pass);

  const tp = performance.now();
  // 먼저 만든 셰이더 예열이 석상·포스터 전에 끝났을 수 있어 준비가 끝나면 한 번 더(첫 등장 끊김 방지)
  const posterReady = createPosterField(opts.posters, ctx.loadTexture, compact).then((field) => {
    kit.timings.posters = Math.round(performance.now() - tp);
    kit.posters = field;
    root.add(field.group);
    const n = field.count;
    kit.layouts = {
      amphitheater: layoutAmphitheater(n),
      arcWall: layoutArcWall(n),
      floating: layoutFloating(n),
      ring: layoutRing(n),
      helix: layoutHelix(n),
    };
    field.blend(kit.layouts.arcWall, kit.layouts.arcWall, 1);
    field.commit();
  });

  const nDebris = opts.debris ?? (compact ? 24 : 60);
  if (nDebris > 0) {
    const d = createDebris(nDebris, { min: new THREE.Vector3(-17, 1.0, -13), max: new THREE.Vector3(17, 12, 3) });
    kit.debris = d;
    root.add(d.mesh);
  }

  kit.ready = Promise.all([...loads, posterReady])
    .then(() => ctx.renderer.compileAsync(scene, ctx.camera))
    .then(() => undefined, () => undefined);
  return kit;
}
