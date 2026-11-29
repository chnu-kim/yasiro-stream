// 오프닝 4차 O4-11 "검은 받침에 비친 석상: 반사가 먼저, 실물이 뒤에".
// 근거: research4/synthesis.md O4-11 절, 공통 가드 §1, 공통 이음 §2. 키트는 stage/opening(proto/opening4-kit r3), 앱 연결은 O4-02와 같은 controller.
//   0–1.9    입장 카메라에서 받침 각인 띠로 빨려 들어가 멈춘다(무대 조명·빛줄기·벽은 내려간다)
//   1.9–5.7  '2026 · YASIRO GAME AWARDS' 띠를 따라 느리게 미끄러진다. 2.2초부터 0.6초 간격으로 카메라 등 뒤 석상의 림이 하나씩 켜지고,
//            그 색과 금 끝이 금 띠에 실제 반사(CubeCamera)로, 띠 아래 검은 받침(반사판)에 다시 비친다. 실물은 화면에 없다
//   5.7–7.6  비틀린 기둥을 오르며 돈다. 기둥 면에도 같은 색이 흐른다
//   7.6–10.0 머리 높이에서 트로피 옆을 돌아 뒤로 빠지며 뒤돈다: 트로피를 화면 한쪽(초점 밖 전경)에 둔 채 비쳤던 여섯을 실제로 마주한다
//   10.0–11.3 트로피 뒤 위로 물러나 와이드. 10.6부터 석상 너머 92편이 가운데에서 양옆으로 켜진다
//   11.3–13.5 92편 모두 화면 안. 12.1부터 첫 판 두 편이 대결 카드 자리로 와 13.5에 DOM 카드로 이어진다
// 석상은 트로피 앞(객석 쪽) 반원에 트로피를 바라보고 선다. 매크로 카메라는 그 반원 안쪽에서 트로피를 보므로 석상은 늘 등 뒤다.
// 반사는 2D가 아니라 장면을 한 번 더 그린 것이다: 반사 전용 층(LAYER)에 석상만 두고 큐브 카메라가 그 층 + 매크로 라이트 카드 배경을
// 그려 금 띠·기둥 재질의 envMap으로 끼운다(석상은 그동안 화면 카메라 층에서 빠져 있어 보이지 않는다).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { CamSample } from '../stage/opening/camera';
import { CameraPath, STATUE_ORDER, STATUES, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import { posterWave } from '../stage/opening';
import type { OpeningController } from './controller';

type V = [number, number, number];

export const O4_11 = { id: 'O4-11', length: 14.2, handoffAt: 13.5 } as const;

/** 반사 전용 층: 큐브 카메라만 본다 */
const LAYER = 6;
/** 반사 상에서 석상 빛 배율 */
const CUBE_BOOST = 2.2;

// ── 곡선 도구 ──
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** Beta(2,4) 누적: 속도 0에서 출발해 앞쪽에서 가장 빠르고 길게 감속(빨려 들어가 멈추듯) */
const suck = (x: number) => {
  const u = clamp01(x);
  return 1 - Math.pow(1 - u, 5) - 5 * u * Math.pow(1 - u, 4);
};

/** 단조 3차(Fritsch–Carlson): 키 사이에서 넘치지 않는다. 양 끝 기울기 0 */
function mono(keys: readonly (readonly [number, number])[]) {
  const n = keys.length;
  const t = keys.map((k) => k[0]);
  const v = keys.map((k) => k[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / (t[i + 1] - t[i]));
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const w1 = 2 * (t[i + 1] - t[i]) + (t[i] - t[i - 1]);
    const w2 = t[i + 1] - t[i] + 2 * (t[i] - t[i - 1]);
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return (x: number) => {
    if (x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let i = 0;
    while (x > t[i + 1]) i++;
    const h = t[i + 1] - t[i];
    const s = (x - t[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
type Keys = [number, number][];

// ── 시각(오프닝 시계) ──
const T = {
  land: 1.9,
  bandEnd: 5.7,
  colEnd: 7.6,
  /** 석상이 화면 카메라 층에 들어온다(이때 카메라 등 뒤) */
  statuesIn: 5.4,
  turnEnd: 10.0,
  wide: 11.3,
  wallOn: 10.2,
  pairFrom: 12.1,
  /** 반사(큐브 카메라)를 쓰는 구간 */
  reflectFrom: 1.4,
  reflectTo: 8.4,
  /** 림이 켜지는 시각(rimOrder 순서): 반사 창이 그 석상 쪽을 지날 때. 마지막 둘은 기둥에 비친다 */
  rimAt: [2.1, 2.75, 3.45, 4.35, 5.25, 6.05],
} as const;

// ── 구도 값(가로 / 세로) ──
interface StatueSpot {
  id: StatueId;
  /** 트로피 둘레 각(rad, 0 = 객석 +z, 양수 = +x) */
  a: number;
  r: number;
  /** 받침 바닥 높이 */
  y: number;
  /** 받침 위 높이(m) */
  h: number;
  plinth: number;
}
interface Plan {
  spots: StatueSpot[];
  /** 림이 켜지는 순서(반사가 띠에 들어오는 순서) */
  rimOrder: StatueId[];
  angle: Keys;
  radius: Keys;
  height: Keys;
  /** 바라볼 점: 카메라 각에서 비킨 각, 축에서 거리, 높이 */
  lookOff: Keys;
  lookR: Keys;
  lookY: Keys;
  /** 바라볼 점을 트로피 축(0)에서 석상 반원 쪽 점(stare)으로 끄는 정도 */
  stareW: Keys;
  stare: V;
  fov: Keys;
  aperture: Keys;
  /** 띠 '2026'이 드리프트 첫 화면 왼쪽에 오게 띠를 돌린다 */
  bandTurn: number;
  /** 92편 벽(끝 장면 카메라 화면 격자를 원통에 붙인다): 원통 반지름·중심 z, 화면 위·옆 한계와 아래 최소(NDC) */
  wall: { radius: number; cz: number; top: number; side: number; bottom: number };
  /** 큐브 카메라 높이: 띠 장면 / 기둥 장면(반사 각에 맞춰 석상 몸통이 비치도록) */
  probeY: Keys;
}

const LANDSCAPE: Plan = {
  // 반원: 안쪽 둘(일라오이·해병)은 높이, 가운데 둘(스티브·이브), 바깥 둘(매그너스·스펠렁키)은 낮고 가깝게.
  // 가운데 |a| < 0.55는 비운다(입장 카메라가 이 사이로 날아 들어온다)
  spots: [
    { id: 'illaoi', a: -1.24, r: 10.8, y: 0.5, h: 5.6, plinth: 2.0 },
    { id: 'steve', a: -0.88, r: 11.3, y: 0.6, h: 4.9, plinth: 2.0 },
    { id: 'magnus', a: -0.52, r: 11.8, y: 0.7, h: 4.0, plinth: 2.0 },
    { id: 'spelunky', a: 0.52, r: 11.8, y: 0.7, h: 4.4, plinth: 2.0 },
    { id: 'eve', a: 0.88, r: 11.3, y: 0.6, h: 4.8, plinth: 2.0 },
    { id: 'marine', a: 1.24, r: 10.8, y: 0.5, h: 4.6, plinth: 2.0 },
  ],
  // 띠를 따라 왼쪽에서 오른쪽으로 미끄러지는 동안 반사 창도 왼쪽(−x) 석상에서 오른쪽으로 옮겨 간다
  rimOrder: ['illaoi', 'steve', 'magnus', 'spelunky', 'eve', 'marine'],
  angle: [
    [T.land, -1.0],
    [T.bandEnd, -0.12],
    [T.colEnd, 0.95],
    [8.8, 2.0],
    [T.turnEnd, 2.72],
    [T.wide, Math.PI],
    [O4_11.length, Math.PI + 0.02],
  ],
  radius: [
    [T.land, 2.34],
    [T.bandEnd, 2.3],
    [6.4, 1.85],
    [T.colEnd, 2.1],
    [8.8, 4.2],
    [T.turnEnd, 6.8],
    [T.wide, 14.2],
    [O4_11.length, 13.6],
  ],
  // 기둥은 아래에서 올려다보며 오른다(배경이 석상 머리 위 어둠이 되게: 수평으로 보면 반대편 석상이 뒤에 걸렸다)
  height: [
    [T.land, 1.93],
    [T.bandEnd, 1.95],
    [T.colEnd, 4.5],
    [8.8, 6.3],
    [T.turnEnd, 5.6],
    [T.wide, 9.2],
    [O4_11.length, 9.1],
  ],
  lookOff: [
    [T.land, 0.24],
    [T.bandEnd, 0.24],
    [6.4, 0],
    [O4_11.length, 0],
  ],
  lookR: [
    [T.land, 1.19],
    [T.bandEnd, 1.19],
    [6.6, 0],
    [O4_11.length, 0],
  ],
  lookY: [
    [T.land, 1.69],
    [T.bandEnd, 1.7],
    [T.colEnd, 6.6],
    [8.8, 6.0],
    [T.turnEnd, 4.6],
    [T.wide, 5.9],
    [O4_11.length, 5.9],
  ],
  stareW: [
    [T.colEnd, 0],
    [8.9, 0.55],
    [T.turnEnd, 1],
    [O4_11.length, 1],
  ],
  stare: [0, 0, 9],
  fov: [
    [T.land, 30],
    [T.bandEnd, 30],
    [T.colEnd, 38],
    [T.turnEnd, 44],
    [T.wide, 50],
    [O4_11.length, 50],
  ],
  aperture: [
    [1.2, 0],
    [T.land, 0.0013],
    [T.colEnd, 0.0011],
    [8.8, 0.0005],
    [T.turnEnd, 0.00022],
    [T.wide, 0.00002],
    [O4_11.length, 0],
  ],
  bandTurn: -0.65,
  wall: { radius: 22, cz: 0, top: 0.94, side: 0.94, bottom: -0.2 },
  probeY: [
    [T.land, 4.6],
    [T.bandEnd, 4.6],
    [T.colEnd, 3.2],
  ],
};

/** 세로 화면: 반원을 좁히고(옆이 좁다) 안쪽을 높이 쌓는다. 화각은 넓게 */
const PORTRAIT: Plan = {
  ...LANDSCAPE,
  spots: [
    // 세로: 반원을 좁히고 바깥(가까운) 둘은 낮게, 안쪽(먼) 둘은 높이 띄워 위로 쌓는다(세로 와이드 한 장에 여섯이 다 든다)
    { id: 'illaoi', a: -0.74, r: 9.4, y: 0.2, h: 5.0, plinth: 1.8 },
    { id: 'steve', a: -0.5, r: 10.4, y: 1.7, h: 4.4, plinth: 1.8 },
    { id: 'magnus', a: -0.27, r: 11.5, y: 3.3, h: 3.6, plinth: 1.8 },
    { id: 'spelunky', a: 0.27, r: 11.5, y: 3.4, h: 4.0, plinth: 1.8 },
    { id: 'eve', a: 0.5, r: 10.4, y: 1.8, h: 4.3, plinth: 1.8 },
    { id: 'marine', a: 0.74, r: 9.4, y: 0.3, h: 4.2, plinth: 1.8 },
  ],
  // 띠: 더 가까이, 띠를 화면 가운데에(모바일은 단 윗면 반사판이 없어 아래 2/3가 빈 바닥이 됐다)
  radius: LANDSCAPE.radius.map(([t, r]) => [t, t <= T.bandEnd ? r - 0.22 : t < 10.5 ? r : r * 1.22]),
  height: LANDSCAPE.height.map(([t, y]) => [t, t <= T.bandEnd ? y - 0.05 : t < 10.5 ? y : y + 3.4]),
  lookY: LANDSCAPE.lookY.map(([t, y]) => [t, t <= T.bandEnd ? y + 0.05 : t < 9.5 ? y : t < 10.5 ? y + 0.6 : y + 4.4]),
  fov: [
    [T.land, 36],
    [T.bandEnd, 36],
    [T.colEnd, 48],
    [T.turnEnd, 58],
    [T.wide, 68],
    [O4_11.length, 68],
  ],
  wall: { radius: 26, cz: 0, top: 0.97, side: 0.975, bottom: -0.45 },
};

interface Rig {
  plan: Plan;
  angle: (t: number) => number;
  radius: (t: number) => number;
  height: (t: number) => number;
  lookOff: (t: number) => number;
  lookR: (t: number) => number;
  lookY: (t: number) => number;
  stareW: (t: number) => number;
  fov: (t: number) => number;
  aperture: (t: number) => number;
  probeY: (t: number) => number;
}

function rig(portrait: boolean): Rig {
  const plan = portrait ? PORTRAIT : LANDSCAPE;
  return {
    plan,
    angle: mono(plan.angle),
    radius: mono(plan.radius),
    height: mono(plan.height),
    lookOff: mono(plan.lookOff),
    lookR: mono(plan.lookR),
    lookY: mono(plan.lookY),
    stareW: mono(plan.stareW),
    fov: mono(plan.fov),
    aperture: mono(plan.aperture),
    probeY: mono(plan.probeY),
  };
}

const polar = (a: number, r: number, y: number, out: THREE.Vector3) => out.set(Math.sin(a) * r, y, Math.cos(a) * r);

/** 석상 배치: 반원 위 자리, 트로피를 바라본다 */
export function o411Placement(portrait: boolean): Partial<Record<StatueId, StatuePlacement>> {
  const p = (portrait ? PORTRAIT : LANDSCAPE).spots;
  const out: Partial<Record<StatueId, StatuePlacement>> = {};
  for (const s of p) {
    const pos = polar(s.a, s.r, s.y, new THREE.Vector3());
    out[s.id] = { pos: pos.toArray() as V, face: [0, 0, 0], scale: s.h / STATUES[s.id].height, plinth: s.plinth, base: 'rock' };
  }
  return out;
}

/** 해석식 카메라를 CameraPath 자리에 끼운다(키트가 sample만 부른다) */
class FnPath extends CameraPath {
  private fn: (t: number, out: CamSample) => CamSample;
  constructor(fn: (t: number, out: CamSample) => CamSample) {
    super([{ t: 0, pos: [0, 0, 0], look: [0, 0, -1] }]);
    this.fn = fn;
  }
  override sample(t: number, out?: CamSample): CamSample {
    return this.fn(t, out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 });
  }
}

/** 석상 그룹 안에서 빛이 아닌 메시(받침·석상)만. 빛을 숨기면 셰이더 빛 개수가 바뀌어 전부 다시 컴파일된다 */
function statueMeshes(kit: OpeningKit, id: StatueId): THREE.Mesh[] {
  const s = kit.statues[id];
  if (!s) return [];
  return s.group.children.filter((c) => !(c as THREE.Light).isLight && (c as THREE.Mesh).isMesh && c !== s.glow) as THREE.Mesh[];
}

export interface O411Handle {
  choreograph: (t: number, kit: OpeningKit, dt: number) => void;
  start(): void;
  abort(): void;
  prewarm(): void;
  /** 실험 페이지: 오프닝 시각 t를 바로 그린다(대진 응답이 온 것으로) */
  seek(t: number): void;
  /** 92편이 모두 화면 안인지(실험 페이지 검사) */
  check(t: number): { inView: number; minPx: number; occluded: number };
}

const hash = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const UP = new THREE.Vector3(0, 1, 0);
/** 판 +z가 to를 향하게(posters.ts lookQ와 같은 약속) */
const lookQ = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(to, from, UP));

type U = Record<string, { value: THREE.Vector3 | number }>;

/** O4-11 안무를 키트에 붙인다. ctl은 화면 쪽 연결부(대진 쌍·카드 자리·신호) */
export function attachO411(kit: OpeningKit, ctl: OpeningController): O411Handle {
  const ctx = kit.ctx;
  const g = ctx.gains;
  const scene = ctx.scene;
  const tmpCam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  let R = rig(kit.portrait);
  let mode: 'idle' | 'run' | 'seek' | 'warm' = 'idle';
  let TT = 0;
  let speedK = 1;
  const startPos = new THREE.Vector3(0, 5.0, 19.8);
  const startLook = new THREE.Vector3(0, 4.85, 0);
  let startFov = 34;

  kit.manual = true;
  kit.camera.portraitFov = 1;
  kit.macroKey.angle = 0.16;
  if (kit.engraving) kit.engraving.rotation.y = R.plan.bandTurn;

  // ── 반사: 큐브 카메라(반사 층만) + 매크로 라이트 카드 배경 → 금 띠·트로피 금의 envMap ──
  const cubeRT = new THREE.WebGLCubeRenderTarget(ctx.compact ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.3, 60, cubeRT);
  cubeCam.layers.set(LAYER);
  scene.add(cubeCam);
  ctx.track(cubeRT);
  ctx.track({ dispose: () => scene.remove(cubeCam) });
  // 금 띠 거칠기 배율(반사 구간만 낮춰 반사 상이 서게. 1 = 키트 그대로)
  const engrRough = { value: 1 };
  const engrMat = kit.engraving?.material as THREE.MeshStandardMaterial | undefined;
  if (engrMat) {
    const prev = engrMat.onBeforeCompile;
    engrMat.onBeforeCompile = (sh, r) => {
      prev.call(engrMat, sh, r);
      sh.uniforms.uEngrRough = engrRough;
      sh.fragmentShader = 'uniform float uEngrRough;\n' + sh.fragmentShader.replace('roughnessFactor = mix(0.6, 0.3,', 'roughnessFactor = uEngrRough * mix(0.6, 0.3,');
    };
    engrMat.customProgramCacheKey = () => 'kit-engraving-o411';
    engrMat.needsUpdate = true;
  }
  /** 반사를 받는 금 재질(띠 + 트로피 금). 트로피 모델은 늦게 오므로 처음 쓸 때 찾는다 */
  let reflMats: { m: THREE.MeshStandardMaterial; envI: number }[] | null = null;
  const findReflMats = () => {
    const out: { m: THREE.MeshStandardMaterial; envI: number }[] = [];
    const seen = new Set<THREE.Material>();
    ctx.trophy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        const s = m as THREE.MeshStandardMaterial;
        if (seen.has(m) || !s.isMeshStandardMaterial || s.metalness < 0.9) continue;
        seen.add(m);
        out.push({ m: s, envI: s.envMapIntensity });
      }
    });
    return out.length > 1 ? out : null;
  };
  let reflOn = false;
  const setReflect = (on: boolean) => {
    if (!reflMats) reflMats = findReflMats();
    if (!reflMats || reflOn === on) return;
    reflOn = on;
    for (const r of reflMats) {
      r.m.envMap = on ? cubeRT.texture : null;
      r.m.needsUpdate = true;
    }
  };
  // 모든 빛을 반사 층에도(빛 개수가 화면 그리기와 같아야 같은 셰이더를 쓴다)
  const lightsToLayer = () => scene.traverse((o) => (o as THREE.Light).isLight && o.layers.enable(LAYER));
  lightsToLayer();
  let cubeFrame = 0;
  const probe = new THREE.Vector3();
  const updateCube = (t: number) => {
    probe.set(0, ctx.trophy.position.y + R.probeY(t) - 1.6, 0);
    cubeCam.position.copy(probe);
    cubeCam.updateMatrixWorld(true);
    const bg = scene.background;
    const bgI = scene.backgroundIntensity;
    const fog = scene.fog;
    scene.background = kit.macroEnv;
    scene.backgroundIntensity = 1;
    scene.fog = null;
    // 반사 상에서만 석상 빛을 키운다(띠는 거친 금이라 흐린 반사에서 색이 읽히려면 실물보다 밝아야 한다). 화면 그리기 전에 키트가 되돌린다
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      s.rim.intensity = s.rimBase * s.rimLevel * CUBE_BOOST;
      s.rim2.intensity = s.rimBase * 0.5 * (s.def.rim2Gain ?? 1) * s.rimLevel * CUBE_BOOST;
      s.key.intensity = 55 * s.keyLevel * (s.def.keyGain ?? 1) * CUBE_BOOST;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as U | undefined;
      if (u) (u.uRimCol.value as THREE.Vector3).multiplyScalar(CUBE_BOOST);
    }
    cubeCam.update(ctx.renderer, scene);
    for (const id of STATUE_ORDER) {
      const u = (kit.statues[id]?.mesh?.material as THREE.Material | undefined)?.userData.uniforms as U | undefined;
      if (u) (u.uRimCol.value as THREE.Vector3).multiplyScalar(1 / CUBE_BOOST);
    }
    scene.background = bg;
    scene.backgroundIntensity = bgI;
    scene.fog = fog;
  };

  // ── 검은 받침(단 윗면) 반사판: 띠 아래를 검은 유리처럼. 반사 구간에만 보이고 색을 어둡게 내려 사라진다 ──
  let topMirror: Reflector | null = null;
  {
    // 모바일 품질은 작게·MSAA 없이(반사 구간 6초 동안만 그린다)
    const W = ctx.compact ? 512 : Math.max(512, Math.round(ctx.renderer.domElement.width * 0.6));
    topMirror = new Reflector(new THREE.PlaneGeometry(8.55, 4.35), { textureWidth: W, textureHeight: Math.round(W * 0.5), color: 0x000000, clipBias: 0.002, multisample: ctx.compact ? 0 : 4 });
    topMirror.rotation.x = -Math.PI / 2;
    topMirror.position.set(0, ctx.stageTop + 0.0015, -0.05);
    topMirror.visible = false;
    topMirror.renderOrder = -1;
    // 검은 유리: overlay 혼합은 밝은 반사를 그대로 살려 띠의 반짝임이 흰 점으로 날았다 → 곱하기(색 = 반사율)
    const mm = topMirror.material as THREE.ShaderMaterial;
    mm.fragmentShader = mm.fragmentShader.replace('blendOverlay( base.rgb, color )', 'base.rgb * color');
    scene.add(topMirror);
    const tm = topMirror;
    ctx.track({ dispose: () => (scene.remove(tm), tm.dispose()) });
  }
  const mirrorCol = new THREE.Color();
  const setMirror = (k: number) => {
    if (!topMirror) return;
    topMirror.visible = k > 0.004;
    const u = (topMirror.material as THREE.ShaderMaterial).uniforms.color.value as THREE.Color;
    // overlay 혼합: 0.5가 원본 그대로. 0.3대면 검은 돌에 흐리게 비친 상
    u.copy(mirrorCol.setRGB(0.3 * k, 0.29 * k, 0.28 * k));
  };

  /** 림 도달 거리(실물 구간): 석상은 트로피를 바라보므로 등 뒤 림은 트로피 쪽으로 비춘다. 실물이 보이는 구간에는 석상을 지나면 꺼지게
   *  (단 위에 색 웅덩이·광원 점이 생겼다). 반사 구간은 키트 값(22m): 반사 상의 색은 이 빛이 받침 바위·촉수 앞면을 비춘 것이다 */
  const rimReach = new Map<StatueId, [number, number]>();
  // ── 석상 림: 한 석상 한 색. 둘째 림은 같은 색을 따뜻한 흰색 쪽으로 0.4 섞는다(가드 '림 색') ──
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.rim.color.set(s.def.rim).lerp(new THREE.Color(0xffffff), 0.12);
    s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
    // 석상은 트로피를 바라보므로 등 뒤 림은 트로피 쪽으로 비춘다. 석상을 지나면 꺼지게(단 위에 색 웅덩이·광원 점이 생겼다)
    rimReach.set(id, [s.rim.position.distanceTo(s.rim.target.position) + 2.5, s.rim2.position.distanceTo(s.rim2.target.position) + 2.5]);
  }
  /** 석상이 화면 카메라에 보이는가(false면 반사 층에만) */
  const statueLayer = (id: StatueId, main: boolean) => {
    for (const m of statueMeshes(kit, id)) {
      m.visible = true;
      m.layers.set(LAYER);
      if (main) m.layers.enable(0);
    }
  };
  const statueHide = (id: StatueId) => {
    for (const m of statueMeshes(kit, id)) m.visible = false;
  };

  // ── 92편 벽: 끝 장면 카메라 화면에 맞춘 격자를 원통 안쪽에 붙인다(O4-02 방식). 트로피는 벽 가운데 감실 앞, 석상은 벽 아래 ──
  let wallSlots: Slot[] | null = null;
  const wallOrigin = new THREE.Vector3();
  let wallSpeed = 30;
  const camAt = (t: number, cam: THREE.PerspectiveCamera) => {
    const smp = sample(t);
    cam.aspect = ctx.camera.aspect;
    cam.fov = smp.fov;
    cam.position.copy(smp.pos);
    cam.lookAt(smp.look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    return cam;
  };
  const trophyParts = (): THREE.Box3[] => {
    const tb = new THREE.Box3().setFromObject(ctx.trophy);
    if (tb.isEmpty()) tb.set(new THREE.Vector3(-1.25, 1.6, -1.25), new THREE.Vector3(1.25, 8.1, 1.25));
    const c = tb.getCenter(new THREE.Vector3());
    const sz = tb.getSize(new THREE.Vector3());
    const part = (w: number, y0: number, y1: number) =>
      new THREE.Box3(new THREE.Vector3(c.x - (sz.x * w) / 2, tb.min.y + sz.y * y0, c.z - (sz.z * w) / 2), new THREE.Vector3(c.x + (sz.x * w) / 2, tb.min.y + sz.y * y1, c.z + (sz.z * w) / 2));
    return [part(1, 0, 0.14), part(0.42, 0.13, 0.74), part(0.85, 0.72, 1)];
  };
  const statueBox = (id: StatueId) => {
    const b = new THREE.Box3();
    const s = kit.statues[id];
    if (!s) return b;
    s.group.updateMatrixWorld(true);
    for (const m of statueMeshes(kit, id)) b.expandByObject(m);
    return b;
  };
  const projRect = (b: THREE.Box3, cam: THREE.Camera) => {
    const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, behind: false };
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam);
      if (v.z > 1) r.behind = true;
      r.x0 = Math.min(r.x0, v.x);
      r.x1 = Math.max(r.x1, v.x);
      r.y0 = Math.min(r.y0, v.y);
      r.y1 = Math.max(r.y1, v.y);
    }
    return r;
  };
  const corners = (s: Slot, cam: THREE.Camera) => {
    const hw = s.s * 0.53;
    const hh = (s.s * 0.53) / 0.75;
    const out: THREE.Vector3[] = [];
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, 0]] as const) out.push(new THREE.Vector3(x, y, 0).applyQuaternion(s.q).add(s.p).project(cam));
    return out;
  };
  const POSTER_FILL = kit.portrait ? 0.95 : 0.88;
  /** 원통 x² + (z − cz)² = R² 과 만나는 먼 점 */
  const hitWall = (o: THREE.Vector3, d: THREE.Vector3, w: Plan['wall'], out: THREE.Vector3) => {
    const oz = o.z - w.cz;
    const a = d.x * d.x + d.z * d.z;
    const b = 2 * (o.x * d.x + oz * d.z);
    const c = o.x * o.x + oz * oz - w.radius * w.radius;
    // 원통 안(트로피 쪽)에서 밖으로: 앞쪽 근
    const tt = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
    return out.copy(o).addScaledVector(d, tt);
  };
  const buildWall = () => {
    const f = kit.posters;
    if (!f) return;
    // 이 안은 카메라가 트로피 뒤(−z)에서 객석 쪽(+z)을 본다. 벽은 원통의 +z 쪽(석상 너머)
    const w = R.plan.wall;
    const W = Math.max(1, ctx.renderer.domElement.clientWidth);
    const H = Math.max(1, ctx.renderer.domElement.clientHeight);
    const cams = [T.wide, (T.wide + O4_11.handoffAt) / 2, O4_11.handoffAt - 0.05].map((t) => camAt(t, new THREE.PerspectiveCamera()));
    const cam = cams[1];
    const niche = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    let floorY = w.bottom;
    for (const c of cams) {
      for (const b of trophyParts()) {
        const r = projRect(b, c);
        niche.x0 = Math.min(niche.x0, r.x0);
        niche.x1 = Math.max(niche.x1, r.x1);
        niche.y0 = Math.min(niche.y0, r.y0);
        niche.y1 = Math.max(niche.y1, r.y1);
      }
      for (const id of STATUE_ORDER) {
        const r = projRect(statueBox(id), c);
        if (r.behind || r.x1 < -1 || r.x0 > 1 || r.y1 < -1 || r.y0 > 1) continue;
        floorY = Math.max(floorY, r.y1 + 0.03);
      }
    }
    const nx = Math.max(Math.abs(niche.x0), Math.abs(niche.x1)) + 0.025;
    const nTop = niche.y1 + 0.04;
    if (kit.portrait) floorY = Math.max(floorY, nTop);
    // 오프닝 동안 일시정지 버튼은 숨는다(data-opening). 맨 윗줄은 화면 위 끝 가까이까지
    const top = w.top;
    const n = f.count;
    let pick: { x: number; y: number }[] = [];
    let cw = 0.3;
    let ch = 0;
    let cols = 0;
    let rows = 0;
    for (; cw > 0.02; cw *= 0.985) {
      const cellPx = (cw * W) / 2;
      const pitchPx = cellPx * POSTER_FILL * (4 / 3) + cellPx * (1 - POSTER_FILL);
      ch = pitchPx / (H / 2);
      cols = Math.floor((2 * w.side) / cw);
      rows = Math.floor((top - floorY) / ch);
      if (cols < 1 || rows < 1) continue;
      pick = [];
      for (let r = 0; r < rows; r++) {
        const y = top - ch * (r + 0.5);
        for (let c = 0; c < cols; c++) {
          const x = -(cols * cw) / 2 + cw * (c + 0.5);
          if (x + cw / 2 > -nx && x - cw / 2 < nx && y - ch / 2 < nTop) continue;
          pick.push({ x, y });
        }
      }
      if (pick.length >= n) break;
    }
    let fromTop = true;
    while (pick.length > n) {
      const ys = pick.map((p) => p.y);
      const edgeY = fromTop ? Math.max(...ys) : Math.min(...ys);
      fromTop = !fromTop;
      const row = pick.filter((p) => Math.abs(p.y - edgeY) < 1e-6);
      row.sort((a, b) => Math.abs(b.x) - Math.abs(a.x));
      pick.splice(pick.indexOf(row[0]), 1);
    }
    const cellPx = (cw * W) / 2;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const o = cam.position;
    const P = new THREE.Vector3();
    const slots: Slot[] = pick.map((p, i) => {
      const d = new THREE.Vector3(p.x, p.y, 0.5).unproject(cam).sub(o).normalize();
      hitWall(o, d, w, P);
      const depth = P.clone().sub(o).dot(fwd);
      const s = cellPx * POSTER_FILL * ((2 * depth * tanH) / H);
      const toward = new THREE.Vector3(0, P.y, w.cz).lerp(o, 0.85);
      const q = lookQ(P, toward).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(i, 5) - 0.5) * 0.05, (hash(i, 7) - 0.5) * 0.05, (hash(i, 9) - 0.5) * 0.02)));
      return { p: P.clone(), q, s };
    });
    // 트로피 뒤 가운데에서 양옆으로 물결: 원점은 감실 위 벽
    const cdir = new THREE.Vector3(0, Math.max(floorY, nTop) + ch * 0.5, 0.5).unproject(cam).sub(o).normalize();
    hitWall(o, cdir, w, wallOrigin);
    const far = Math.max(...slots.map((s) => s.p.distanceTo(wallOrigin)));
    wallSpeed = Math.max(8, far / 1.1);
    wallSlots = slots;
  };

  // 첫 판 두 편을 카드에 가까운 칸으로 옮긴다(벽에서 날아오는 거리가 짧게, 켜지기 전에만)
  let pairSwapped = false;
  const swapPair = () => {
    const pr = ctl.run.pair;
    if (pairSwapped || !pr || !wallSlots || TT > T.wallOn) return;
    pairSwapped = true;
    const cam = camAt(O4_11.handoffAt, tmpCam);
    const want = [new THREE.Vector2(-0.28, -0.1), new THREE.Vector2(0.28, -0.1)];
    const used = new Set<number>();
    pr.forEach((pi, k) => {
      let best = -1;
      let bd = Infinity;
      wallSlots!.forEach((s, i) => {
        if (used.has(i)) return;
        const c = s.p.clone().project(cam);
        const d = Math.hypot(c.x - want[k].x, c.y - want[k].y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      if (best >= 0 && best !== pi) {
        used.add(pi);
        const tmp = wallSlots![pi];
        wallSlots![pi] = wallSlots![best];
        wallSlots![best] = tmp;
      }
      used.add(pi);
    });
  };

  // ── 카메라 ──
  const cache = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const stare = new THREE.Vector3();
  const aLook = new THREE.Vector3();
  function pose(t: number, out: { pos: THREE.Vector3; look: THREE.Vector3 }) {
    const tt = Math.max(t, T.land);
    const a = R.angle(tt);
    polar(a, R.radius(tt), R.height(tt), out.pos);
    polar(a + R.lookOff(tt), R.lookR(tt), R.lookY(tt), out.look);
    const sw = R.stareW(tt);
    if (sw > 0) {
      stare.set(R.plan.stare[0], R.lookY(tt), R.plan.stare[2]);
      out.look.lerp(stare, sw);
    }
  }
  function sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    pose(t, cache);
    if (t < T.land) {
      // 출발: 위촉장이 닫히는 0.2초 뒤 입장 카메라에서 각인 띠로 곧게 빨려 들어간다. 바라볼 점은 조금 먼저 내려간다
      const u = clamp01((t - 0.2) / (T.land - 0.2));
      o.pos.copy(startPos).lerp(cache.pos, suck(u));
      aLook.copy(startLook).lerp(cache.look, suck(Math.min(1, u * 1.15)));
      o.look.copy(aLook);
      o.fov = startFov + (R.fov(T.land) - startFov) * suck(u);
    } else {
      o.pos.copy(cache.pos);
      o.look.copy(cache.look);
      o.fov = R.fov(t);
    }
    // 초점: 매크로는 바라볼 점, 뒤돈 뒤는 석상 반원(트로피는 초점 밖 전경)
    const sw = R.stareW(Math.max(t, T.land));
    const dLook = o.pos.distanceTo(o.look);
    stare.set(R.plan.stare[0], 4, R.plan.stare[2] * 0.85);
    o.focus = dLook + (o.pos.distanceTo(stare) - dLook) * sw;
    o.aperture = R.aperture(t);
    return o;
  }
  const path = new FnPath((t, out) => sample(t, out));
  // 예열 한 프레임: 지금 무대 카메라 그대로, 심도 패스만 켠다(조리개가 아주 작아 흐려지지 않는다)
  const warmPath = new FnPath((_t, out) => {
    const cam = ctx.camera;
    out.pos.copy(cam.position);
    out.look.set(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position);
    out.fov = cam.fov;
    out.focus = 10;
    out.aperture = 0.000001;
    return out;
  });

  // 단상 대리석(무대 재질): 원래 값을 적어 두고 k(0~1)만큼 반사를 줄인다
  let marble: { m: THREE.MeshPhysicalMaterial; cc: number; r: number; env: number } | null = null;
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!marble && m && m.isMeshPhysicalMaterial && m.clearcoat > 0.5 && m.metalness < 0.5) marble = { m, cc: m.clearcoat, r: m.roughness, env: m.envMapIntensity };
  });
  const tameMarble = (k: number, rough = k) => {
    const mb = marble as { m: THREE.MeshPhysicalMaterial; cc: number; r: number; env: number } | null;
    if (!mb) return;
    mb.m.clearcoat = mb.cc * (1 - 0.95 * k);
    mb.m.roughness = mb.r + (0.78 - mb.r) * rough;
    mb.m.envMapIntensity = mb.env * (1 - 0.8 * k);
  };
  const bd0 = { low: kit.backdrop.low.clone(), high: kit.backdrop.high.clone() };
  const skyLow = new THREE.Color(0x4a3e33);
  const skyHigh = new THREE.Color(0x120f0c);

  // ── 상태 ──
  const neutral = () => {
    tameMarble(0);
    ctx.halo.visible = true;
    kit.camera.path = null;
    kit.macro = 0;
    kit.exposure = 1;
    kit.macroKeyGain = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.backdrop.level = 0;
    kit.backdrop.low.copy(bd0.low);
    kit.backdrop.high.copy(bd0.high);
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.macroKey.intensity = 0;
    engrRough.value = 1;
    setReflect(false);
    setMirror(0);
    if (kit.posters) kit.posters.group.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      statueHide(id);
      s.rimLevel = 0;
      s.keyLevel = 0;
      s.glowLevel = 0;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as U | undefined;
      if (u) (u.uRimCol.value as THREE.Vector3).set(0, 0, 0);
    }
  };
  neutral();

  const macroKeyAt = (from: THREE.Vector3, to: THREE.Vector3) => {
    kit.macroKey.position.copy(from);
    kit.macroKey.target.position.copy(to);
    kit.macroKey.target.updateMatrixWorld();
  };
  const kp = new THREE.Vector3();
  const cardSlot = (rect: { x: number; y: number; w: number; h: number }, vw: number, vh: number, cam: THREE.PerspectiveCamera): Slot => {
    const D = 3;
    const cx = ((rect.x + rect.w / 2) / vw) * 2 - 1;
    const cy = -(((rect.y + rect.h / 2) / vh) * 2 - 1);
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const p = new THREE.Vector3(cx * tanH * cam.aspect * D, cy * tanH * D, -D).applyMatrix4(cam.matrixWorld);
    const worldH = (rect.h / vh) * 2 * D * tanH;
    return { p, q: cam.quaternion.clone(), s: (worldH * 0.75) / 0.94 };
  };

  // 셰이더 윤곽 림 세기 배율(복셀 스티브는 칸 모서리가 격자 네온이 되지 않게 낮게)
  const RIM_GAIN: Partial<Record<StatueId, number>> = { steve: 0.7, magnus: 1.1, illaoi: 0.6, marine: 0.8, eve: 0.4 };
  const rimCol = new THREE.Color();
  const WHITE = new THREE.Color(0xffffff);
  const camNow: CamSample = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };

  function frame(t: number) {
    const f = kit.posters;
    // 무대 요소: 빛줄기·벽·헤일로는 빨리 끄고, 매크로 동안 트로피 조명은 거의 끈다
    const out = smooth(0.0, 0.7, t);
    g.beams = 1 - out;
    g.wall = 1 - smooth(0.0, 0.9, t);
    g.haze = 1 - 0.6 * out;
    g.dust = 1 - 0.75 * out;
    g.halo = 1 - smooth(0.0, 0.8, t);
    ctx.halo.visible = g.halo > 0.01;
    const macroOn = smooth(0.8, 1.8, t) * (1 - smooth(T.colEnd - 0.2, T.colEnd + 0.9, t));
    // 매크로 세기: 띠는 1, 기둥을 오르며 0.75
    const macro = macroOn * (1 - 0.25 * smooth(5.4, 6.4, t));
    kit.macro = macro;
    // 매크로 키: 띠 앞에 멈출 때 0에서 올린다(다가가는 동안 단 윗면에 흰 원반이 비쳤다, O4-02), 기둥은 0.3배
    kit.macroKeyGain = 0.38 * smooth(1.4, 2.4, t) * (1 - 0.85 * smooth(5.0, 5.9, t)) * (kit.portrait ? 1.3 : 1);
    // 무대 조명: 매크로 동안 0.03, 뒤돈 뒤에는 0.4(트로피 뒤에서 보면 앞 조명이 트로피 윤곽을 금빛으로 그린다)
    // 머리 앞을 지날 때(7.0~) 무대 조명이 돌아와 꿀붕이 머리가 금빛으로 선다
    const lightsDown = Math.min(Math.max(macroOn, smooth(0.25, 1.15, t)), 1 - smooth(6.9, 8.2, t));
    g.lights = (1 - 0.97 * lightsDown) * (1 - 0.8 * smooth(6.9, 8.2, t));
    kit.stairEdge = 1 - smooth(0.4, 1.2, t);
    kit.bloomThreshold = t < 0.6 ? null : 1.05 + 0.4 * smooth(5.2, 5.8, t) * (1 - smooth(T.colEnd, T.colEnd + 1, t));
    const bandLift = (kit.portrait ? 0.5 : 0.25) * smooth(1.0, 2.0, t) * (1 - smooth(5.0, 5.8, t));
    kit.exposure = 1 + bandLift - 0.2 * smooth(5.0, 5.8, t) * (1 - smooth(T.colEnd, T.colEnd + 1, t)) + 0.1 * smooth(T.colEnd + 0.5, T.turnEnd, t);
    // 바닥 반사판은 매크로 동안 끈다(보이지 않는데 장면을 한 번 더 그리고, 단 윗면 반사판까지 안에서 다시 그렸다)
    kit.floorReflect = 1 - smooth(0.0, 1.2, t) + 0.25 * smooth(T.colEnd, T.turnEnd, t);
    // 뒤 하늘 안개: 뒤돈 뒤 석상 실루엣이 떨어져 보이게, 따뜻한 회색
    const sky = smooth(T.colEnd, T.colEnd + 1, t);
    kit.backdrop.low.copy(bd0.low).lerp(skyLow, sky);
    kit.backdrop.high.copy(bd0.high).lerp(skyHigh, sky);
    kit.backdrop.level = 1.0 * smooth(T.colEnd, T.colEnd + 1.6, t) * (1 - 0.45 * smooth(T.wallOn, T.wallOn + 1, t));
    kit.fill.intensity = 0.9 * smooth(T.colEnd + 0.4, T.turnEnd, t);
    // 단상 대리석: 반사를 죽인다(매크로 라이트 카드가 계단 위 흰 빛 막대로 비쳤다). 단 윗면은 반사판이 덮는다
    tameMarble(smooth(0.0, 0.8, t), Math.max(0.4 * smooth(0.0, 0.8, t), smooth(T.colEnd, T.colEnd + 1.3, t)));
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.engraving) kit.engraving.visible = true;
    sample(t, camNow);

    // 매크로 키: 카메라 옆 위에서 바라보는 점으로(반사띠가 글자·결을 따라 흐른다)
    if (macro > 0) {
      const a = R.angle(Math.max(t, T.land));
      const look = camNow.look;
      if (t < T.bandEnd) kp.set(Math.sin(a + 1.4) * 3.0, 3.4, Math.cos(a + 1.4) * 3.0);
      else kp.set(Math.sin(a + 1.8) * 3.4, look.y + 2.6, Math.cos(a + 1.8) * 3.4);
      macroKeyAt(kp, look);
    }

    // ── 반사 ──
    const refl = t > T.reflectFrom && t < T.reflectTo;
    setReflect(refl);
    // 띠 거칠기: 반사 상이 서도록 반사 구간에서 0.55배
    engrRough.value = 1 - 0.35 * smooth(1.6, 2.4, t) * (1 - smooth(5.6, 6.4, t));
    if (reflMats) for (const r of reflMats) if (refl) r.m.envMapIntensity = r.envI * 1.25;
    setMirror(smooth(1.0, 1.9, t) * (1 - smooth(T.colEnd - 1.4, T.colEnd - 0.2, t)));

    // ── 석상 ──
    const main = t > T.statuesIn;
    const order = R.plan.rimOrder;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      if (t > T.reflectFrom || main) statueLayer(id, main);
      else statueHide(id);
      const i = order.indexOf(id);
      const on = smooth(T.rimAt[i], T.rimAt[i] + 0.45, t);
      // 반사 구간: 림 세기 1.3배(흐린 반사에서 색이 읽히게), 실물 구간: 1. 와이드는 조금 낮춘다
      const lvl = on * (1 + 1.1 * smooth(T.colEnd, T.turnEnd - 1, t)) * (1 - 0.2 * smooth(T.wallOn, T.wide, t));
      s.rimLevel = 0.55 * lvl;
      const rr = rimReach.get(id);
      if (rr) {
        const k = smooth(T.statuesIn + 1.6, T.statuesIn + 2.6, t);
        s.rim.distance = 22 + (rr[0] - 22) * k;
        s.rim2.distance = 22 + (rr[1] - 22) * k;
      }
      s.keyLevel = on * (0.35 - 0.07 * smooth(T.colEnd, T.turnEnd, t));
      s.glowLevel = 0;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as U | undefined;
      if (u) {
        rimCol.set(s.def.rim).lerp(WHITE, 0.25);
        (u.uRimCol.value as THREE.Vector3).set(rimCol.r, rimCol.g, rimCol.b).multiplyScalar(lvl * (RIM_GAIN[id] ?? 1.2));
        (u.uRimDir.value as THREE.Vector3).set(s.def.rimSide * 0.55, 0.6, -0.6).normalize();
        u.uRimPow.value = id === 'steve' ? 9 : id === 'spelunky' || id === 'magnus' ? 5 : 8;
        u.uRelief.value = 1.6;
      }
    }
    if (refl) {
      cubeFrame++;
      // 4프레임마다(설정이 바뀌는 첫 프레임은 바로)
      if (cubeFrame % 4 === 1 || mode === 'seek') updateCube(t);
    } else cubeFrame = 0;

    // ── 92편 ──
    if (f && wallSlots) {
      const lay = wallSlots;
      f.group.visible = t > T.wallOn - 0.3;
      f.blend(lay, lay, 1);
      const w = R.plan.wall;
      posterWave(f, t, { t0: T.wallOn, origin: wallOrigin, speed: wallSpeed, peak: 0.3, base: 0, rise: 0.4 });
      for (let i = 0; i < f.count; i++) {
        const on = smooth(0, 1, Math.min(1, f.lit[i]) * 1.6);
        f.slots[i].s = lay[i].s * (0.001 + 0.999 * on);
      }
      f.uniforms.level.value = 1.2;
      f.uniforms.sat.value = 0.86;
      f.uniforms.keyMix.value = 1;
      // 빛은 트로피 위 카메라 쪽(판 그림 면을 비춘다)
      f.uniforms.keyPos.value.set(0, 10, 4);
      f.uniforms.keyRange.value = w.radius * 1.4;
      const pr = ctl.run.pair;
      const cards = ctl.run.cards;
      if (pr && cards && t > T.pairFrom - 0.1) {
        const k = smooth(T.pairFrom, O4_11.handoffAt - 0.05, t);
        const cam = camAt(Math.min(t, O4_11.handoffAt), tmpCam);
        const to = [cardSlot(cards.a, cards.viewW, cards.viewH, cam), cardSlot(cards.b, cards.viewW, cards.viewH, cam)];
        pr.forEach((pi, j) => {
          const from = { ...lay[pi], s: f.slots[pi].s };
          const kk = smooth(0, 1, (k - j * 0.06) / 0.94);
          f.slots[pi].p.lerpVectors(from.p, to[j].p, kk);
          f.slots[pi].q.slerpQuaternions(from.q, to[j].q, kk);
          f.slots[pi].s = from.s + (to[j].s - from.s) * kk;
          f.lit[pi] = Math.max(f.lit[pi], 1) + 0.25 * kk;
        });
        const dim = 1 - 0.35 * k;
        for (let i = 0; i < f.count; i++) if (i !== pr[0] && i !== pr[1]) f.lit[i] *= dim;
        f.uniforms.sat.value = 0.86 + 0.14 * k;
      }
    } else if (f) f.group.visible = false;
  }

  const choreograph = (_t: number, k: OpeningKit, dt: number) => {
    if (mode === 'idle') {
      neutral();
      return;
    }
    if (mode === 'warm') {
      // 한 프레임: 오프닝에서 켜지는 것을 모두 켠 채로(위촉장 뒤에서) 그린다. 반사 큐브도 한 번
      for (const id of STATUE_ORDER) {
        statueLayer(id, true);
        kit.statues[id]!.rimLevel = 0.01;
      }
      if (kit.posters) kit.posters.group.visible = true;
      kit.backdrop.level = 0.01;
      kit.macro = 1;
      setReflect(true);
      setMirror(0.01);
      updateCube(3);
      kit.camera.path = warmPath;
      mode = 'idle';
      return;
    }
    if (mode === 'run') {
      // 대진이 늦으면 이음 2초 전부터 시계를 늦춰(마지막 장면이 아주 천천히 흐른다) 기다린다
      const waiting = !ctl.run.drawn || !ctl.run.cards;
      const target = waiting && TT > O4_11.handoffAt - 2.2 ? 0.06 : 1;
      speedK += (target - speedK) * (1 - Math.exp(-dt / 0.35));
      TT += dt * speedK;
      // 대결 화면은 카메라가 각인 띠 앞에서 거의 멈춘 뒤 붙인다(붙이는 순간 메인 스레드가 100ms 넘게 멈춘다)
      ctl.mountOpen = TT < 0.2 || TT > 1.95;
      ctl.time = TT;
      if (TT > 1.95) ctl.signal('mount');
      if (TT >= O4_11.handoffAt) ctl.signal('handoff');
      if (TT >= O4_11.length) ctl.signal('end');
    }
    k.time = TT;
    k.camera.path = path;
    swapPair();
    frame(TT);
  };

  const begin = () => {
    R = rig(kit.portrait);
    if (kit.engraving) kit.engraving.rotation.y = R.plan.bandTurn;
    lightsToLayer();
    buildWall();
  };

  return {
    choreograph,
    start() {
      begin();
      startPos.copy(ctx.camera.position);
      startFov = ctx.camera.fov;
      startLook.copy(new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.camera.quaternion).multiplyScalar(startPos.distanceTo(new THREE.Vector3(0, 4.85, 0))).add(startPos));
      TT = 0;
      speedK = 1;
      pairSwapped = false;
      cubeFrame = 0;
      kit.camera.last = null;
      mode = 'run';
    },
    abort() {
      mode = 'idle';
      for (const key of Object.keys(g) as (keyof typeof g)[]) g[key] = 1;
      neutral();
    },
    prewarm() {
      // 석상·포스터·반사판을 켠 상태로 컴파일한다(보이지 않는 물체는 compile이 건너뛴다). 그 뒤 한 프레임을 다 켠 채로 그린다
      lightsToLayer();
      for (const id of STATUE_ORDER) statueLayer(id, true);
      if (kit.posters) kit.posters.group.visible = true;
      kit.backdrop.mesh.visible = true;
      setReflect(true);
      if (topMirror) topMirror.visible = true;
      const prev = { macro: kit.macro, env: scene.environment };
      kit.macro = 1;
      scene.environment = kit.macroEnv;
      updateCube(3);
      const job = ctx.renderer.compileAsync(scene, ctx.camera);
      scene.environment = prev.env;
      kit.macro = prev.macro;
      void job.catch(() => undefined).then(() => {
        if (mode === 'idle') mode = 'warm';
      });
    },
    seek(t: number) {
      if (mode !== 'seek') {
        begin();
        mode = 'seek';
      }
      ctl.run.drawn = true;
      TT = t;
      pairSwapped = false;
    },
    check(t: number) {
      const cam = camAt(t, tmpCam);
      const f = kit.posters;
      if (!f || !wallSlots) return { inView: 0, minPx: 0, occluded: -1 };
      let inView = 0;
      let minPx = Infinity;
      const H = ctx.renderer.domElement.clientHeight;
      const W = ctx.renderer.domElement.clientWidth;
      const occ = [...trophyParts(), ...STATUE_ORDER.map((id) => statueBox(id))].map((b) => projRect(b, cam)).filter((r) => !r.behind);
      let occluded = 0;
      for (const s of wallSlots) {
        const cs = corners(s, cam);
        if (cs.every((p) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1)) inView++;
        const w = (Math.abs(cs[1].x - cs[0].x) * W) / 2;
        const h = (Math.abs(cs[3].y - cs[0].y) * H) / 2;
        minPx = Math.min(minPx, w, h);
        const c = cs[4];
        if (occ.some((r) => c.x > r.x0 && c.x < r.x1 && c.y > r.y0 && c.y < r.y1)) occluded++;
      }
      return { inView, minPx: Math.round(minPx), occluded };
    },
  };
}
