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
  /** 기둥을 다 올라 꿀붕이 머리 */
  colEnd: 7.4,
  /** 머리를 지나 첫 석상 컷 */
  headEnd: 8.25,
  /** 석상 스치는 컷 셋(부분 → 얼굴 → 얼굴) */
  cuts: [8.25, 8.95, 9.65],
  wide: 10.35,
  wallOn: 10.3,
  pairFrom: 12.3,
  /** 석상이 화면 카메라 층에 들어온다(기둥을 올려다볼 때: 석상이 화면 밖) */
  statuesIn: 6.6,
  /** 반사(큐브 카메라)를 쓰는 구간 */
  reflectFrom: 1.4,
  reflectTo: 7.6,
} as const;

// ── 구도 값(가로 / 세로) ──
interface StatueSpot {
  id: StatueId;
  /** 바닥 자리(월드 x, z). 높이는 그 자리 단 높이(단 밖이면 0) */
  x: number;
  z: number;
  /** 받침 위 높이(m) */
  h: number;
  plinth: number;
  /** 대좌 폭 배율 */
  pw?: number;
}
interface Plan {
  spots: StatueSpot[];
  /** 석상이 바라보는 점(트로피와 객석 사이) */
  face: V;
  /** 림이 켜지는 순서와 시각(반사가 띠·검은 단에 들어오는 때) */
  rims: [StatueId, number][];
  /** 띠 매크로 ~ 기둥 ~ 머리(land..headEnd): 트로피 둘레 각·반지름·높이, 바라볼 점(축에서 거리·높이) */
  angle: Keys;
  radius: Keys;
  height: Keys;
  lookR: Keys;
  lookY: Keys;
  fov: Keys;
  aperture: Keys;
  /** 석상 스치는 컷: 석상·구도·옆으로 미끄러지는 거리(m) */
  cuts: { id: StatueId; kind: 'part' | 'face'; slide: number; fov: number; cam?: V; look?: V }[];
  /** 와이드: 카메라 처음·끝, 바라볼 점, 화각 */
  wide: { from: V; to: V; look: V; fov: number };
  /** 띠 '2026'이 드리프트 첫 화면에 오게 띠를 돌린다 */
  bandTurn: number;
  /** 92편 벽(와이드 카메라 화면 격자를 원통에 붙인다): 원통 반지름·중심 z, 화면 위·옆 한계·아래 한계(NDC) */
  wall: { radius: number; cz: number; top: number; side: number; bottom: number; above?: boolean };
  /** 큐브 카메라 높이(트로피 축) */
  probeY: Keys;
}

const LANDSCAPE: Plan = {
  // 트로피 뒤 반원(석상은 객석 쪽을 본다). 앞 두 끝(일라오이·해병)은 객석 쪽으로 당겨 와이드 전경이 되고,
  // 뒤 넷은 단 뒤 바닥에. 반사 구간에는 단 윗면 검은 유리(반사판)에 트로피 양옆으로 거꾸로 비친다
  spots: [
    { id: 'illaoi', x: -10.3, z: 3.4, h: 5.7, plinth: 1.5 },
    { id: 'steve', x: -11.2, z: -4.9, h: 5.0, plinth: 1.8 },
    { id: 'magnus', x: -5.6, z: -9.4, h: 4.3, plinth: 1.9, pw: 0.85 },
    { id: 'eve', x: 5.6, z: -9.4, h: 5.0, plinth: 1.9 },
    { id: 'spelunky', x: 11.2, z: -4.9, h: 4.6, plinth: 1.8, pw: 0.9 },
    { id: 'marine', x: 10.3, z: 3.4, h: 4.7, plinth: 1.5 },
  ],
  face: [0, 0, 7],
  // 띠를 왼쪽에서 오른쪽으로 도는 동안 검은 단 양옆에 뒤 석상이 차례로 들어온다. 앞 둘(일라오이·해병)은 카메라 등 뒤라 띠·기둥 금에 비친다
  rims: [
    ['illaoi', 2.2],
    ['marine', 2.8],
    ['spelunky', 3.4],
    ['magnus', 4.2],
    ['eve', 4.9],
    ['steve', 5.6],
  ],
  angle: [
    [T.land, -0.95],
    [T.bandEnd, 0.42],
    [T.colEnd, 1.15],
    [T.headEnd, 1.5],
  ],
  radius: [
    [T.land, 4.35],
    [T.bandEnd, 4.1],
    [6.5, 2.05],
    [T.colEnd, 2.2],
    [T.headEnd, 2.7],
  ],
  // 띠: 검은 단 윗면 0.27m 위(낮게 깔려 단 윗면이 넓은 검은 유리가 된다). 기둥은 아래에서 올려다보며 오른다
  height: [
    [T.land, 1.92],
    [T.bandEnd, 1.92],
    [T.colEnd, 5.0],
    [T.headEnd, 7.3],
  ],
  lookR: [
    [T.land, 0.3],
    [T.bandEnd, 0.3],
    [6.4, 0],
    [T.headEnd, 0],
  ],
  lookY: [
    [T.land, 1.12],
    [T.bandEnd, 1.15],
    [T.colEnd, 6.9],
    [T.headEnd, 7.15],
  ],
  fov: [
    [T.land, 30],
    [T.bandEnd, 30],
    [T.colEnd, 38],
    [T.headEnd, 40],
  ],
  aperture: [
    [1.2, 0],
    [T.land, 0.0011],
    [T.colEnd, 0.001],
    [T.headEnd, 0.0008],
  ],
  cuts: [
    { id: 'illaoi', kind: 'face', slide: 0.35, fov: 40 },
    // 중간 거리 실루엣(몸 면보다 윤곽·림·금 끝이 읽히게, 비평 4·6): 해병 어깨 아머를 아래 옆에서, 이브 포니테일·검을 뒤 하늘 앞에서
    { id: 'marine', kind: 'face', slide: 0.6, fov: 40, cam: [5.4, 2.4, 8.6], look: [10.3, 4.6, 3.4] },
    { id: 'eve', kind: 'face', slide: 0.5, fov: 40, cam: [1.4, 2.6, -3.6], look: [5.6, 4.6, -9.4] },
  ],
  wide: { from: [0, 7.6, 17.4], to: [0, 7.5, 16.4], look: [0, 4.7, -3], fov: 52 },
  bandTurn: 0.35,
  wall: { radius: 17.5, cz: 2, top: 0.93, side: 0.9, bottom: -0.25, above: true },
  probeY: [
    [T.land, 3.2],
    [T.bandEnd, 3.2],
    [T.colEnd, 4.2],
  ],
};

/** 세로 화면: 좁은 반원(단 계단 위까지), 띠는 조금 멀리·넓게, 와이드는 높고 멀리 */
const PORTRAIT: Plan = {
  ...LANDSCAPE,
  spots: [
    { id: 'illaoi', x: -4.3, z: 4.4, h: 5.0, plinth: 1.3 },
    { id: 'steve', x: -6.0, z: -3.2, h: 4.4, plinth: 1.5 },
    { id: 'magnus', x: -3.4, z: -8.2, h: 3.8, plinth: 1.7, pw: 0.85 },
    { id: 'eve', x: 3.4, z: -8.2, h: 4.4, plinth: 1.7 },
    { id: 'spelunky', x: 6.0, z: -3.2, h: 4.1, plinth: 1.5, pw: 0.9 },
    { id: 'marine', x: 4.3, z: 4.4, h: 4.2, plinth: 1.3 },
  ],
  face: [0, 0, 10],
  radius: LANDSCAPE.radius.map(([t, r]) => [t, t <= T.bandEnd ? r + 0.6 : r + 0.3]),
  height: LANDSCAPE.height.map(([t, y]) => [t, t <= T.bandEnd ? y + 0.08 : y]),
  fov: [
    [T.land, 40],
    [T.bandEnd, 40],
    [T.colEnd, 50],
    [T.headEnd, 52],
  ],
  cuts: [
    { id: 'illaoi', kind: 'face', slide: 0.25, fov: 54 },
    { id: 'marine', kind: 'face', slide: 0.4, fov: 56, cam: [1.4, 2.0, 9.2], look: [4.3, 4.4, 4.4] },
    { id: 'eve', kind: 'face', slide: 0.3, fov: 56, cam: [0.6, 2.4, -2.4], look: [3.4, 4.6, -8.2] },
  ],
  wide: { from: [0, 10.6, 21.5], to: [0, 10.4, 20.6], look: [0, 11.7, -2], fov: 72 },
  wall: { radius: 21, cz: 5, top: 0.965, side: 0.97, bottom: -0.55, above: true },
};

/** 단(계단) 윗면 높이: 자리(x, z)가 단 위면 그 계단 높이, 아니면 0. createStage 단 치수와 같다 */
function stageY(x: number, z: number) {
  for (let i = 7; i >= 0; i--) {
    const w = 18 - i * 1.35;
    const d = 11 - i * 0.95;
    const zc = -0.4 + i * 0.05;
    if (Math.abs(x) <= w / 2 && Math.abs(z - zc) <= d / 2) return 0.2 * (i + 1);
  }
  return 0;
}

interface Rig {
  plan: Plan;
  angle: (t: number) => number;
  radius: (t: number) => number;
  height: (t: number) => number;
  lookR: (t: number) => number;
  lookY: (t: number) => number;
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
    lookR: mono(plan.lookR),
    lookY: mono(plan.lookY),
    fov: mono(plan.fov),
    aperture: mono(plan.aperture),
    probeY: mono(plan.probeY),
  };
}

const polar = (a: number, r: number, y: number, out: THREE.Vector3) => out.set(Math.sin(a) * r, y, Math.cos(a) * r);

/** 석상 배치: 단 뒤·양옆 바닥(세로는 계단 위)에 네모 돌 대좌, 트로피와 객석 사이를 바라본다 */
export function o411Placement(portrait: boolean): Partial<Record<StatueId, StatuePlacement>> {
  const plan = portrait ? PORTRAIT : LANDSCAPE;
  const out: Partial<Record<StatueId, StatuePlacement>> = {};
  for (const s of plan.spots) {
    out[s.id] = { pos: [s.x, stageY(s.x, s.z), s.z], face: plan.face, scale: s.h / STATUES[s.id].height, plinth: s.plinth, base: 'block', plinthW: s.pw ?? 1, plinthStone: 0x5a534b };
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
    const W = ctx.compact ? 640 : Math.max(768, Math.round(ctx.renderer.domElement.width * 0.8));
    topMirror = new Reflector(new THREE.PlaneGeometry(16, 12), { textureWidth: W, textureHeight: Math.round(W * 0.75), color: 0x000000, clipBias: 0.002, multisample: ctx.compact ? 0 : 4 });
    topMirror.rotation.x = -Math.PI / 2;
    // 단 윗면보다 넓게(앞뒤 계단 위까지 덮는 검은 유리 한 장): 뒤 석상의 반사가 받침 양옆에 통째로 비친다. 석상 대좌(|x| > 9.5 또는 z < −7.5)는 피한다
    topMirror.position.set(0, ctx.stageTop + 0.0015, -0.6);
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
    u.copy(mirrorCol.setRGB(0.88 * k, 0.86 * k, 0.82 * k));
    // 반사 카메라도 석상 층을 본다(석상은 그동안 화면 카메라 층에서 빠져 반사판에만 보인다)
    topMirror.getReflectionCamera(ctx.camera).layers.enable(LAYER);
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
  /** 판마다 밝기 배율(가장자리 페이드·조명 그라데이션) */
  let wallShade: number[] = [];
  const buildWall = () => {
    const f = kit.posters;
    if (!f) return;
    // 와이드 카메라(트로피 앞 객석 쪽 위)가 트로피 너머를 본다. 벽은 원통의 뒤쪽(석상 너머)
    const w = R.plan.wall;
    const W = Math.max(1, ctx.renderer.domElement.clientWidth);
    const H = Math.max(1, ctx.renderer.domElement.clientHeight);
    const cams = [T.wide + 0.6, (T.wide + O4_11.handoffAt) / 2, O4_11.handoffAt - 0.05].map((t) => camAt(t, new THREE.PerspectiveCamera()));
    const cam = cams[1];
    // 가리는 것: 트로피(세 부분)·석상. 화면 사각(NDC)을 모든 카메라에서 합친다
    const occ: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const add = (b: THREE.Box3, pad: number) => {
      const u = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const c of cams) {
        const r = projRect(b, c);
        if (r.behind) return;
        u.x0 = Math.min(u.x0, r.x0);
        u.x1 = Math.max(u.x1, r.x1);
        u.y0 = Math.min(u.y0, r.y0);
        u.y1 = Math.max(u.y1, r.y1);
      }
      occ.push({ x0: u.x0 - pad, x1: u.x1 + pad, y0: u.y0 - pad, y1: u.y1 + pad });
    };
    for (const b of trophyParts()) add(b, 0.02);
    // 가로: 벽은 트로피 머리 위에 네모 반듯한 띠로(가운데를 파낸 벽은 들쭉날쭉했다, 비평 7). 세로: 트로피 자리만 아치로 파낸다
    const bottom = w.above ? Math.max(w.bottom, Math.max(...occ.map((o) => o.y1)) + 0.02) : w.bottom;
    for (const id of STATUE_ORDER) add(statueBox(id), 0.01);
    const n = f.count;
    let cells: { x: number; y: number; row: number }[] = [];
    let cw = 0.3;
    let ch = 0;
    for (; cw > 0.02; cw *= 0.985) {
      const cellPx = (cw * W) / 2;
      const pitchPx = cellPx * POSTER_FILL * (4 / 3) + cellPx * (1 - POSTER_FILL);
      ch = pitchPx / (H / 2);
      const cols = Math.floor((2 * w.side) / cw);
      const rows = Math.floor((w.top - bottom) / ch);
      if (cols < 1 || rows < 1) continue;
      cells = [];
      for (let r = 0; r < rows; r++) {
        const y = w.top - ch * (r + 0.5);
        for (let c = 0; c < cols; c++) {
          const x = -(cols * cw) / 2 + cw * (c + 0.5);
          const hx = (cw * POSTER_FILL) / 2;
          const hy = (ch * POSTER_FILL) / 2;
          if (occ.some((o) => x + hx > o.x0 && x - hx < o.x1 && y + hy > o.y0 && y - hy < o.y1)) continue;
          cells.push({ x, y, row: r });
        }
      }
      if (cells.length >= n) break;
    }
    // 위 줄부터 채우고 마지막 줄은 가운데에 모은다(좌우 대칭, 가장자리가 들쭉날쭉하지 않게)
    if (cells.length > n) {
      const byRow = new Map<number, typeof cells>();
      for (const c of cells) byRow.set(c.row, [...(byRow.get(c.row) ?? []), c]);
      const keep: typeof cells = [];
      for (const r of [...byRow.keys()].sort((x, y) => x - y)) {
        const row = byRow.get(r)!;
        const rem = n - keep.length;
        if (rem <= 0) break;
        if (row.length <= rem) keep.push(...row);
        else keep.push(...row.sort((x, y) => Math.abs(x.x) - Math.abs(y.x)).slice(0, rem));
      }
      cells = keep;
    }
    const cellPx = (cw * W) / 2;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const o = cam.position;
    const P = new THREE.Vector3();
    const xMax = Math.max(...cells.map((c) => Math.abs(c.x)), 0.01);
    const yTop = Math.max(...cells.map((c) => c.y));
    const yLow = Math.min(...cells.map((c) => c.y));
    wallShade = cells.map((c) => {
      const ex = Math.abs(c.x) / xMax;
      const ey = (c.y - yLow) / Math.max(0.01, yTop - yLow);
      return (1 - 0.42 * smooth(0.45, 1.0, ex)) * (1 - 0.22 * smooth(0.5, 1.0, ey));
    });
    const slots: Slot[] = cells.map((p, i) => {
      const d = new THREE.Vector3(p.x, p.y, 0.5).unproject(cam).sub(o).normalize();
      hitWall(o, d, w, P);
      const depth = P.clone().sub(o).dot(fwd);
      const s = cellPx * POSTER_FILL * ((2 * depth * tanH) / H);
      // 판은 원통 축 쪽을 본다(곡면이 빛 그라데이션으로 읽힌다). 아주 작은 흔들림만
      const toward = new THREE.Vector3(0, P.y, w.cz).lerp(o, 0.7);
      const q = lookQ(P, toward).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(i, 5) - 0.5) * 0.02, (hash(i, 7) - 0.5) * 0.02, 0)));
      return { p: P.clone(), q, s };
    });
    // 트로피 위 가운데에서 양옆으로 물결
    const cdir = new THREE.Vector3(0, yLow, 0.5).unproject(cam).sub(o).normalize();
    hitWall(o, cdir, w, wallOrigin);
    const far = Math.max(...slots.map((s) => s.p.distanceTo(wallOrigin)));
    wallSpeed = Math.max(8, far / 0.75);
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
  const aLook = new THREE.Vector3();
  const cutPos = new THREE.Vector3();
  const cutLook = new THREE.Vector3();
  const cutSide = new THREE.Vector3();
  /** 띠 매크로 ~ 기둥 ~ 머리: 트로피 둘레 해석식 */
  function pose(t: number, out: { pos: THREE.Vector3; look: THREE.Vector3 }) {
    const tt = Math.min(Math.max(t, T.land), T.headEnd);
    const a = R.angle(tt);
    polar(a, R.radius(tt), R.height(tt), out.pos);
    polar(a, R.lookR(tt), R.lookY(tt), out.look);
  }
  /** 석상 스치는 컷 i(0~): 키트 근접 구도 + 옆으로 미끄러지며 조금 다가간다 */
  function cutPose(i: number, u: number, o: CamSample) {
    const c = R.plan.cuts[i];
    const st = kit.statues[c.id];
    if (!st) return false;
    if (c.cam && c.look) {
      cutPos.set(...c.cam);
      cutLook.set(...c.look);
    } else {
      const sh = st.shot(c.kind);
      cutPos.copy(sh.pos);
      cutLook.copy(sh.look);
    }
    cutSide.subVectors(cutLook, cutPos).cross(UP).normalize();
    const e = u * (2 - u) * 0.5 + u * 0.5;
    o.pos.copy(cutPos).addScaledVector(cutSide, c.slide * (e - 0.5));
    o.pos.lerp(cutLook, 0.06 * e);
    o.look.copy(cutLook);
    o.fov = c.fov;
    o.focus = o.pos.distanceTo(cutLook);
    o.aperture = kit.portrait ? 0 : 0.0009;
    return true;
  }
  function sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    // 석상 스치는 컷(부분 → 얼굴 → 얼굴), 그 뒤 와이드(트로피 앞 객석 쪽 위에서)
    if (t >= T.headEnd && t < T.wide) {
      const i = t < T.cuts[1] ? 0 : t < T.cuts[2] ? 1 : 2;
      const t1 = i < 2 ? T.cuts[i + 1] : T.wide;
      if (cutPose(i, clamp01((t - T.cuts[i]) / (t1 - T.cuts[i])), o)) return o;
    }
    if (t >= T.wide) {
      const w = R.plan.wide;
      const u = smooth(T.wide, O4_11.length, t);
      o.pos.set(...w.from).lerp(cache.pos.set(...w.to), u);
      o.look.set(...w.look);
      o.fov = w.fov;
      o.focus = o.pos.distanceTo(o.look);
      o.aperture = 0;
      return o;
    }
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
    // 초점: 띠 앞면(바라볼 점보다 조금 앞), 기둥·머리는 바라볼 점
    const dLook = o.pos.distanceTo(o.look);
    o.focus = t < T.bandEnd + 0.3 ? Math.max(0.5, R.radius(Math.max(t, T.land)) - 1.19) : dLook;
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
  const wideAim = new THREE.Vector3();
  /** 림이 켜지는 시각(석상별) */
  let rimAt = new Map<StatueId, number>(R.plan.rims);
  /** 돌 명도를 한 번 올린다(검은 마네킹으로 읽혔다, 비평 4). 금 반사도 조금 세게 */
  const brightened = new Set<StatueId>();
  const brighten = (id: StatueId) => {
    if (brightened.has(id)) return;
    const u = (kit.statues[id]?.mesh?.material as THREE.Material | undefined)?.userData.uniforms as Record<string, { value: THREE.Vector3 | number }> | undefined;
    if (!u) return;
    brightened.add(id);
    (u.uStone.value as THREE.Vector3).multiplyScalar(id === 'steve' ? 1.2 : 1.42);
    u.uGoldEnv.value = 0.85;
  };
  const camNow: CamSample = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };

  function frame(t: number) {
    const f = kit.posters;
    // 무대 요소: 빛줄기·벽은 빨리 끄고, 매크로 동안 트로피 조명은 거의 끈다
    const out = smooth(0.0, 0.7, t);
    g.beams = 1 - out;
    g.wall = 1 - smooth(0.0, 0.9, t);
    g.haze = 1 - 0.6 * out;
    g.dust = 1 - 0.75 * out;
    const inCut = t >= T.headEnd && t < T.wide;
    // 마지막 두 판이 날아오는 동안 나머지(트로피·석상·벽)를 눌러 두 판만 앞에 선다. 트로피 조명·매크로 키도 내려
    // 두 판 사이(VS 자리)에 트로피가 밝게 서서 화면을 가르지 않게(비평 8)
    const pairK = ctl.run.pair && ctl.run.cards ? smooth(T.pairFrom, O4_11.handoffAt - 0.1, t) : 0;
    // 와이드: 입장 무대의 조명·헤일로·계단 금선을 이어 받는다(트로피가 끝까지 입장 때 금속으로 보이게, 비평 1)
    const wideK = smooth(T.wide - 0.02, T.wide + 0.7, t);
    g.halo = 1 - smooth(0.0, 0.8, t);
    ctx.halo.visible = g.halo > 0.01;
    // 매크로(라이트 카드 반사·주조 결): 띠 1, 기둥 0.75, 머리부터 끝까지 0.7(무광 플라스틱이 되지 않게 끄지 않는다)
    const macro = smooth(0.8, 1.8, t) * (1 - 0.25 * smooth(5.4, 6.4, t) + 0.05 * smooth(T.colEnd, T.headEnd, t));
    kit.macro = macro;
    // 매크로 키: 띠 앞에 멈출 때 올린다. 기둥은 0.3배, 머리·와이드는 뒤 왼쪽 위에서 기둥 윤곽을 긋는다
    kit.macroKeyGain =
      0.38 * smooth(1.4, 2.4, t) * (1 - 0.85 * smooth(5.0, 5.9, t)) * (kit.portrait ? 1.3 : 1) + 0.12 * smooth(T.colEnd - 0.4, T.colEnd, t) * (inCut ? 0 : 1) + 0.33 * wideK * (1 - pairK);
    // 무대 조명: 매크로 동안 0.03, 머리 0.35, 와이드 0.6(풀 스포트·핀이 꿀붕이 머리와 기둥을 입장 때처럼 세운다)
    const lightsDown = smooth(0.25, 1.15, t);
    g.lights = Math.max(1 - 0.97 * lightsDown, 0.32 * smooth(6.9, 7.8, t) * (inCut ? 0.6 : 1), 0.62 * wideK * (1 - 0.85 * pairK));
    kit.stairEdge = Math.max(1 - smooth(0.4, 1.2, t), 0.55 * wideK);
    kit.bloomThreshold = t < 0.6 ? null : 1.05 + 0.4 * smooth(5.2, 5.8, t) * (1 - smooth(T.colEnd, T.colEnd + 1, t));
    const bandLift = (kit.portrait ? 0.5 : 0.25) * smooth(1.0, 2.0, t) * (1 - smooth(5.0, 5.8, t));
    kit.exposure = (1 + bandLift - 0.2 * smooth(5.0, 5.8, t) * (1 - smooth(T.colEnd, T.colEnd + 1, t)) + 0.12 * smooth(T.colEnd, T.headEnd, t) + 0.08 * wideK) * (1 - 0.4 * pairK);
    // 바닥 반사판은 매크로 동안 끈다. 와이드는 0.3(바닥이 밝은 판이 되지 않게)
    kit.floorReflect = Math.max(1 - smooth(0.0, 1.2, t), 0.3 * wideK);
    // 뒤 하늘 안개: 석상 컷·와이드에서 석상 실루엣이 떨어져 보이게, 따뜻한 회색
    const sky = smooth(T.colEnd, T.headEnd, t);
    kit.backdrop.low.copy(bd0.low).lerp(skyLow, sky);
    kit.backdrop.high.copy(bd0.high).lerp(skyHigh, sky);
    kit.backdrop.level = 1.0 * sky * (1 - 0.4 * wideK);
    kit.fill.intensity = 0.7 * smooth(T.colEnd, T.headEnd, t);
    // 단상 대리석: 매크로 동안 반사를 죽인다(단 윗면은 검은 유리 반사판이 덮는다). 와이드는 반쯤 돌려준다
    tameMarble(Math.max(smooth(0.0, 0.8, t) * (1 - 0.5 * wideK), 0), Math.max(0.4 * smooth(0.0, 0.8, t), smooth(T.colEnd, T.colEnd + 1.3, t) * (1 - 0.6 * wideK)));
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.engraving) kit.engraving.visible = true;
    sample(t, camNow);

    // 매크로 키: 띠·기둥은 카메라 옆 위에서 바라보는 점으로(반사띠가 글자·결을 따라 흐른다), 와이드는 트로피 뒤 왼쪽 위에서
    if (macro > 0) {
      if (t >= T.headEnd) {
        kp.set(-5.5, 13.5, -6.5);
        macroKeyAt(kp, wideAim.set(0, 5.6, 0));
      } else {
        const a = R.angle(Math.max(t, T.land));
        const look = camNow.look;
        if (t < T.bandEnd) kp.set(Math.sin(a + 1.4) * 3.0, 3.4, Math.cos(a + 1.4) * 3.0);
        else kp.set(Math.sin(a + 1.8) * 3.4, look.y + 2.6, Math.cos(a + 1.8) * 3.4);
        macroKeyAt(kp, look);
      }
    }

    // ── 반사 ──
    const refl = t > T.reflectFrom && t < T.reflectTo;
    setReflect(refl);
    engrRough.value = 1 - 0.35 * smooth(1.6, 2.4, t) * (1 - smooth(5.6, 6.4, t));
    if (reflMats) for (const r of reflMats) if (refl) r.m.envMapIntensity = r.envI * 1.25;
    // 검은 단 윗면 반사판(흑유리): 띠 구간 동안. 석상이 트로피 양옆에 거꾸로 비친다
    setMirror(smooth(1.0, 1.9, t) * (1 - smooth(T.bandEnd + 0.2, T.bandEnd + 1.1, t)));

    // ── 석상 ──
    const main = t > T.statuesIn;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      if (t > T.reflectFrom || main) statueLayer(id, main);
      else statueHide(id);
      brighten(id);
      const rt = rimAt.get(id) ?? 5;
      const on = smooth(rt, rt + 0.45, t);
      // 반사 구간: 반사판은 실제 빛으로 그리므로 1.4배(검은 유리 상이 윤곽으로 서게). 실물 구간 1, 석상 컷 1.15
      const lvl = on * (1 + 0.8 * (1 - smooth(T.statuesIn - 0.3, T.statuesIn, t)) + 0.15 * (inCut ? 1 : 0)) * (1 - 0.15 * wideK);
      s.rimLevel = 0.6 * lvl;
      const rr = rimReach.get(id);
      if (rr) {
        // 림은 석상을 지나면 꺼진다(트로피 쪽으로 새어 단 위에 색 웅덩이가 생겼다)
        s.rim.distance = rr[0];
        s.rim2.distance = rr[1];
      }
      s.keyLevel = on * (inCut ? 0.42 : t < T.statuesIn ? 1.25 : 0.3);
      s.glowLevel = 0;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as U | undefined;
      if (u) {
        rimCol.set(s.def.rim).lerp(WHITE, 0.25);
        (u.uRimCol.value as THREE.Vector3).set(rimCol.r, rimCol.g, rimCol.b).multiplyScalar(lvl * (RIM_GAIN[id] ?? 1.2) * 1.5);
        (u.uRimDir.value as THREE.Vector3).set(s.def.rimSide * 0.55, 0.6, -0.6).normalize();
        // 림은 외곽선을 따라 얇게(지수를 올린다, 비평 4)
        u.uRimPow.value = t < T.statuesIn ? 5 : id === 'steve' ? 12 : id === 'spelunky' || id === 'magnus' ? 8 : 11;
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
        // 가장자리 페이드·조명 그라데이션: 트로피 위 가운데가 밝고 양끝·위끝으로 어두워진다(정돈된 곡면, 비평 7)
        f.lit[i] *= wallShade[i] ?? 1;
      }
      f.uniforms.level.value = 1.25;
      f.uniforms.sat.value = 0.86;
      f.uniforms.keyMix.value = 0.5;
      f.uniforms.keyPos.value.set(0, 9, 6);
      f.uniforms.keyRange.value = w.radius * 1.6;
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
          f.lit[pi] = (Math.max(f.lit[pi], 1) + 0.2 * kk) / (1 - 0.4 * pairK);
        });
        const dim = 1 - 0.3 * k;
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

  /** 림 시각: 석상(얼굴 높이 점)의 반사 상이 검은 단 반사판 위, 화면 안, 트로피 받침 옆에 처음 들어오는 때보다 조금 먼저.
   *  반사판에 들어오지 않는 석상(카메라 등 뒤 = 띠·기둥 금에 비친다)은 그 뒤에 0.6초 간격 */
  const scheduleRims = () => {
    const out = new Map<StatueId, number>();
    const cam = new THREE.PerspectiveCamera();
    const img = new THREE.Vector3();
    const hit = new THREE.Vector3();
    const v = new THREE.Vector3();
    const top = ctx.stageTop;
    const socle = new THREE.Box3(new THREE.Vector3(-1.2, top, -1.2), new THREE.Vector3(1.2, top + 0.35, 1.2));
    for (const id of STATUE_ORDER) {
      const st = kit.statues[id];
      if (!st) continue;
      for (let t = T.land - 0.4; t < T.bandEnd; t += 1 / 30) {
        camAt(t, cam);
        let seen = 0;
        for (const fy of [0.55, 0.8]) {
          st.focus([0, STATUES[id].height * fy, 0], img);
          img.y = 2 * top - img.y;
          // 반사점이 단 윗면(8.55 × 4.35) 안
          const k = (cam.position.y - top) / (cam.position.y - img.y);
          hit.lerpVectors(cam.position, img, k);
          if (Math.abs(hit.x) > 7.9 || hit.z < -6.5 || hit.z > 5.3) continue;
          v.copy(img).project(cam);
          if (Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.92 || v.z > 1) continue;
          const r = projRect(socle, cam);
          if (v.x > r.x0 - 0.02 && v.x < r.x1 + 0.02) continue;
          seen++;
        }
        if (seen > 0) {
          out.set(id, Math.max(T.land + 0.2, t - 0.15));
          break;
        }
      }
    }
    // 반사판에 들어오지 않는 석상(카메라 등 뒤: 띠 금에 큐브 반사로 비친다)이 먼저(일라오이 = 야시로 주력이 첫 색), 그 뒤 반사판 순서
    let last = T.land + 0.3 - 0.6;
    for (const id of R.plan.rims.map((r) => r[0])) {
      if (out.has(id)) continue;
      last += 0.6;
      out.set(id, last);
    }
    const order = [...out.entries()].sort((a, b) => a[1] - b[1]);
    last = -Infinity;
    for (const e of order) {
      e[1] = Math.max(e[1], last + 0.55);
      last = e[1];
      out.set(e[0], e[1]);
    }
    return out;
  };

  const begin = () => {
    R = rig(kit.portrait);
    rimAt = scheduleRims();
    if (typeof window !== 'undefined' && window.location.pathname.endsWith('/lab')) console.warn('o411 rims', JSON.stringify([...rimAt.entries()].map(([k, v]) => [k, +v.toFixed(2)])));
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
