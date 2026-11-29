// 오프닝 4차 O4-02 "한 컷 롱테이크 반 바퀴(석상 앞 감속)" (16.5초, 컷 없음).
// 근거: research4/synthesis.md O4-02 절, 공통 가드 §1, 공통 이음 §2. 키트는 stage/opening(proto/opening4-kit r3).
//   0–2.0   입장 카메라에서 앞으로 빨려 들어가 받침 '2026' 각인 띠 초근접에서 멈추듯 감속
//   2.0–4.5 띠를 따라 옆으로 미끄러진다(긴 반사띠가 글자를 지난다)
//   4.5–7.0 비틀린 기둥 앞에서 나선으로 오른다
//   7.0–8.6 꿀붕이 머리 옆을 지나 위로 빠지며 물러난다(매크로 → 무대)
//   8.6–14  트로피 둘레 반 바퀴. 석상 여섯 앞에서 0.3초쯤 늦춰지고(속도 40%) 그 석상의 림이 가장 세다
//   13–15.5 반 바퀴 끝, 트로피 너머 오목 원통 92편이 진행 방향을 따라 켜지고 모두 화면 안
//   15–16.5 첫 판 두 편이 벽에서 대결 카드 자리로 와 16.5에 DOM 카드로 이어진다
// 카메라는 키프레임이 아니라 해석식이다: 각도는 각속도 곡선을 적분하고(석상 앞 감속은 각속도를 누르는 골), 반지름·높이·바라볼 점은
// 단조 3차 곡선. 그래서 구간 경계에서 멈췄다 가는 일이 없다(CameraPath 키 사이 inOut은 키마다 속도가 0이 됐다).
import * as THREE from 'three';
import type { CamSample } from '../stage/opening/camera';
import { CameraPath, STATUE_ORDER, STATUES, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import { layoutCylinder, posterWave } from '../stage/opening';
import type { OpeningController } from './controller';

type V = [number, number, number];
const TAU = Math.PI * 2;

export const O4_02 = { id: 'O4-02', length: 17.2, handoffAt: 16.5 } as const;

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
interface Plan {
  /** 석상을 읽히는 시각(오프닝 시계)과 순서 */
  reads: { id: StatueId; t: number }[];
  /** 석상 원 반지름·카메라 쪽으로 비킨 각(rad)·크기(받침 위 높이 m)·받침 높이 */
  statueR: number;
  statueOff: number;
  statueH: number;
  plinth: number;
  /** 각속도(rad/s) 키. 각도는 줄어드는 쪽으로 돈다 */
  speed: [number, number][];
  /** 반 바퀴 끝 각(앞 = −2π) */
  endAngle: number;
  radius: [number, number][];
  height: [number, number][];
  /** 바라볼 점: 카메라 각에서 앞쪽으로 비킨 각, 축에서 거리, 높이 */
  lookOff: [number, number][];
  lookR: [number, number][];
  lookY: [number, number][];
  fov: [number, number][];
  aperture: [number, number][];
  /** 반 바퀴에서 읽히는 석상 쪽으로 바라볼 점을 끄는 정도(0~1) */
  lookBias?: number;
  /** 92편 원통 */
  wall: { radius: number; rows: number; cols: number; size: number; y0: number; center: V; arc: number };
}

const READ_ORDER: StatueId[] = ['marine', 'steve', 'spelunky', 'magnus', 'eve', 'illaoi'];

const LANDSCAPE: Plan = {
  // 읽는 순서: 마지막(정면 가까이)이 야시로 주력 일라오이
  reads: READ_ORDER.map((id, i) => ({ id, t: 8.95 + i * 0.7 })),
  statueR: 10.6,
  statueOff: 0.2,
  statueH: 4.7,
  plinth: 1.1,
  speed: [
    [2.0, 0],
    [2.7, 0.34],
    [4.2, 0.32],
    [5.0, 0.78],
    [6.6, 0.9],
    [7.6, 0.6],
    [8.6, 0.66],
    [9.0, 0.72],
    [12.2, 0.72],
    [13.0, 0.28],
    [14.5, 0.09],
    [16.5, 0.03],
  ],
  endAngle: -TAU - 0.03,
  radius: [
    [2.0, 2.15],
    [4.3, 1.98],
    [5.0, 1.6],
    [6.9, 1.5],
    [7.7, 2.9],
    [8.4, 10.0],
    [9.1, 17.4],
    [12.4, 18.2],
    [14.2, 18.8],
    [16.5, 19.0],
  ],
  // 반 바퀴는 낮게(석상이 뒤 하늘을 등지고 실루엣으로 선다), 끝에서 올라서며 92편 벽을 연다
  height: [
    [2.0, 1.88],
    [4.4, 1.92],
    [5.0, 2.35],
    [6.9, 6.35],
    [7.6, 8.3],
    [8.3, 7.2],
    [9.1, 3.2],
    [12.4, 3.4],
    [13.9, 6.4],
    [16.5, 7.1],
  ],
  lookOff: [
    [2.0, -0.26],
    [4.4, -0.26],
    [5.0, -0.5],
    [6.9, -0.5],
    [7.8, 0],
    [16.5, 0],
  ],
  lookR: [
    [2.0, 1.19],
    [4.4, 1.19],
    [5.0, 0.35],
    [6.9, 0.3],
    [7.8, 0],
    [16.5, 0],
  ],
  lookY: [
    [2.0, 1.75],
    [4.4, 1.76],
    [5.0, 2.9],
    [6.9, 6.95],
    [7.8, 7.0],
    [9.1, 5.3],
    [12.4, 5.4],
    [13.9, 6.2],
    [16.5, 6.6],
  ],
  fov: [
    [2.0, 30],
    [4.4, 30],
    [5.0, 33],
    [6.9, 36],
    [8.6, 40],
    [12.4, 41],
    [14.2, 45],
    [16.5, 46],
  ],
  aperture: [
    [1.4, 0],
    [2.0, 0.0012],
    [6.9, 0.0012],
    [8.2, 0.0002],
    [9.0, 0.00003],
    [16.5, 0],
  ],
  wall: { radius: 27, rows: 6, cols: 24, size: 2.5, y0: 0.9, center: [0, 0, -3], arc: 2.35 },
};

/** 세로 화면: 반지름 0.8배, 화각을 넓혀 위아래로, 원통은 줄을 늘린 높은 띠 */
const PORTRAIT: Plan = {
  ...LANDSCAPE,
  // 세로 화면은 옆이 좁아 석상을 거의 정면(트로피 앞)으로 지나가게 하고, 바라볼 점을 석상 쪽으로 더 끈다(lookBias)
  statueR: 8.6,
  statueOff: 0.07,
  statueH: 4.3,
  lookBias: 0.45,
  radius: LANDSCAPE.radius.map(([t, r]) => [t, t < 7.8 ? r : r * 0.8]),
  height: LANDSCAPE.height.map(([t, y]) => [t, t < 9 ? y : t < 13 ? y + 1.2 : y + 2.6]),
  lookY: LANDSCAPE.lookY.map(([t, y]) => [t, t < 9 ? y : t < 13 ? y + 0.6 : y + 2.8]),
  fov: [
    [2.0, 36],
    [4.4, 36],
    [5.0, 44],
    [6.9, 50],
    [8.6, 60],
    [12.4, 62],
    [14.2, 66],
    [16.5, 68],
  ],
  wall: { radius: 18, rows: 15, cols: 9, size: 1.5, y0: 0.6, center: [0, 0, -3], arc: 0.92 },
};

/** 각속도 적분표(오프닝 시계 2.0~17, 1/240초) */
function angleTable(p: Plan) {
  const speed = mono(p.speed);
  const dt = 1 / 240;
  const t0 = 2.0;
  const n = Math.ceil((17.2 - t0) / dt) + 1;
  const a = new Float32Array(n);
  // 석상 앞 감속: 읽히는 시각 둘레에서 각속도를 40%까지 누른다(완전 정지 없음, 골 폭 약 0.3초)
  const dip = (t: number) => {
    let k = 1;
    for (const r of p.reads) k *= 1 - 0.6 * Math.exp(-Math.pow((t - r.t) / 0.17, 2));
    return k;
  };
  let acc = 0;
  for (let i = 0; i < n; i++) {
    a[i] = acc;
    const t = t0 + i * dt;
    acc += speed(t + dt / 2) * dip(t + dt / 2) * dt;
  }
  // 반 바퀴 끝 각을 맞춘다: 궤도 구간(8.6~15.5)에 걸쳐 고르게 보정
  const start = 0.62;
  const endIdx = n - 1;
  const raw = start - a[endIdx];
  const corr = p.endAngle - raw;
  const ang = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt;
    ang[i] = start - a[i] + corr * smooth(8.6, 15.5, t);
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

/** 석상 배치: 읽히는 시각의 카메라 각에서 statueOff만큼 비킨 자리, 그 시각 카메라를 바라본다. 높이를 맞춰 크기를 정한다 */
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

  // 석상 림 둘째 색: 한 석상 한 색(림 색과 따뜻한 흰색 0.4 섞음, 가드 '림 색').
  // 빛이 닿는 거리를 석상 둘레로 묶는다(림이 옆 석상·계단에 번져 스티브 칸이 파랗게, 계단에 흰 점이 생겼다)
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
    s.rim.distance = 11;
    s.rim2.distance = 11;
    s.key.distance = 12;
  }

  // ── 92편 원통: 반 바퀴 끝 장면에서 트로피·석상에 가리지 않는 칸만 92개 고른다 ──
  let wallSlots: Slot[] | null = null;
  let wallInfo = { candidates: 0, chosen: 0 };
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
  const occluders = (): THREE.Box3[] => {
    const out: THREE.Box3[] = [];
    const tb = new THREE.Box3().setFromObject(ctx.trophy);
    if (tb.isEmpty()) tb.set(new THREE.Vector3(-1.25, 1.6, -1.25), new THREE.Vector3(1.25, 8.1, 1.25));
    const c = tb.getCenter(new THREE.Vector3());
    const sz = tb.getSize(new THREE.Vector3());
    const part = (w: number, y0: number, y1: number) =>
      new THREE.Box3(new THREE.Vector3(c.x - (sz.x * w) / 2, tb.min.y + sz.y * y0, c.z - (sz.z * w) / 2), new THREE.Vector3(c.x + (sz.x * w) / 2, tb.min.y + sz.y * y1, c.z + (sz.z * w) / 2));
    out.push(part(1, 0, 0.14), part(0.42, 0.13, 0.74), part(0.85, 0.72, 1));
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const b = new THREE.Box3();
      s.group.updateMatrixWorld(true);
      for (const c of s.group.children) {
        const m = c as THREE.Mesh;
        if (m.isMesh && m !== s.glow) b.expandByObject(m);
      }
      if (!b.isEmpty()) out.push(b.expandByScalar(-0.15));
    }
    return out;
  };
  const projRect = (b: THREE.Box3, cam: THREE.Camera) => {
    const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam);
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
  const buildWall = () => {
    const f = kit.posters;
    if (!f) return;
    const w = R.plan.wall;
    const n = w.rows * w.cols;
    const cand = layoutCylinder(n, { radius: w.radius, rows: w.rows, arc: w.arc, size: w.size, y0: w.y0, center: new THREE.Vector3(...w.center), eye: 6, lean: 0.12, depth: 0.5, tilt: 0.04 });
    // 92편이 모두 보여야 하는 시간(13.4~16.0)의 세 자리
    const cams = [14.0, 15.1, 16.2].map((t) => camAt(t, new THREE.PerspectiveCamera()));
    const occ = occluders();
    const rects = cams.map((c) => occ.map((b) => projRect(b, c)));
    const ok: { i: number; score: number }[] = [];
    cand.forEach((s, i) => {
      let good = true;
      let score = 0;
      cams.forEach((c, ci) => {
        const cs = corners(s, c);
        for (const p of cs) if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.93 || p.z > 1) good = false;
        const x0 = Math.min(...cs.map((p) => p.x)), x1 = Math.max(...cs.map((p) => p.x));
        const y0 = Math.min(...cs.map((p) => p.y)), y1 = Math.max(...cs.map((p) => p.y));
        for (const r of rects[ci]) if (x0 < r.x1 + 0.01 && x1 > r.x0 - 0.01 && y0 < r.y1 + 0.01 && y1 > r.y0 - 0.01) good = false;
        if (ci === 1) score = Math.abs(cs[4].x) * 0.6 + Math.abs(cs[4].y - 0.12) * 1.4;
      });
      if (good) ok.push({ i, score });
    });
    ok.sort((a, b) => a.score - b.score);
    const chosen = ok.slice(0, f.count).map((o) => o.i).sort((a, b) => a - b);
    // 모자라면(아주 좁은 화면) 남은 칸을 가까운 순으로 채운다
    if (chosen.length < f.count) {
      const rest = cand.map((_, i) => i).filter((i) => !chosen.includes(i));
      chosen.push(...rest.slice(0, f.count - chosen.length));
    }
    wallSlots = chosen.map((i) => cand[i]);
    wallInfo = { candidates: ok.length, chosen: chosen.length };
  };

  // 첫 판 두 편을 카드에 가까운 칸으로 옮긴다(벽에서 날아오는 거리가 짧게, 켜지기 전에만)
  let pairSwapped = false;
  const swapPair = () => {
    const pr = ctl.run.pair;
    if (pairSwapped || !pr || !wallSlots || T > 12.8) return;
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
  function sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    orbitPose(R, t, cache);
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
      // 반 바퀴: 읽히는 석상 쪽으로 바라볼 점을 조금 끈다(석상이 화면 가장자리에서 잘리지 않게)
      if (t > 8.0) {
        bias.set(0, 0, 0);
        let wsum = 0;
        for (const r of R.plan.reads) {
          const s = kit.statues[r.id];
          if (!s) continue;
          const w = Math.exp(-Math.pow((t - r.t) / 0.55, 2));
          if (w < 1e-3) continue;
          const f = s.focus('base');
          bias.addScaledVector(f.sub(o.look), w);
          wsum += w;
        }
        if (wsum > 0) o.look.addScaledVector(bias, R.plan.lookBias ?? 0.22);
      }
    }
    // 초점: 가까운 매크로는 바라볼 점까지, 궤도는 트로피까지
    o.focus = t < 8 ? o.pos.distanceTo(o.look) : Math.hypot(o.pos.x, o.pos.z);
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
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.macroKey.intensity = 0;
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

  function frame(t: number) {
    const f = kit.posters;
    // 무대 요소: 빛줄기·벽은 빨리 끄고, 매크로 동안 트로피 조명은 거의 끈다
    const out = smooth(0.0, 0.7, t);
    g.beams = 1 - out;
    g.wall = 1 - smooth(0.0, 0.9, t);
    g.haze = 1 - 0.6 * out;
    g.dust = 1 - 0.7 * out;
    const macroOn = smooth(0.7, 1.7, t) * (1 - smooth(7.3, 8.5, t));
    // 매크로 세기: 띠는 1, 기둥을 오르며 0.75, 둥근 머리 옆은 0.5(둥근 금은 반사 점이 하얗게 날았다)
    const macro = macroOn * (1 - 0.25 * smooth(4.4, 5.4, t) - 0.25 * smooth(6.0, 6.8, t));
    kit.macro = macro;
    // 다가가는 동안(카메라가 받침 가장자리를 스칠 때) 매크로 키가 받침 테에 하얀 번짐을 만들었다 → 띠 앞에 멈출 때 올린다
    kit.macroKeyGain = (0.3 + 0.7 * smooth(1.5, 2.3, t)) * (1 - 0.6 * smooth(4.3, 5.0, t) * (1 - smooth(6.6, 7.4, t)));
    // 궤도(8.5~) 트로피 조명: 무대 조명을 0.5까지 되살린다(휘도는 매크로 끝에서 다시 오르기만)
    // 다가가는 동안 위 조명이 단 윗면을 하얗게 비추지 않게 매크로보다 먼저 낮춘다
    const lightsDown = Math.max(macroOn, smooth(0.25, 1.15, t) * (1 - smooth(7.3, 8.5, t)));
    g.lights = 1 - 0.97 * lightsDown - 0.5 * smooth(7.3, 8.5, t) * (1 - lightsDown);
    g.halo = 1 - smooth(0.0, 0.8, t);
    ctx.halo.visible = g.halo > 0.01;
    kit.stairEdge = 1 - smooth(0.4, 1.2, t);
    kit.bloomThreshold = t < 0.6 ? null : 1.05;
    // 노출: 머리 옆은 조금 더 낮게, 석상 비트는 0.72(−0.5EV, 가드)
    kit.exposure = 1 - 0.12 * smooth(6.0, 6.8, t) * (1 - smooth(7.6, 8.4, t)) - 0.2 * smooth(8.0, 9.2, t);
    kit.floorReflect = 1 - 0.85 * smooth(0.0, 1.2, t);
    // 뒤 하늘 안개: 석상 실루엣이 떨어져 보이게(반 바퀴 동안), 92편이 켜지면 조금 물러난다
    kit.backdrop.level = 1.0 * smooth(8.0, 9.6, t) * (1 - 0.45 * smooth(13.0, 14.5, t));
    kit.fill.intensity = 0.8 * smooth(8.2, 9.4, t);
    // 단상 대리석: 오프닝 동안 반사를 죽인다(매크로 라이트 카드·석상 조명이 계단 위 흰 빛 막대·흰 점으로 비쳤다)
    tameMarble(smooth(0.0, 0.8, t), Math.max(0.4 * smooth(0.0, 0.8, t), smooth(7.0, 8.5, t)));
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.engraving) kit.engraving.visible = true;

    // 매크로 키: 카메라 옆 뒤 위에서 바라보는 점으로(반사띠가 글자·결을 따라 흐른다)
    if (macro > 0) {
      const a = R.angle(Math.max(t, 2));
      const smp = kit.camera.last;
      const look = smp ? smp.look : cache.look;
      if (t < 4.6) kp.set(Math.sin(a + 1.55) * 3.0, 3.3, Math.cos(a + 1.55) * 3.0);
      else kp.set(Math.sin(a + 1.9) * 3.4, look.y + 2.6, Math.cos(a + 1.9) * 3.4);
      macroKeyAt(kp, look);
    }

    // 석상: 반 바퀴 시작 전에 켠다(카메라 뒤·옆에 있어 켜지는 순간은 안 보인다)
    const statuesOn = t > 7.6;
    for (const r of R.plan.reads) {
      const s = kit.statues[r.id];
      if (!s) continue;
      showStatue(kit, r.id, statuesOn);
      const w = Math.exp(-Math.pow((t - r.t) / 0.3, 2));
      const before = smooth(r.t - 0.9, r.t - 0.1, t);
      const settle = smooth(13.0, 14.4, t);
      // 다가가면 켜지고(0.2 → 1.25), 지나가면 0.45로 남는다. 끝 장면은 모두 0.45. 정면 키는 읽힐 때만 약하게(실루엣·림으로 읽힌다)
      const peak = r.id === 'magnus' || r.id === 'eve' ? 0.85 : r.id === 'steve' ? 2.2 : r.id === 'illaoi' ? 1.0 : 1.25;
      const endRim = r.id === 'magnus' ? 0.08 : r.id === 'eve' ? 0.22 : 0.45;
      s.rimLevel = statuesOn ? Math.max(0.2 * (1 - settle), before * (0.45 + (peak - 0.45) * w) * (1 - 0.5 * settle), endRim * settle) * smooth(7.6, 8.6, t) : 0;
      s.keyLevel = statuesOn ? 0.16 * w * before * (1 - settle) : 0;
      s.glowLevel = 0.06 * (s.def.glowGain ?? 1) * (0.5 + 0.5 * w);
    }

    // 92편
    if (f) {
      const lay = wallSlots ?? kit.layouts.reveal;
      f.group.visible = t > 8.2;
      f.blend(lay, lay, 1);
      const w = R.plan.wall;
      // 물결은 카메라가 온 쪽(오른쪽 끝)에서 왼쪽으로
      posterWave(f, t, { t0: 12.7, origin: new THREE.Vector3(Math.sin(w.arc / 2) * w.radius, 7, w.center[2] - Math.cos(w.arc / 2) * w.radius), speed: 34, peak: 0.35, base: 0, rise: 0.4 });
      for (let i = 0; i < f.count; i++) {
        const on = smooth(0, 1, Math.min(1, f.lit[i]) * 1.6);
        f.slots[i].s = lay[i].s * (0.001 + 0.999 * on);
      }
      f.uniforms.level.value = 1.2;
      f.uniforms.sat.value = 0.86;
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, 7.5, 5);
      f.uniforms.keyRange.value = w.radius * 1.15;
      // 이음: 첫 판 두 편이 벽에서 카드 자리로(15.0~16.5), 나머지는 조금 물러난다
      const pr = ctl.run.pair;
      const cards = ctl.run.cards;
      if (pr && cards && t > 14.9) {
        const k = smooth(15.0, 16.45, t);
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
    }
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
      buildWall();
      startPos.copy(ctx.camera.position);
      startFov = ctx.camera.fov;
      // 입장 카메라가 보던 점(대기 흔들림 포함)
      startLook.copy(new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.camera.quaternion).multiplyScalar(startPos.distanceTo(new THREE.Vector3(0, 4.85, 0))).add(startPos));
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
      for (const s of wallSlots) {
        const cs = corners(s, cam);
        if (cs.every((p) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1)) inView++;
        const w = (Math.abs(cs[1].x - cs[0].x) * W) / 2;
        const h = (Math.abs(cs[3].y - cs[0].y) * H) / 2;
        minPx = Math.min(minPx, w, h);
      }
      return { inView, minPx: Math.round(minPx), occluded: wallInfo.candidates };
    },
  };
}
