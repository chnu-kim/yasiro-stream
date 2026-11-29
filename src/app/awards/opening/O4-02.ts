// 오프닝 4차 O4-02 "한 컷 롱테이크 반 바퀴(석상 앞 감속)" 손질판(18.7초, 컷 없음).
// 근거: research4/synthesis.md O4-02 절, 공통 가드 §1, 공통 이음 §2, cand4/O4-02/critique.md 고칠 목록. 키트는 stage/opening(proto/opening4-kit r3).
//   0–2.0    입장 카메라에서 앞으로 빨려 들어가 받침 각인 띠 초근접에서 멈추듯 감속
//   2.0–5.2  띠를 따라 옆으로 미끄러진다. 글자 방향으로 움직여 '2026 · YASIRO GAME AWARDS'를 앞에서부터 읽는다
//   5.2–7.4  비틀린 기둥 앞에서 나선으로 오른다
//   7.4–9.2  꿀붕이 머리 옆을 지나 위로 빠지며 물러난다(매크로 → 무대)
//   9.2–15.0 트로피 둘레 반 바퀴. 석상 여섯을 하나씩(원 위 간격 6~8m): 실루엣이 강한 셋(해병·스티브·일라오이)은 0.9초쯤
//            각속도 15%까지 늦추고, 나머지 셋은 지나가며 림만
//   15.0–16.4 카메라가 트로피 정면에 서고, 트로피 뒤 가운데에서 양옆으로 92편 벽이 켜진다
//   16.4–18.7 92편 모두 화면 안(트로피는 벽 가운데 감실 앞, 석상은 벽 아래)
//   17.2–18.7 첫 판 두 편이 벽에서 대결 카드 자리로 와 18.7에 DOM 카드로 이어진다
// 카메라는 키프레임이 아니라 해석식이다: 각도는 각속도 곡선을 적분하고(석상 앞 감속은 각속도를 누르는 골), 반지름·높이·바라볼 점은
// 단조 3차 곡선. 그래서 구간 경계에서 멈췄다 가는 일이 없다(CameraPath 키 사이 inOut은 키마다 속도가 0이 됐다).
// 각도는 늘어나는 쪽으로 돈다(띠 글자가 왼쪽에서 오른쪽으로 읽힌다).
import * as THREE from 'three';
import type { CamSample } from '../stage/opening/camera';
import { CameraPath, STATUE_ORDER, STATUES, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import { posterWave } from '../stage/opening';
import type { OpeningController } from './controller';

type V = [number, number, number];
const TAU = Math.PI * 2;

export const O4_02 = { id: 'O4-02', length: 19.4, handoffAt: 18.7 } as const;

// ── 곡선 도구 ──
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** Beta(2,4) 누적: 속도 0에서 출발해 앞쪽 1/4에서 가장 빠르고 길게 감속(빨려 들어가 멈추듯) */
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
    const w2 = (t[i + 1] - t[i]) + 2 * (t[i] - t[i - 1]);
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

// ── 구도 값(가로 / 세로) ──
interface Read {
  id: StatueId;
  /** 읽히는 시각(오프닝 시계) */
  t: number;
  /** true = 각속도를 15%까지 오래 누른다(실루엣이 강한 셋), false = 지나가며 림만(사람형 셋: 몸 정면을 오래 비추지 않는다) */
  dwell: boolean;
}
interface Plan {
  reads: Read[];
  /** 석상 원 반지름·카메라 진행 쪽으로 비킨 각(rad)·크기(받침 위 높이 m)·받침 높이 */
  statueR: number;
  statueOff: number;
  statueH: number;
  plinth: number;
  /** 띠 장면 시작 각(rad). 각인 '2026'이 이 각 왼쪽에 오게 띠를 돌린다(bandTurn) */
  startAngle: number;
  bandTurn: number;
  /** 각속도(rad/s) 키. 각도는 늘어나는 쪽으로 돈다 */
  speed: [number, number][];
  /** 반 바퀴 끝 각(정면 = 2π) */
  endAngle: number;
  radius: [number, number][];
  height: [number, number][];
  /** 바라볼 점: 카메라 각에서 진행 쪽으로 비킨 각, 축에서 거리, 높이 */
  lookOff: [number, number][];
  lookR: [number, number][];
  lookY: [number, number][];
  fov: [number, number][];
  aperture: [number, number][];
  /** 반 바퀴에서 읽히는 석상 쪽으로 바라볼 점을 끄는 정도(0~1) */
  lookBias: number;
  /** 92편 벽(화면 공간 격자를 원통에 붙인다): 원통 반지름·중심 z, 화면 안 위·옆 한계와 아래 최소(NDC) */
  wall: { radius: number; cz: number; top: number; side: number; bottom: number };
}

// 읽는 순서: 마지막(정면 가까이)이 야시로 주력 일라오이
const READS: Read[] = [
  { id: 'marine', t: 9.75, dwell: true },
  { id: 'spelunky', t: 10.9, dwell: false },
  { id: 'steve', t: 11.85, dwell: true },
  { id: 'magnus', t: 12.95, dwell: false },
  { id: 'eve', t: 13.6, dwell: false },
  { id: 'illaoi', t: 14.6, dwell: true },
];
/** 석상마다 카메라가 보는 곳: 사람형은 머리·소품 실루엣, 몸통 정면은 피한다 */
const READ_FOCUS: Record<StatueId, 'face' | 'prop'> = { marine: 'face', spelunky: 'face', steve: 'prop', magnus: 'prop', eve: 'face', illaoi: 'prop' };

const LANDSCAPE: Plan = {
  reads: READS,
  statueR: 14,
  statueOff: 0.2,
  statueH: 4.5,
  plinth: 1.1,
  startAngle: -1.3,
  bandTurn: -1.55,
  speed: [
    [2.0, 0],
    [2.6, 0.5],
    [5.0, 0.5],
    [5.6, 0.8],
    [7.4, 0.85],
    [8.4, 0.62],
    [9.2, 0.95],
    [14.8, 0.95],
    [15.7, 0.3],
    [16.6, 0.06],
    [18.7, 0.02],
    [19.4, 0.01],
  ],
  endAngle: TAU + 0.01,
  radius: [
    [2.0, 2.5],
    [5.0, 2.35],
    [5.6, 1.6],
    [7.4, 1.5],
    [8.1, 3.2],
    [8.9, 11],
    [9.6, 18.6],
    [14.8, 19.0],
    [16.0, 21.0],
    [18.7, 21.4],
  ],
  // 반 바퀴는 낮게(석상이 뒤 하늘을 등지고 실루엣으로 선다), 끝에서 올라서며 92편 벽을 연다
  height: [
    [2.0, 1.9],
    [5.0, 1.92],
    [5.6, 2.35],
    [7.4, 6.35],
    [8.1, 8.3],
    [8.8, 7.2],
    [9.6, 3.0],
    [14.8, 3.2],
    [16.0, 9.0],
    [18.7, 9.3],
  ],
  lookOff: [
    [2.0, 0.14],
    [5.0, 0.14],
    [5.6, 0.5],
    [7.4, 0.5],
    [8.3, 0],
    [18.7, 0],
  ],
  lookR: [
    [2.0, 1.19],
    [5.0, 1.19],
    [5.6, 0.35],
    [7.4, 0.3],
    [8.3, 0],
    [18.7, 0],
  ],
  lookY: [
    [2.0, 1.75],
    [5.0, 1.76],
    [5.6, 2.9],
    [7.4, 6.95],
    [8.3, 7.0],
    [9.6, 5.0],
    [14.8, 5.2],
    [16.0, 6.85],
    [18.7, 7.0],
  ],
  fov: [
    [2.0, 30],
    [5.0, 30],
    [5.6, 33],
    [7.4, 36],
    [9.2, 42],
    [14.8, 42],
    [16.0, 43],
    [18.7, 43],
  ],
  aperture: [
    [1.4, 0],
    [2.0, 0.0012],
    [7.4, 0.0012],
    [8.7, 0.0002],
    [9.5, 0.00003],
    [18.7, 0],
  ],
  lookBias: 0.5,
  wall: { radius: 27, cz: -2, top: 0.76, side: 0.93, bottom: -0.4 },
};

/** 세로 화면: 반지름 0.8배, 화각을 넓혀 위아래로 */
const PORTRAIT: Plan = {
  ...LANDSCAPE,
  // 세로 화면은 옆이 좁아 석상을 거의 정면(트로피 앞)으로 지나가게 하고, 바라볼 점을 석상 쪽으로 더 끈다
  statueR: 11.5,
  statueOff: 0.08,
  statueH: 4.2,
  lookBias: 0.6,
  radius: LANDSCAPE.radius.map(([t, r]) => [t, t < 8.5 ? r : r * 0.8]),
  height: LANDSCAPE.height.map(([t, y]) => [t, t < 9 ? y : t < 15 ? y + 0.8 : y + 3.2]),
  lookY: LANDSCAPE.lookY.map(([t, y]) => [t, t < 9 ? y : t < 15 ? y + 0.4 : y + 5.0]),
  fov: [
    [2.0, 36],
    [5.0, 36],
    [5.6, 44],
    [7.4, 50],
    [9.2, 58],
    [14.8, 60],
    [16.0, 66],
    [18.7, 68],
  ],
  wall: { radius: 30, cz: -2, top: 0.86, side: 0.975, bottom: -0.5 },
};

/** 각속도 적분표(오프닝 시계 2.0~끝, 1/240초) */
function angleTable(p: Plan) {
  const speed = mono(p.speed);
  const dt = 1 / 240;
  const t0 = 2.0;
  const n = Math.ceil((O4_02.length - t0) / dt) + 1;
  const a = new Float32Array(n);
  // 석상 앞 감속: 머무는 석상은 각속도를 12%까지 0.9초 남짓(골 폭 0.6), 지나가는 석상은 55%까지 잠깐(0.22)
  const dip = (t: number) => {
    let k = 1;
    for (const r of p.reads) k *= r.dwell ? 1 - 0.88 * Math.exp(-Math.pow((t - r.t) / 0.6, 2)) : 1 - 0.45 * Math.exp(-Math.pow((t - r.t) / 0.22, 2));
    return k;
  };
  let acc = 0;
  for (let i = 0; i < n; i++) {
    a[i] = acc;
    const t = t0 + i * dt;
    acc += speed(t + dt / 2) * dip(t + dt / 2) * dt;
  }
  // 반 바퀴 끝 각을 맞춘다: 궤도 구간(9.0~16.0)에 걸쳐 고르게 보정
  const start = p.startAngle;
  const raw = start + a[n - 1];
  const corr = p.endAngle - raw;
  const ang = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt;
    ang[i] = start + a[i] + corr * smooth(9.0, 16.0, t);
  }
  return (t: number) => {
    const f = Math.min(Math.max((t - t0) / dt, 0), n - 1);
    const i = Math.floor(f);
    const j = Math.min(i + 1, n - 1);
    return ang[i] + (ang[j] - ang[i]) * (f - i);
  };
}

interface Rig {
  plan: Plan;
  angle: (t: number) => number;
  radius: (t: number) => number;
  height: (t: number) => number;
  lookOff: (t: number) => number;
  lookR: (t: number) => number;
  lookY: (t: number) => number;
  fov: (t: number) => number;
  aperture: (t: number) => number;
}

function rig(portrait: boolean): Rig {
  const plan = portrait ? PORTRAIT : LANDSCAPE;
  return {
    plan,
    angle: angleTable(plan),
    radius: mono(plan.radius),
    height: mono(plan.height),
    lookOff: mono(plan.lookOff),
    lookR: mono(plan.lookR),
    lookY: mono(plan.lookY),
    fov: mono(plan.fov),
    aperture: mono(plan.aperture),
  };
}

const polar = (a: number, r: number, y: number, out: THREE.Vector3) => out.set(Math.sin(a) * r, y, Math.cos(a) * r);

/** 시각 t의 '궤도 몫' 카메라(출발 0~2초 구간은 따로 섞는다) */
function orbitPose(R: Rig, t: number, out: { pos: THREE.Vector3; look: THREE.Vector3 }) {
  const tt = Math.max(t, 2.0);
  const a = R.angle(tt);
  polar(a, R.radius(tt), R.height(tt), out.pos);
  polar(a + R.lookOff(tt), R.lookR(tt), R.lookY(tt), out.look);
}

/** 석상 배치: 읽히는 시각의 카메라 각에서 진행 쪽으로 statueOff만큼 비킨 자리, 그 시각 카메라를 바라본다. 높이를 맞춰 크기를 정한다 */
export function o402Placement(portrait: boolean): Partial<Record<StatueId, StatuePlacement>> {
  const R = rig(portrait);
  const p = R.plan;
  const out: Partial<Record<StatueId, StatuePlacement>> = {};
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  for (const r of p.reads) {
    orbitPose(R, r.t, cam);
    const a = R.angle(r.t) + p.statueOff;
    const pos = polar(a, p.statueR, -0.25, new THREE.Vector3());
    // 오토바이(매그너스)는 길어서 조금 작게, 사람형은 같은 높이
    const h = r.id === 'magnus' ? p.statueH * 0.88 : r.id === 'spelunky' ? p.statueH * 0.95 : p.statueH;
    out[r.id] = { pos: pos.toArray() as V, face: cam.pos.toArray() as V, scale: h / STATUES[r.id].height, plinth: p.plinth, base: 'rock' };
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

/** 석상 그룹 안에서 빛이 아닌 것(받침·석상·안개 판)만 켜고 끈다. 빛을 숨기면 셰이더 빛 개수가 바뀌어 전부 다시 컴파일된다 */
function showStatue(kit: OpeningKit, id: StatueId, on: boolean) {
  const s = kit.statues[id];
  if (!s) return;
  for (const c of s.group.children) if (!(c as THREE.Light).isLight && (c as THREE.Mesh).isMesh) c.visible = on;
}

export interface O402Handle {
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

/** O4-02 안무를 키트에 붙인다. ctl은 화면 쪽 연결부(대진 쌍·카드 자리·신호) */
export function attachO402(kit: OpeningKit, ctl: OpeningController): O402Handle {
  const ctx = kit.ctx;
  const g = ctx.gains;
  const tmpCam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  let R = rig(kit.portrait);
  let mode: 'idle' | 'run' | 'seek' | 'warm' = 'idle';
  let T = 0;
  let speedK = 1;
  const startPos = new THREE.Vector3(0, 5.0, 19.8);
  const startLook = new THREE.Vector3(0, 4.85, 0);
  let startFov = 34;

  kit.manual = true;
  kit.camera.portraitFov = 1;
  kit.macroKey.angle = 0.13;
  // 각인 띠: '2026'이 띠 장면 첫 화면 왼쪽에 오게 돌린다(카메라가 글자 방향으로 미끄러져 앞에서부터 읽힌다)
  if (kit.engraving) kit.engraving.rotation.y = R.plan.bandTurn;

  // 석상 림: 한 석상 한 색. 둘째 림은 같은 색을 따뜻한 흰색 쪽으로 0.4 섞는다(가드 '림 색').
  // 림은 매 프레임 카메라 반대쪽(석상 바로 뒤)으로 옮긴다: 카메라에 보이는 면 중 빛을 받는 곳은 윤곽 한 줄뿐이다
  // (r3: 림이 석상 뒤 고정 자리라 카메라가 옆으로 돌면 면 전체가 분홍·청록으로 물들어 점토·네온으로 읽혔다, 비평 2)
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.rim.color.set(s.def.rim).lerp(new THREE.Color(0xffffff), 0.12);
    s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
    s.rim.angle = 0.42;
    s.rim2.angle = 0.42;
    s.rim.penumbra = 0.7;
    s.rim2.penumbra = 0.7;
    s.rim.distance = 14;
    s.rim2.distance = 14;
    s.key.distance = 14;
    s.key.angle = 0.42;
  }
  // 금 끝 스폿: 지금 읽히는 석상의 금 소품(우상·곡괭이·채찍·검·바퀴 테)에만 좁게. 빛 하나를 석상 사이로 옮긴다(빛 개수가 늘면 모든 재질이 다시 컴파일된다)
  const goldSpot = new THREE.SpotLight(0xffe4b8, 0, 12, 0.11, 0.65, 1.3);
  kit.fill.parent?.add(goldSpot, goldSpot.target);

  // ── 92편 벽: 끝 장면 카메라 화면에 맞춘 격자를 원통 안쪽에 붙인다 ──
  // 트로피는 벽 가운데 감실(빈 칸 한 덩어리) 앞에 서고, 석상은 벽 아랫단 아래에 남는다(r3: 가리는 칸을 낱낱이 비워 벽이 구멍 났다, 비평 4)
  let wallSlots: Slot[] | null = null;
  let wallInfo = { cols: 0, rows: 0, cellPx: 0 };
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
    const s = kit.statues[id];
    const b = new THREE.Box3();
    if (!s) return b;
    s.group.updateMatrixWorld(true);
    for (const c of s.group.children) {
      const m = c as THREE.Mesh;
      if (m.isMesh && m !== s.glow) b.expandByObject(m);
    }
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
  // 칸에서 판이 차지하는 폭(나머지는 틈). 세로 화면은 틈을 줄여 판을 키운다(36px 이상, 비평 8)
  const POSTER_FILL = kit.portrait ? 0.95 : 0.88;
  const buildWall = () => {
    const f = kit.posters;
    if (!f) return;
    const w = R.plan.wall;
    const W = Math.max(1, ctx.renderer.domElement.clientWidth);
    const H = Math.max(1, ctx.renderer.domElement.clientHeight);
    // 벽이 모두 보여야 하는 때(16.4~18.7)의 세 카메라. 격자는 가운데 카메라 화면에 맞추고, 감실·아래 한계는 셋을 합쳐 잡는다
    const cams = [16.4, 17.5, 18.65].map((t) => camAt(t, new THREE.PerspectiveCamera()));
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
      // 석상은 벽 아래에 남는다: 화면 안에 든 석상의 머리 위를 벽 아랫단으로
      for (const id of STATUE_ORDER) {
        const r = projRect(statueBox(id), c);
        if (r.behind || r.x1 < -1 || r.x0 > 1 || r.y1 < -1 || r.y0 > 1) continue;
        floorY = Math.max(floorY, r.y1 + 0.03);
      }
    }
    // 감실은 좌우 대칭, 위로 한 칸쯤 여유
    const nx = Math.max(Math.abs(niche.x0), Math.abs(niche.x1)) + 0.025;
    const nTop = niche.y1 + 0.04;
    // 세로 화면은 벽을 트로피 위에만(좁은 화면에서 감실은 벽 아래 가운데가 뚫린 구멍으로 보였다)
    if (kit.portrait) floorY = Math.max(floorY, nTop);
    // 가로 화면: 맨 윗줄은 오른쪽 위 일시정지 버튼(위에서 약 120px) 아래로(비평 4). 세로 화면은 버튼이 오른쪽 아래라 벽(트로피 위)과 겹치지 않는다
    const top = kit.portrait ? w.top : Math.min(w.top, 1 - (2 * 140) / H);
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
          // 감실과 겹치는 칸은 비운다(한 덩어리)
          if (x + cw / 2 > -nx && x - cw / 2 < nx && y - ch / 2 < nTop) continue;
          pick.push({ x, y });
        }
      }
      if (pick.length >= n) break;
    }
    // 남는 칸은 맨 윗줄·맨 아랫줄 바깥 모서리부터 번갈아 덜어 낸다(둥근 모서리 직사각형). 한 줄만 덜면 외톨이 판 몇 장이 굴뚝처럼 남았다
    let fromTop = true;
    while (pick.length > n) {
      const ys = pick.map((p) => p.y);
      const edgeY = fromTop ? Math.max(...ys) : Math.min(...ys);
      fromTop = !fromTop;
      const row = pick.filter((p) => Math.abs(p.y - edgeY) < 1e-6);
      row.sort((a, b) => Math.abs(b.x) - Math.abs(a.x));
      // 좌우 번갈아(같은 |x|면 왼쪽부터)
      pick.splice(pick.indexOf(row[0]), 1);
    }
    const cellPx = (cw * W) / 2;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const o = cam.position;
    const slots: Slot[] = pick.map((p, i) => {
      const d = new THREE.Vector3(p.x, p.y, 0.5).unproject(cam).sub(o).normalize();
      // 원통 x² + (z − cz)² = R² 과 만나는 먼 점
      const oz = o.z - w.cz;
      const a = d.x * d.x + d.z * d.z;
      const b = 2 * (o.x * d.x + oz * d.z);
      const c = o.x * o.x + oz * oz - w.radius * w.radius;
      const tt = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
      const P = o.clone().addScaledVector(d, tt);
      const depth = P.clone().sub(o).dot(fwd);
      const s = cellPx * POSTER_FILL * ((2 * depth * tanH) / H);
      // 판은 카메라 쪽을 보되 원통 축 쪽으로 조금(벽이 휘어 보이게), 기울기는 아주 조금 흔든다
      const toward = new THREE.Vector3(0, P.y, w.cz).lerp(o, 0.85);
      const q = lookQ(P, toward).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(i, 5) - 0.5) * 0.05, (hash(i, 7) - 0.5) * 0.05, (hash(i, 9) - 0.5) * 0.02)));
      return { p: P, q, s };
    });
    // 트로피 뒤 가운데에서 양옆으로 물결: 원점은 감실 뒤 벽 위
    const cdir = new THREE.Vector3(0, (nTop + niche.y0) / 2, 0.5).unproject(cam).sub(o).normalize();
    const oz = o.z - w.cz;
    const qa = cdir.x * cdir.x + cdir.z * cdir.z;
    const qb = 2 * (o.x * cdir.x + oz * cdir.z);
    const qc = o.x * o.x + oz * oz - w.radius * w.radius;
    wallOrigin.copy(o).addScaledVector(cdir, (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa));
    const far = Math.max(...slots.map((s) => s.p.distanceTo(wallOrigin)));
    // 1.1초 안에 끝까지
    wallSpeed = Math.max(8, far / 1.1);
    wallSlots = slots;
    wallInfo = { cols, rows, cellPx: Math.round(cellPx) };
  };

  // 첫 판 두 편을 카드에 가까운 칸으로 옮긴다(벽에서 날아오는 거리가 짧게, 켜지기 전에만)
  let pairSwapped = false;
  const swapPair = () => {
    const pr = ctl.run.pair;
    if (pairSwapped || !pr || !wallSlots || T > 15.0) return;
    pairSwapped = true;
    const cam = camAt(O4_02.handoffAt, tmpCam);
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
  const aPos = new THREE.Vector3();
  const aLook = new THREE.Vector3();
  const bias = new THREE.Vector3();
  const fv = new THREE.Vector3();
  /** 시각 t에 석상마다 읽힘 무게(0~1). 머무는 석상은 넓게 */
  const readWeight = (r: Read, t: number) => Math.exp(-Math.pow((t - r.t) / (r.dwell ? 0.62 : 0.34), 2));
  function sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    orbitPose(R, t, cache);
    let statueDist = 0;
    let wmax = 0;
    if (t < 2.0) {
      // 출발: 입장 카메라에서 각인 띠로 곧게 빨려 들어간다. 바라볼 점은 조금 먼저 내려간다
      const u = t / 2.0;
      aPos.copy(startPos).lerp(cache.pos, suck(u));
      aLook.copy(startLook).lerp(cache.look, suck(Math.min(1, u * 1.15)));
      o.pos.copy(aPos);
      o.look.copy(aLook);
      o.fov = startFov + (R.fov(2.0) - startFov) * suck(u);
    } else {
      o.pos.copy(cache.pos);
      o.look.copy(cache.look);
      o.fov = R.fov(t);
      // 반 바퀴: 읽히는 석상의 머리·소품 쪽으로 바라볼 점을 끈다(석상 하나가 화면 한쪽을 크게 차지하고, 트로피는 반대쪽 멀리)
      if (t > 8.6) {
        bias.set(0, 0, 0);
        let wsum = 0;
        for (const r of R.plan.reads) {
          const s = kit.statues[r.id];
          if (!s) continue;
          const w = readWeight(r, t) * (r.dwell ? 1 : 0.6);
          if (w < 1e-3) continue;
          s.focus(READ_FOCUS[r.id], fv);
          if (w > wmax) {
            wmax = w;
            statueDist = fv.distanceTo(o.pos);
          }
          bias.addScaledVector(fv.sub(o.look), w);
          wsum += w;
        }
        if (wsum > 0) o.look.addScaledVector(bias, R.plan.lookBias);
      }
    }
    // 초점: 가까운 매크로는 바라볼 점까지, 궤도는 트로피와 읽히는 석상 사이
    const trophyDist = Math.hypot(o.pos.x, o.pos.z);
    o.focus = t < 8.3 ? o.pos.distanceTo(o.look) : trophyDist + (statueDist - trophyDist) * Math.min(1, wmax);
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
  ctx.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!marble && m && (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial && m.clearcoat > 0.5 && m.metalness < 0.5)
      marble = { m, cc: m.clearcoat, r: m.roughness, env: m.envMapIntensity };
  });
  const tameMarble = (k: number, rough = k) => {
    const mb = marble as { m: THREE.MeshPhysicalMaterial; cc: number; r: number; env: number } | null;
    if (!mb) return;
    mb.m.clearcoat = mb.cc * (1 - 0.95 * k);
    mb.m.roughness = mb.r + (0.78 - mb.r) * rough;
    mb.m.envMapIntensity = mb.env * (1 - 0.8 * k);
  };
  // 뒤 하늘 안개: 반 바퀴 동안 따뜻한 회색(r3의 보라는 칙칙했다, 비평 7). 원래 색을 적어 둔다
  const bd0 = { low: kit.backdrop.low.clone(), high: kit.backdrop.high.clone() };
  const warmLow = new THREE.Color(0x3a332c);
  const warmHigh = new THREE.Color(0x15130f);

  // ── 상태 ──
  const neutral = () => {
    tameMarble(0);
    ctx.halo.visible = true;
    kit.camera.path = null;
    kit.macro = 0;
    kit.exposure = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.backdrop.level = 0;
    kit.backdrop.low.copy(bd0.low);
    kit.backdrop.high.copy(bd0.high);
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.macroKey.intensity = 0;
    goldSpot.intensity = 0;
    if (kit.posters) kit.posters.group.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      showStatue(kit, id, false);
      s.rimLevel = 0;
      s.keyLevel = 0;
      s.glowLevel = 0;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as Record<string, { value: THREE.Vector3 | number }> | undefined;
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
    // 그림 면 = 판 폭 0.94배, 높이 = 폭 4/3
    return { p, q: cam.quaternion.clone(), s: (worldH * 0.75) / 0.94 };
  };

  // 셰이더 림 세기 배율(복셀 스티브는 칸 모서리가 격자 네온이 되지 않게 낮게)
  const RIM_GAIN: Partial<Record<StatueId, number>> = { steve: 0.7, magnus: 1.1, illaoi: 0.6, marine: 0.8, eve: 0.35 };
  // 금 끝 스폿 배율(빛 막대처럼 날던 곡괭이·배기관·검은 낮게)
  const SPOT_GAIN: Partial<Record<StatueId, number>> = { steve: 0.4, magnus: 0.5, eve: 0.35, marine: 0.5 };
  const rimCol = new THREE.Color();
  const WHITE = new THREE.Color(0xffffff);
  // 림·스폿 자리 계산용
  const camNow: CamSample = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
  const C = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const wpos = new THREE.Vector3();
  const prop = new THREE.Vector3();

  /** 림 둘을 카메라 반대쪽(석상 바로 뒤, 위)으로. 석상 그룹 좌표로 바꿔 넣는다 */
  const placeRims = (id: StatueId, cam: THREE.Vector3) => {
    const s = kit.statues[id];
    if (!s) return;
    const sc = s.mesh?.scale.x ?? 1;
    const h = s.def.height * sc;
    C.copy(s.group.position);
    C.y += s.plinthTop + h * 0.55;
    dir.subVectors(C, cam).setY(0).normalize();
    side.set(dir.z, 0, -dir.x).multiplyScalar(s.def.rimSide);
    wpos.copy(C).addScaledVector(dir, 6.5).addScaledVector(side, 1.2).addScaledVector(UP, h * 0.55);
    s.rim.position.copy(s.group.worldToLocal(wpos));
    s.rim.target.position.copy(s.group.worldToLocal(wpos.copy(C)));
    // 둘째 림은 위에서(아래에서 올려 비추면 해병 등짐 밑면이 흰 빛 막대가 됐다)
    wpos.copy(C).addScaledVector(dir, 6.0).addScaledVector(side, -2.0).addScaledVector(UP, h * 0.35);
    s.rim2.position.copy(s.group.worldToLocal(wpos));
    s.rim2.target.position.copy(s.group.worldToLocal(wpos.copy(C)));
    s.rim.target.updateMatrixWorld();
    s.rim2.target.updateMatrixWorld();
  };

  function frame(t: number) {
    const f = kit.posters;
    // 무대 요소: 빛줄기·벽은 빨리 끄고, 매크로 동안 트로피 조명은 거의 끈다
    const out = smooth(0.0, 0.7, t);
    g.beams = 1 - out;
    g.wall = 1 - smooth(0.0, 0.9, t);
    g.haze = 1 - 0.6 * out;
    g.dust = 1 - 0.7 * out;
    const macroOn = smooth(0.7, 1.7, t) * (1 - smooth(8.0, 9.2, t));
    // 매크로 세기: 띠는 1, 기둥을 오르며 0.75, 둥근 머리 옆은 0.45(둥근 금은 반사 점이 하얗게 날아 금 풍선처럼 뭉개졌다)
    const macro = macroOn * (1 - 0.25 * smooth(5.0, 6.0, t) - 0.3 * smooth(6.8, 7.6, t));
    kit.macro = macro;
    // 매크로 키: 띠 앞에 멈출 때 0에서 올리고(다가가는 동안은 받침 테·단 윗면에 흰 원반이 비쳤다), 기둥·머리에서는 0.3배(기둥 면 하얀 번짐, 비평 6)
    kit.macroKeyGain = smooth(1.3, 2.3, t) * (1 - 0.92 * smooth(4.7, 5.4, t)) * (kit.portrait ? 1 + 0.5 * (1 - smooth(4.6, 5.4, t)) : 1);
    // 궤도 트로피 조명: 무대 조명을 0.5까지 되살린다. 다가가는 동안 위 조명이 단 윗면을 하얗게 비추지 않게 매크로보다 먼저 낮춘다
    const lightsDown = Math.max(macroOn, smooth(0.25, 1.15, t) * (1 - smooth(8.0, 9.2, t)));
    g.lights = 1 - 0.97 * lightsDown - 0.5 * smooth(8.0, 9.2, t) * (1 - lightsDown);
    g.halo = 1 - smooth(0.0, 0.8, t);
    ctx.halo.visible = g.halo > 0.01;
    kit.stairEdge = 1 - smooth(0.4, 1.2, t);
    // 기둥·머리 매크로는 블룸 문턱을 더 올린다(앱 녹화에서 기둥 면 반사가 흰 덩어리로 번졌다)
    kit.bloomThreshold = t < 0.6 ? null : 1.05 + 0.5 * smooth(4.6, 5.2, t) * (1 - smooth(8.2, 9.2, t));
    // 노출: 머리 옆은 조금 낮게, 반 바퀴는 한 단계 올린다(석상 형태가 어둠에 묻혔다, 비평 7). 세로 화면 띠는 밝게(글자가 작고 어두웠다, 비평 8)
    const bandLift = (kit.portrait ? 0.6 : 0.3) * smooth(1.0, 2.0, t) * (1 - smooth(4.8, 5.6, t));
    kit.exposure = 1 + bandLift - 0.25 * smooth(4.8, 5.6, t) * (1 - smooth(8.2, 9.0, t)) - 0.12 * smooth(6.6, 7.4, t) * (1 - smooth(8.2, 9.0, t)) + 0.12 * smooth(8.6, 9.8, t);
    kit.floorReflect = 1 - 0.85 * smooth(0.0, 1.2, t) + 0.15 * smooth(9.0, 10.0, t);
    // 뒤 하늘 안개: 따뜻한 회색. 석상 실루엣이 떨어져 보이게(반 바퀴 동안), 92편이 켜지면 물러난다
    const warm = smooth(7.5, 8.5, t);
    kit.backdrop.low.copy(bd0.low).lerp(warmLow, warm);
    kit.backdrop.high.copy(bd0.high).lerp(warmHigh, warm);
    kit.backdrop.level = 1.0 * smooth(8.4, 9.8, t) * (1 - 0.5 * smooth(15.2, 16.4, t));
    kit.fill.intensity = 1.1 * smooth(8.6, 9.8, t);
    // 단상 대리석: 오프닝 동안 반사를 죽인다(매크로 라이트 카드·석상 조명이 계단 위 흰 빛 막대·흰 점으로 비쳤다)
    tameMarble(smooth(0.0, 0.8, t), Math.max(0.4 * smooth(0.0, 0.8, t), smooth(7.4, 8.9, t)));
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.engraving) kit.engraving.visible = true;

    // 매크로 키: 카메라 뒤 옆 위에서 바라보는 점으로(반사띠가 글자·결을 따라 흐른다)
    if (macro > 0) {
      const a = R.angle(Math.max(t, 2));
      const smp = kit.camera.last;
      const look = smp ? smp.look : cache.look;
      if (t < 5.0) kp.set(Math.sin(a - 1.55) * 3.0, 3.3, Math.cos(a - 1.55) * 3.0);
      else kp.set(Math.sin(a - 1.9) * 3.4, look.y + 2.6, Math.cos(a - 1.9) * 3.4);
      macroKeyAt(kp, look);
    }

    // 석상: 반 바퀴 시작 전에 켠다(카메라 뒤·옆에 있어 켜지는 순간은 안 보인다)
    const statuesOn = t > 8.6;
    sample(t, camNow);
    const settle = smooth(15.0, 16.4, t);
    let best: Read | null = null;
    let bestW = 0;
    for (const r of R.plan.reads) {
      const s = kit.statues[r.id];
      if (!s) continue;
      showStatue(kit, r.id, statuesOn);
      const w = readWeight(r, t);
      const before = smooth(r.t - 1.1, r.t - 0.2, t);
      // 다가가면 켜지고(0.3 → 1.5), 지나가면 0.45로 남는다. 끝 장면은 모두 0.45
      const peak = r.dwell ? 1.6 : 1.2;
      // 끝 장면: 카메라 가까운 석상(화면 가장자리에 잘려 걸리는 것)은 어둠으로 물러나고, 트로피 뒤 먼 석상만 림을 남긴다
      const far = smooth(12, 17, s.group.position.distanceTo(camNow.pos));
      const lvl = statuesOn ? Math.max(0.3 * (1 - settle), before * (0.45 + (peak - 0.45) * w) * (1 - settle), 0.5 * far * settle) * smooth(8.6, 9.6, t) : 0;
      // 윤곽 림은 셰이더(프레넬 한 줄), 뒤 점광은 아주 약하게만 남긴다(형태의 등 쪽 볼륨)
      s.rimLevel = 0.15 * lvl;
      const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as Record<string, { value: THREE.Vector3 | number }> | undefined;
      if (u) {
        rimCol.set(s.def.rim).lerp(WHITE, 0.25);
        (u.uRimCol.value as THREE.Vector3).set(rimCol.r, rimCol.g, rimCol.b).multiplyScalar(lvl * (RIM_GAIN[r.id] ?? 1.4));
        (u.uRimDir.value as THREE.Vector3).set(s.def.rimSide * 0.55, 0.6, -0.6).normalize();
        // 평평한 면·얇은 띠(해병 등짐, 이브 포니테일, 일라오이 땋은 머리)는 비스듬히 보이면 면 전체가 림을 받아 지수를 높인다
        u.uRimPow.value = r.id === 'steve' ? 9 : r.id === 'spelunky' || r.id === 'magnus' ? 5 : 8;
        u.uRelief.value = 1.8;
      }
      // 정면 키: 읽힐 때 돌 결·망치 자국이 보이게(0.16 → 0.6), 지나간 뒤에도 조금 남긴다(비평 3)
      s.keyLevel = statuesOn ? (0.14 * before + 0.5 * w) * (1 - settle) + 0.12 * far * settle : 0;
      // 뒤 색 안개는 끈다(카메라가 옆·뒤로 돌면 안개 판이 석상 앞에 와 색이 재질처럼 번졌다)
      s.glowLevel = 0;
      if (statuesOn) placeRims(r.id, camNow.pos);
      const ww = w * (r.dwell ? 1 : 0.7) * before;
      if (ww > bestW) {
        bestW = ww;
        best = r;
      }
    }
    // 금 끝 스폿: 지금 읽히는 석상의 금 소품을 카메라 옆 위에서 좁게
    if (statuesOn && best) {
      const s = kit.statues[best.id]!;
      s.focus('prop', prop);
      dir.subVectors(camNow.pos, prop).setY(0).normalize();
      side.set(dir.z, 0, -dir.x);
      goldSpot.position.copy(prop).addScaledVector(dir, 3.2).addScaledVector(side, 1.6).addScaledVector(UP, 2.4);
      goldSpot.target.position.copy(prop);
      goldSpot.target.updateMatrixWorld();
      goldSpot.intensity = 30 * (SPOT_GAIN[best.id] ?? 1) * bestW * (1 - settle);
    } else goldSpot.intensity = 0;

    // 92편
    if (f && wallSlots) {
      const lay = wallSlots;
      f.group.visible = t > 14.0;
      f.blend(lay, lay, 1);
      const w = R.plan.wall;
      // 카메라가 트로피 정면에 설 때 트로피 뒤 가운데에서 양옆으로(비평 5)
      posterWave(f, t, { t0: 15.2, origin: wallOrigin, speed: wallSpeed, peak: 0.3, base: 0, rise: 0.4 });
      for (let i = 0; i < f.count; i++) {
        const on = smooth(0, 1, Math.min(1, f.lit[i]) * 1.6);
        f.slots[i].s = lay[i].s * (0.001 + 0.999 * on);
      }
      f.uniforms.level.value = 1.2;
      f.uniforms.sat.value = 0.86;
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, 7.5, 5);
      f.uniforms.keyRange.value = w.radius * 1.3;
      // 이음: 첫 판 두 편이 벽에서 카드 자리로(17.2~18.65), 나머지는 조금 물러난다
      const pr = ctl.run.pair;
      const cards = ctl.run.cards;
      if (pr && cards && t > 17.1) {
        const k = smooth(17.2, 18.65, t);
        const cam = camAt(Math.min(t, O4_02.handoffAt), tmpCam);
        const vw = cards.viewW;
        const vh = cards.viewH;
        const to = [cardSlot(cards.a, vw, vh, cam), cardSlot(cards.b, vw, vh, cam)];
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
      // 한 프레임: 오프닝에서 켜지는 것을 모두 켠 채로(위촉장 뒤에서) 그린다. 셰이더·텍스처·심도 패스를 미리 올린다
      for (const id of STATUE_ORDER) {
        showStatue(kit, id, true);
        const s = kit.statues[id]!;
        s.rimLevel = 0.01;
        s.glowLevel = 0.05;
      }
      if (kit.posters) kit.posters.group.visible = true;
      kit.backdrop.level = 0.01;
      kit.macro = 1;
      goldSpot.intensity = 0.01;
      kit.camera.path = warmPath;
      mode = 'idle';
      return;
    }
    if (mode === 'run') {
      // 대진이 늦으면 이음 2초 전부터 시계를 늦춰(마지막 장면이 아주 천천히 흐른다) 기다린다
      const waiting = !ctl.run.drawn || !ctl.run.cards;
      const target = waiting && T > O4_02.handoffAt - 2.2 ? 0.06 : 1;
      speedK += (target - speedK) * (1 - Math.exp(-dt / 0.35));
      T += dt * speedK;
      // 대결 화면은 카메라가 각인 띠 앞에서 거의 멈출 때 붙인다(붙이는 순간 메인 스레드가 100ms 넘게 멈춘다)
      // 붙여도 되는 때: 출발 직후(카메라가 막 움직이기 시작) 또는 각인 띠 앞에서 거의 멈춘 뒤
      ctl.mountOpen = T < 0.45 || T > 1.86;
      ctl.time = T;
      if (T > 1.86) ctl.signal('mount');
      if (T >= O4_02.handoffAt) ctl.signal('handoff');
      if (T >= O4_02.length) ctl.signal('end');
    }
    k.time = T;
    k.camera.path = path;
    swapPair();
    frame(T);
  };

  return {
    choreograph,
    start() {
      R = rig(kit.portrait);
      if (kit.engraving) kit.engraving.rotation.y = R.plan.bandTurn;
      startPos.copy(ctx.camera.position);
      startFov = ctx.camera.fov;
      // 입장 카메라가 보던 점(대기 흔들림 포함)
      startLook.copy(new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.camera.quaternion).multiplyScalar(startPos.distanceTo(new THREE.Vector3(0, 4.85, 0))).add(startPos));
      buildWall();
      T = 0;
      speedK = 1;
      pairSwapped = false;
      kit.camera.last = null;
      mode = 'run';
    },
    abort() {
      mode = 'idle';
      for (const key of Object.keys(g) as (keyof typeof g)[]) g[key] = 1;
      neutral();
    },
    prewarm() {
      // 석상·포스터를 켠 상태로 컴파일한다(보이지 않는 물체는 compile이 건너뛴다). 그 뒤 한 프레임을 다 켠 채로 그린다
      for (const id of STATUE_ORDER) {
        showStatue(kit, id, true);
        kit.statues[id]!.glow.visible = true;
      }
      if (kit.posters) kit.posters.group.visible = true;
      // 뒤 하늘 안개·석상 뒤 안개도(보이지 않으면 compile이 건너뛰어 반 바퀴 시작에 100ms 넘게 멈췄다)
      kit.backdrop.mesh.visible = true;
      const prev = { macro: kit.macro, env: ctx.scene.environment };
      kit.macro = 1;
      ctx.scene.environment = kit.macroEnv;
      const job = ctx.renderer.compileAsync(ctx.scene, ctx.camera);
      ctx.scene.environment = prev.env;
      kit.macro = prev.macro;
      void job.catch(() => undefined).then(() => {
        if (mode === 'idle') mode = 'warm';
      });
    },
    seek(t: number) {
      if (mode !== 'seek') {
        R = rig(kit.portrait);
        if (kit.engraving) kit.engraving.rotation.y = R.plan.bandTurn;
        buildWall();
        mode = 'seek';
      }
      ctl.run.drawn = true;
      T = t;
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
      // 가림: 트로피·석상 화면 상자와 겹치는 판(벽 뒤에 있는 것이 판이므로 겹치면 가려진다)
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
      void wallInfo;
      return { inView, minPx: Math.round(minPx), occluded };
    },
  };
}
