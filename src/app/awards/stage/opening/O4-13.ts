// 오프닝 4차 O4-13 "링이 다시 그어짐: 붓끝이 지나간 자리마다 깨어남" (약 14초, 시작하기 → 첫 판).
// 근거: research4/synthesis.md O4-13 절, research2/self/anatomy.md ②('링이 원인, 빛이 결과').
// 입장에서 그어진 금 링의 붓끝 하나가 오프닝 끝까지 모든 사건을 끈다. 빛은 붓끝 점광(무대 tipLight) 하나뿐이고,
// 고리·붓끝은 입장 링과 같은 3D 금 관(화면 두께 고정, bloom 아래)이다. 2D 효과·흰 섬광·화면 안 광원 막대 없음.
//   0.0–0.5   위촉장이 닫히는 동안 입장 링이 흐려지고 오른쪽 붓끝 하나만 남아 계속 나아간다
//   0.5–1.8   붓끝이 트로피 받침으로 내려오고, 카메라가 붓끝을 놓치지 않고 따라 들어가 각인 띠 옆에 내려앉는다
//   1.8–4.4   붓끝이 띠를 따라 돌며 '2026 · YASIRO GAME AWARDS'를 차례로 비춘다(카메라는 붓끝 뒤를 미끄러짐)
//   4.4–6.6   붓끝이 받침을 넘어 비틀린 기둥을 나선으로 감아 오른다. 카메라는 반대로 천천히 돌며 함께 오른다
//   6.6–7.4   머리 둘레를 한 바퀴 돌아 수평 고리를 닫는다. 카메라는 물러나기 시작한다
//   7.4–8.2   닫힌 고리가 트로피를 감싼 채 단 윗면 높이로 내려앉는다. 내려앉으면 트로피 조명이 들어온다
//   8.2–10.9  고리가 바닥 높이에서 퍼진다. 석상 받침에 닿을 때마다 그 석상이 제 색 림으로 깨어난다(가까운 순, 약 0.4초 간격)
//   10.9–12.7 고리가 92편 원통 발치에 닿아 아래 줄부터 판이 켜지고 고리는 스며 사라진다. 92편 모두 보임
//   12.7–14.1 원통에서 첫 판 두 장이 밝아지며 카메라 앞 카드 자리로 온다. 14.1에 DOM 카드
import * as THREE from 'three';
import { CameraPath, EASE, STATUE_ORDER, layoutCylinder, type CamKey, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from './index';

type V = [number, number, number];

/** 화면 사각형(px, 캔버스 기준) */
export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(없으면 -1). 대진이 오기 전에는 null */
  pair: [number, number] | null;
  /** DOM 카드 그림 상자(캔버스 좌표, px)와 캔버스 크기. MatchScreen이 마운트되면 채운다 */
  rects: { a: CardRect; b: CardRect; vw: number; vh: number } | null;
  /** 이음 준비가 끝났나(대진 도착 + 카드 자리 잼) */
  ready: boolean;
}

/** 비트 시각(오프닝 시계, 초) */
const T = {
  fade: 0.5,
  band: 1.8,
  column: 4.4,
  head: 6.6,
  loop: 7.4,
  land: 8.2,
  /** 첫 석상에 닿는 시각, 그 뒤 석상마다 */
  touch0: 8.65,
  touchGap: 0.38,
  pick: 13.3,
  handoff: 14.7,
};

export const O4_13 = {
  id: 'O4-13',
  handoffAt: T.handoff,
  /** 대진을 기다리기 시작하는 시각(92편이 모두 보이는 drift 안) */
  holdAt: 12.8,
  freezeAt: 13.3,
  length: T.handoff,
};

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** 고리가 지나가는 높이(단 윗면 1.6 바로 위). 석상 받침 윗면도 이 높이에 맞춘다(한 평면) */
const RING_Y = 1.645;
/** 석상 받침 높이(받침 윗면 = 단 윗면) */
const PLINTH = 1.6;

/** 배치(가로): 트로피 둘레 반원, 같은 높이. 가까운 순(= 고리가 닿는 순)으로 반경을 엇갈린다. 일라오이만 왼쪽 앞 가깝게(전경) */
const PLACE_WIDE: Record<StatueId, { r: number; a: number; scale: number }> = {
  // 각(a)은 와이드 카메라(z 18.6)에서 화면 가로 자리가 겹치지 않게 풀었다: 왼쪽 −0.2(일라오이)·−0.33(매그너스)·−0.41(스티브),
  // 오른쪽 0.22(해병)·0.34(이브)·0.45(스펠렁키). 첫 판(a2)은 같은 쪽 석상이 한 덩어리로 겹쳤다
  illaoi: { r: 5.2, a: -0.58, scale: 0.8 },
  marine: { r: 6.3, a: 0.471, scale: 1.0 },
  steve: { r: 7.2, a: -1.382, scale: 0.8 },
  spelunky: { r: 8.1, a: 1.489, scale: 0.92 },
  magnus: { r: 9.5, a: -2.162, scale: 1.0 },
  eve: { r: 10.3, a: 2.194, scale: 1.0 },
};
/** 배치(세로): 좁은 화면에 들게 양옆 가까이, 앞 둘 → 뒤 넷이 거리 순으로 위로 쌓여 보인다 */
const PLACE_TALL: Record<StatueId, { r: number; a: number; scale: number }> = {
  illaoi: { r: 5.0, a: -0.52, scale: 0.72 },
  marine: { r: 5.9, a: 0.5, scale: 0.86 },
  steve: { r: 6.9, a: -2.66, scale: 0.72 },
  spelunky: { r: 7.8, a: 2.68, scale: 0.84 },
  magnus: { r: 9.1, a: -2.8, scale: 0.9 },
  eve: { r: 9.8, a: 2.8, scale: 0.92 },
};

function placeOf(portrait: boolean) {
  return portrait ? PLACE_TALL : PLACE_WIDE;
}

export function placementFor(portrait: boolean): Record<StatueId, StatuePlacement> {
  const src = placeOf(portrait);
  const out = {} as Record<StatueId, StatuePlacement>;
  for (const id of STATUE_ORDER) {
    const p = src[id];
    out[id] = { pos: [Math.sin(p.a) * p.r, 0, Math.cos(p.a) * p.r], scale: p.scale, plinth: PLINTH, base: 'pedestal', face: [0, 0, 16] };
  }
  return out;
}

/** 키트 받침 반지름(index.ts PEDESTAL_R과 같은 값) */
const PEDESTAL_R: Record<StatueId, number> = { illaoi: 1.25, spelunky: 1.1, magnus: 2.15, steve: 1.05, eve: 0.95, marine: 1.35 };

/** 고리가 닿는 순서(가까운 순) */
function touchOrder(portrait: boolean): StatueId[] {
  const src = placeOf(portrait);
  return [...STATUE_ORDER].sort((a, b) => src[a].r - src[b].r);
}

/** 석상마다 림 색 하나 + 둘째 림은 같은 색을 따뜻하게(WCS 문법: 색이 컷마다 제멋대로였다) */
const RIM_COLOR: Partial<Record<StatueId, number>> = { illaoi: 0x9aa890, eve: 0xe07ab8, marine: 0x5a90ff };
const RIM_TRIM: Partial<Record<StatueId, number>> = { illaoi: 0.6, steve: 0.8 };

/** 92편 원통(가로): 트로피 뒤는 비우고(트로피가 가운데 주인공) 양 날개로. 판은 원통 축과 카메라 사이를 본다 */
export function posterLayout(n: number, portrait: boolean): Slot[] {
  if (portrait) {
    // 세로: 7줄 띠를 화면 폭에 맞춰 넓게(12줄 좁은 띠는 판이 19px로 작았다, m1)
    return layoutCylinder(n, { radius: 12.5, rows: 7, arc: 1.5, size: 1.22, center: new THREE.Vector3(0, 0, 0.5), y0: 8.3, eye: 8, lean: 0.3, depth: 0.25, tilt: 0.035 });
  }
  const R = 12.6;
  const rows = 4;
  const perSide = 12;
  const gap = 0.2; // 가운데 비운 반각(rad)
  const half = 1.62; // 날개 끝 반각
  const size = 1.38;
  const h = size / 0.75;
  const rowGap = 0.16;
  const y0 = 5.9;
  const cam = new THREE.Vector3(0, 7, 20);
  const slots: Slot[] = [];
  // 아래 줄부터 채우고, 맨 위 줄은 바깥 끝 둘씩 비운다(96칸 중 92칸)
  const cols: number[] = [];
  for (let c = 0; c < perSide; c++) cols.push(gap + ((half - gap) * (c + 0.5)) / perSide);
  let i = 0;
  for (let r = 0; r < rows && i < n; r++) {
    const left = n - i;
    const inRow = Math.min(perSide * 2, left);
    const use = Math.ceil(inRow / 2);
    for (const side of [-1, 1]) {
      for (let c = 0; c < perSide && i < n; c++) {
        if (c >= use) break;
        const a = side * cols[c];
        const hsh = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
        const jitter = (hsh - Math.floor(hsh) - 0.5) * 0.5;
        const rr = R + jitter;
        const p = new THREE.Vector3(Math.sin(a) * rr, y0 + h / 2 + r * (h + rowGap), -Math.cos(a) * rr);
        // 원통 축(트로피)과 카메라 사이를 본다: 날개 끝 판이 너무 비스듬해 좁게 보였다
        const toAxis = new THREE.Vector3(0, p.y + (6 - p.y) * 0.3, 0).sub(p).normalize();
        const toCam = cam.clone().sub(p).normalize();
        const dir = toAxis.lerp(toCam, 0.5).normalize();
        const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir.clone().negate(), new THREE.Vector3(0, 1, 0));
        const q = new THREE.Quaternion().setFromRotationMatrix(m);
        const tw = (Math.sin(i * 78.233 + 1.3) * 43758.5453) % 1;
        q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tw * 0.05, tw * -0.04, tw * 0.02)));
        slots.push({ p, q, s: size });
        i++;
      }
    }
  }
  return slots;
}

/** 트로피 반지름 윤곽: 높이(월드 y)별 최대 반지름. 붓끝이 표면을 따라 감아 오르게 */
interface Profile {
  y0: number;
  step: number;
  r: Float32Array;
  top: number;
  base: number;
}
function measureTrophy(trophy: THREE.Object3D): Profile | null {
  trophy.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(trophy);
  if (!Number.isFinite(box.max.y) || box.max.y - box.min.y < 2) return null;
  const step = 0.05;
  const y0 = box.min.y;
  const n = Math.ceil((box.max.y - y0) / step) + 1;
  const r = new Float32Array(n);
  const v = new THREE.Vector3();
  trophy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'kit-engraving') return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const stride = pos.count > 60000 ? 3 : 1;
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const k = Math.round((v.y - y0) / step);
      if (k < 0 || k >= n) continue;
      const rr = Math.hypot(v.x - trophy.position.x, v.z - trophy.position.z);
      if (rr > r[k]) r[k] = rr;
    }
  });
  // 빈 칸 메우고 위아래로 넓혀(±0.15m 최대) 붓끝이 모서리를 긁지 않게
  // 위아래 ±0.35m 최대 → 두 번 흐림: 붓끝 나선이 윤곽 계단을 그대로 따라 번개 모양으로 꺾였다(a2)
  let out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let mx = 0;
    for (let j = Math.max(0, k - 7); j <= Math.min(n - 1, k + 7); j++) mx = Math.max(mx, r[j]);
    out[k] = mx;
  }
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, k - 6); j <= Math.min(n - 1, k + 6); j++) {
        sum += out[j];
        cnt++;
      }
      b[k] = sum / cnt;
    }
    out = b;
  }
  return { y0, step, r: out, top: box.max.y, base: box.min.y };
}
function profileAt(p: Profile | null, y: number): number {
  if (!p) return y < 2.0 ? 1.2 : y < 6.2 ? 0.55 : 0.9;
  const k = (y - p.y0) / p.step;
  const i = Math.floor(k);
  if (i < 0) return p.r[0];
  if (i >= p.r.length - 1) return p.r[p.r.length - 1];
  return mix(p.r[i], p.r[i + 1], k - i);
}

// ── 붓끝 관(꼬리 달린 짧은 금 관)과 고리(수평 금 관). 둘 다 화면 두께가 고정된 3D 관이다 ──
const TAIL_N = 72;
const TUBE_M = 6;
const RING_N = 384;

interface Lines {
  tip: THREE.Mesh;
  ring: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  base: THREE.Color;
}

function tubeGeometry(n: number, closed: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const count = n * TUBE_M;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const idx: number[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const i2 = (i + 1) % n;
    for (let j = 0; j < TUBE_M; j++) {
      const j2 = (j + 1) % TUBE_M;
      const a = i * TUBE_M + j, b = i2 * TUBE_M + j, c = i2 * TUBE_M + j2, d = i * TUBE_M + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  g.setIndex(idx);
  g.setDrawRange(0, 0);
  return g;
}

/** 키트에 붓끝·고리 메시를 미리 붙인다(무대 셰이더 예열에 들게 처음부터 장면에, 그리는 범위만 0) */
export function prepareO413(kit: OpeningKit) {
  const scene = kit.ctx.scene;
  if (scene.getObjectByName('o413-tip')) return;
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true, toneMapped: true });
  const tip = new THREE.Mesh(tubeGeometry(TAIL_N, false), mat);
  tip.name = 'o413-tip';
  tip.frustumCulled = false;
  const ring = new THREE.Mesh(tubeGeometry(RING_N, true), mat);
  ring.name = 'o413-ring';
  ring.frustumCulled = false;
  scene.add(tip, ring);
  const lines: Lines = { tip, ring, mat, base: new THREE.Color(0xb8913f).multiplyScalar(0.72 * 0.85) };
  kit.ctx.track({ dispose: () => {
    scene.remove(tip, ring);
    tip.geometry.dispose();
    ring.geometry.dispose();
    mat.dispose();
  } });
  linesOf.set(kit, lines);
  // 멈추면(대진 실패 등) 선을 지운다
  const stop = kit.stop.bind(kit);
  kit.stop = () => {
    tip.geometry.setDrawRange(0, 0);
    ring.geometry.setDrawRange(0, 0);
    stop();
  };
  // 트로피 윤곽은 입장 동안 미리 잰다(오프닝 첫 프레임에 하면 멈칫한다)
  void kit.ready.then(() => {
    const tryMeasure = (n: number) => {
      const p = measureTrophy(kit.ctx.trophy);
      if (p && p.top > 5) profiles.set(kit, p);
      else if (n > 0) window.setTimeout(() => tryMeasure(n - 1), 800);
    };
    tryMeasure(20);
  });
}
const linesOf = new WeakMap<OpeningKit, Lines>();
const profiles = new WeakMap<OpeningKit, Profile>();

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _bn = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** 화면 두께(px 반지름)를 월드 반지름으로 */
function worldRadius(cam: THREE.PerspectiveCamera, p: THREE.Vector3, px: number, vh: number) {
  const d = Math.max(0.05, p.distanceTo(cam.position));
  return (px * d * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / vh;
}

/** 중심선 점들 → 관 정점. rad(i)·bright(i) */
function writeTube(geo: THREE.BufferGeometry, pts: THREE.Vector3[], closed: boolean, rad: (i: number) => number, bright: (i: number) => number, base: THREE.Color, count: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute;
  const n = pts.length;
  for (let i = 0; i < count; i++) {
    const p = pts[i];
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = pts[closed ? (i + 1) % n : Math.min(count - 1, i + 1)];
    _t.subVectors(next, prev);
    if (_t.lengthSq() < 1e-12) _t.set(1, 0, 0);
    _t.normalize();
    _n.crossVectors(_t, _up);
    if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0);
    _n.normalize();
    _bn.crossVectors(_t, _n).normalize();
    const r = rad(i);
    const b = bright(i);
    for (let j = 0; j < TUBE_M; j++) {
      const ang = (j / TUBE_M) * Math.PI * 2;
      const c = Math.cos(ang) * r, s = Math.sin(ang) * r;
      const k = (i * TUBE_M + j) * 3;
      pos.array[k] = p.x + _n.x * c + _bn.x * s;
      pos.array[k + 1] = p.y + _n.y * c + _bn.y * s;
      pos.array[k + 2] = p.z + _n.z * c + _bn.z * s;
      col.array[k] = base.r * b;
      col.array[k + 1] = base.g * b;
      col.array[k + 2] = base.b * b;
    }
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  geo.setDrawRange(0, Math.max(0, (closed ? count : count - 1)) * TUBE_M * 6);
}

// ── 단조 3차 보간(고리 반경 시간표) ──
function monotone(xs: number[], ys: number[]) {
  const n = xs.length;
  const d: number[] = [];
  const m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x: number) => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const s = (x - xs[i]) / h;
    const h00 = 2 * s * s * s - 3 * s * s + 1, h10 = s * s * s - 2 * s * s + s, h01 = -2 * s * s * s + 3 * s * s, h11 = s * s * s - s * s;
    return h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1];
  };
}

/** 각인 띠 위 붓끝 자리(트로피 축 기준 각 θ: 0 = 정면 +z) */
/** 붓끝은 띠 위 테두리를 따라 간다(띠 앞을 가로지르면 글자를 긋는 흠집처럼 보였다, a1) */
const BAND_R = 1.24;
// 아래 테두리(단 윗면 바로 위). 위 테두리는 받침 윗단 턱에 가려 붓끝이 안 보였다(b1)
const BAND_DY = 0.03;
/** 띠 가운데 높이(카메라가 보는 곳) */
const BAND_MID = 0.155;
const bandPt = (th: number, y: number, r = BAND_R, out = new THREE.Vector3()) => out.set(Math.sin(th) * r, y, Math.cos(th) * r);
const TH0 = 0.95;
const TH1 = -1.75;
const TURNS = 1.25;

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  prof: Profile | null;
  startPos: THREE.Vector3;
  startLook: THREE.Vector3;
  startFov: number;
  bandY: number;
  loopY: number;
  loopR: number;
  colTop: number;
  thColEnd: number;
  ringR: (t: number) => number;
  wallT: number;
  touchT: Map<StatueId, number>;
  path: CameraPath;
  layout: Slot[];
  cardsKey: string;
  cards: [Slot | null, Slot | null] | null;
  handCam: THREE.Vector3 | null;
  rimHome: Map<StatueId, [THREE.Color, THREE.Color]>;
  keyHome: Map<StatueId, THREE.Vector3>;
  pts: THREE.Vector3[];
  ringPts: THREE.Vector3[];
  base: THREE.Color;
}
let cache: Cache | null = null;

/** 붓끝 자리(월드). t < 0.5는 입장 링 위를 계속 나아간다 */
function tipAt(c: Cache, kit: OpeningKit, t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const halo = kit.ctx.halo;
  const arcSpan = Math.PI * 1.28;
  const aR = Math.PI / 2 - arcSpan / 2;
  const arc = (tt: number, o: THREE.Vector3) => {
    const a = aR + 0.3 + 0.5 * (T.fade - tt);
    o.set(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 0);
    return halo.localToWorld(o);
  };
  if (t <= T.fade) return arc(t, out);
  if (t <= T.band) {
    // 3차 베지어: 링 끝에서 링 방향 그대로 빠져나와 → 받침 옆에서 띠 방향으로 들어선다
    const u = smooth(T.fade, T.band, t) * 0.75 + 0.25 * clamp01((t - T.fade) / (T.band - T.fade));
    const b0 = arc(T.fade, new THREE.Vector3());
    const b1 = arc(T.fade + 0.45, new THREE.Vector3());
    b1.sub(b0).multiplyScalar(1.4).add(b0);
    b1.y -= 0.9;
    const b3 = bandPt(TH0, c.bandY + BAND_DY - BAND_MID);
    const tan = new THREE.Vector3(-Math.cos(TH0), 0, Math.sin(TH0));
    const b2 = b3.clone().addScaledVector(tan, -1.3);
    b2.y += 0.35;
    const k = 1 - u;
    return out
      .copy(b0)
      .multiplyScalar(k * k * k)
      .addScaledVector(b1, 3 * k * k * u)
      .addScaledVector(b2, 3 * k * u * u)
      .addScaledVector(b3, u * u * u);
  }
  if (t <= T.column) {
    const th = bandTheta(t);
    return bandPt(th, c.bandY + BAND_DY - BAND_MID, BAND_R, out);
  }
  if (t <= T.head) {
    const u = clamp01((t - T.column) / (T.head - T.column));
    const th = TH1 - 2 * Math.PI * TURNS * (0.25 * u + 0.75 * inOutSoft(u));
    const y = mix(c.bandY + BAND_DY - BAND_MID, c.loopY, smooth(0, 1, u) * 0.85 + 0.15 * u);
    // 반지름: 띠(1.36)에서 시작해 표면 윤곽 + 0.12로. 처음 0.25 동안 받침을 넘으며 옮겨 간다
    const surf = profileAt(c.prof, y) + 0.12;
    const r = mix(BAND_R, surf, smooth(0, 0.22, u));
    return out.set(Math.sin(th) * r, y, Math.cos(th) * r);
  }
  if (t <= T.loop) {
    const u = clamp01((t - T.head) / (T.loop - T.head));
    const th = c.thColEnd - 2 * Math.PI * (0.35 * u + 0.65 * inOutSoft(u));
    const r = mix(profileAt(c.prof, c.loopY) + 0.12, c.loopR, smooth(0, 0.3, u));
    return out.set(Math.sin(th) * r, c.loopY, Math.cos(th) * r);
  }
  return out.set(Math.sin(c.thColEnd) * c.loopR, c.loopY, Math.cos(c.thColEnd) * c.loopR);
}
/** 0→1, 시작·끝 속도가 0이 아닌 부드러운 이음 */
function inOutSoft(u: number) {
  return u * u * (3 - 2 * u);
}
function bandTheta(t: number) {
  const u = clamp01((t - T.band) / (T.column - T.band));
  return mix(TH0, TH1, 0.55 * u + 0.45 * inOutSoft(u));
}

/** 고리(떨어짐·퍼짐) 높이와 반경 */
function ringState(c: Cache, t: number): { y: number; r: number } {
  if (t < T.land) {
    const u = clamp01((t - T.loop) / (T.land - T.loop));
    const g = u * u * (1.6 - 0.6 * u); // 가속하며 떨어지고 끝에서 조금 늦춤
    const y = mix(c.loopY, RING_Y, g);
    const r = Math.max(mix(c.loopR, 2.35, g), profileAt(c.prof, y) + 0.3);
    return { y, r };
  }
  return { y: RING_Y, r: c.ringR(t) };
}

function buildCache(kit: OpeningKit, portrait: boolean): Cache {
  const prof = profiles.get(kit) ?? measureTrophy(kit.ctx.trophy);
  const top = prof?.top ?? 7.76;
  const base = prof?.base ?? 1.6;
  const bandY = base + BAND_MID;
  // 머리 둘레 고리 높이: 머리 구간(꼭대기 아래 1.7~0.3m)에서 가장 넓은 높이
  let loopY = top - 0.9;
  let best = 0;
  for (let y = top - 1.7; y < top - 0.3; y += 0.05) {
    const r = profileAt(prof, y);
    if (r > best) {
      best = r;
      loopY = y;
    }
  }
  const loopR = Math.max(best + 0.28, 0.7);
  const thColEnd = TH1 - 2 * Math.PI * TURNS;
  // 고리 반경 시간표: 단 위는 빨리, 석상 구간은 석상마다 touchGap 간격, 원통 발치까지
  const order = touchOrder(portrait);
  const src = placeOf(portrait);
  const xs = [T.land, T.land + 0.25];
  const ys = [2.35, 3.3];
  const touchT = new Map<StatueId, number>();
  order.forEach((id, i) => {
    const tt = T.touch0 + i * T.touchGap;
    // 받침 가장자리에 닿는 반경(키트 pedestal 반지름 = PEDESTAL_R × 배율 × 0.9)
    xs.push(tt);
    ys.push(src[id].r - PEDESTAL_R[id] * src[id].scale * 0.9);
    touchT.set(id, tt);
  });
  const wallR = portrait ? 12.2 : 12.25;
  const wallT = T.touch0 + (order.length - 1) * T.touchGap + 0.55;
  xs.push(wallT, wallT + 0.6);
  ys.push(wallR, wallR + 2.2);
  const ringR = monotone(xs, ys);
  const n = kit.posters?.count ?? 0;
  const c: Cache = {
    kit,
    portrait,
    prof,
    startPos: kit.ctx.camera.position.clone(),
    startLook: kit.ctx.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(19.8).add(kit.ctx.camera.position),
    startFov: kit.ctx.camera.fov,
    bandY,
    loopY,
    loopR,
    colTop: loopY,
    thColEnd,
    ringR,
    wallT,
    touchT,
    path: null as unknown as CameraPath,
    layout: n ? posterLayout(n, portrait) : [],
    cardsKey: '',
    cards: null,
    handCam: null,
    rimHome: new Map(),
    keyHome: new Map(),
    pts: Array.from({ length: TAIL_N }, () => new THREE.Vector3()),
    ringPts: Array.from({ length: RING_N }, () => new THREE.Vector3()),
    base: linesOf.get(kit)?.base.clone() ?? new THREE.Color(0xb8913f).multiplyScalar(0.61),
  };
  // 입장 링 색을 그대로 잇는다(헤일로 재질의 지금 색)
  kit.ctx.halo.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
    if (m && (m as THREE.MeshBasicMaterial).color && m.color.r + m.color.g > 0.05) c.base.copy(m.color);
  });
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    c.keyHome.set(id, s.key.position.clone());
    const rc = RIM_COLOR[id] ?? s.def.rim;
    const rim = new THREE.Color(rc).lerp(new THREE.Color(0xffffff), 0.2);
    if (s.glow.material instanceof THREE.ShaderMaterial) s.glow.material.uniforms.color.value.set(rc);
    c.rimHome.set(id, [rim, new THREE.Color(rc).lerp(new THREE.Color(0xfff0dc), 0.45)]);
  }
  c.path = buildPath(c, kit);
  return c;
}

// ── 카메라 ──
const WIDE = { pos: [0, 6.9, 18.6] as V, look: [0, 5.6, -2] as V, fov: 44 };
const WIDE_END = [0, 7.0, 17.8] as V;
const WIDE_T = { pos: [0, 8.6, 21.5] as V, look: [0, 6.6, -2] as V, fov: 66 };
const WIDE_T_END = [0, 8.8, 20.4] as V;

interface CamSample {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  focus: number;
  aperture: number;
}

function camAt(c: Cache, kit: OpeningKit, t: number): CamSample {
  const portrait = c.portrait;
  const macroFov = portrait ? 52 : 30;
  const tip = tipAt(c, kit, t);
  // 띠 카메라: 붓끝 뒤(+θ) 0.32rad, 반경 2.3, 띠보다 조금 위
  const bandCam = (th: number) => {
    const thc = th + 0.34;
    const r = portrait ? 2.05 : 2.3;
    return new THREE.Vector3(Math.sin(thc) * r, c.bandY + 0.12, Math.cos(thc) * r);
  };
  const bandLook = (th: number) => bandPt(th + 0.06, c.bandY - 0.04, 1.19);
  // 기둥 카메라: 붓끝과 반대로 천천히 돌며(−1.4 → −0.35rad) 붓끝 높이를 따라 오른다
  const colCam = (tt: number) => {
    const u = clamp01((tt - T.column) / (T.head - T.column));
    const tp = tipAt(c, kit, tt);
    const thc = mix(TH1 + 0.34, -0.3, inOutSoft(u));
    const y = tp.y - mix(0.15, 0.45, u);
    const r = profileAt(c.prof, y) + mix(1.75, 2.3, u);
    return { pos: new THREE.Vector3(Math.sin(thc) * r, y, Math.cos(thc) * r), look: new THREE.Vector3(0, tp.y + 0.12, 0) };
  };
  if (t <= T.fade) {
    const k = smooth(0, T.fade, t) * 0.3;
    const pos = c.startPos.clone().lerp(new THREE.Vector3(0, c.startPos.y - 0.2, c.startPos.z - 1.2), k * 0.5);
    const look = c.startLook.clone().lerp(tip, k);
    return { pos, look, fov: c.startFov, focus: pos.distanceTo(tip), aperture: 0 };
  }
  if (t <= T.band) {
    const u = (t - T.fade) / (T.band - T.fade);
    const e = inOut(u);
    const p0 = camAt(c, kit, T.fade).pos;
    const p3 = bandCam(TH0);
    const p1 = p0.clone().add(new THREE.Vector3(0.8, -0.8, -5.5));
    const p2 = p3.clone().add(new THREE.Vector3(Math.sin(TH0 + 0.34) * 2.6, 0.9, Math.cos(TH0 + 0.34) * 2.6));
    const k = 1 - e;
    const pos = p0
      .clone()
      .multiplyScalar(k * k * k)
      .addScaledVector(p1, 3 * k * k * e)
      .addScaledVector(p2, 3 * k * e * e)
      .addScaledVector(p3, e * e * e);
    const look0 = camAt(c, kit, T.fade).look;
    // 붓끝을 놓치지 않게 시선은 붓끝 쪽으로 먼저 돌고, 도착하면 띠의 붓끝 바로 뒤로
    const look = look0.lerp(tip, smooth(0, 0.35, u)).lerp(bandLook(TH0), smooth(0.7, 1, u));
    const fov = mix(c.startFov, macroFov, smooth(0.35, 1, u));
    return { pos, look, fov, focus: pos.distanceTo(look), aperture: mix(0, 0.0012, smooth(0.75, 1, u)) };
  }
  if (t <= T.column + 0.6) {
    const th = bandTheta(Math.min(t, T.column));
    let pos = bandCam(th);
    let look = bandLook(th);
    if (t > T.column - 0.3) {
      // 기둥 카메라로 섞어 넘긴다
      const k = smooth(T.column - 0.3, T.column + 0.6, t);
      const cc = colCam(Math.max(t, T.column));
      pos = pos.lerp(cc.pos, k);
      look = look.lerp(cc.look, k);
    }
    return { pos, look, fov: macroFov, focus: pos.distanceTo(tip), aperture: 0.0012 };
  }
  if (t <= T.head) {
    const cc = colCam(t);
    return { pos: cc.pos, look: cc.look, fov: macroFov, focus: cc.pos.distanceTo(cc.look) - profileAt(c.prof, cc.look.y) + 0.1, aperture: 0.0011 };
  }
  // 물러남: 머리 고리 → 떨어지는 고리 → 와이드
  const W = portrait ? WIDE_T : WIDE;
  const wEnd = portrait ? WIDE_T_END : WIDE_END;
  const colEnd = colCam(T.head);
  const keys: { t: number; pos: V; look: V; fov: number }[] = [
    { t: T.head, pos: colEnd.pos.toArray() as V, look: colEnd.look.toArray() as V, fov: macroFov },
    { t: T.loop, pos: portrait ? [-0.9, c.loopY + 1.2, 7.2] : [-0.8, c.loopY + 0.8, 5.6], look: [0, c.loopY - 0.25, 0], fov: portrait ? 58 : 36 },
    { t: T.land, pos: portrait ? [0, 7.2, 12.5] : [0, 5.9, 10.8], look: [0, 3.4, 0], fov: portrait ? 62 : 40 },
    { t: T.touch0 + 1.2, pos: portrait ? [0, 8.2, 18.5] : [0, 6.6, 16.6], look: portrait ? [0, 5.4, -1] : [0, 4.7, -1.5], fov: portrait ? 65 : 44 },
    { t: c.wallT - 0.1, pos: W.pos, look: W.look, fov: W.fov },
    { t: T.handoff + 3, pos: wEnd, look: [W.look[0], W.look[1] + 0.15, W.look[2]], fov: W.fov },
  ];
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1];
  const u = clamp01((t - a.t) / (b.t - a.t));
  // 구간 이음매에서 속도가 끊기지 않게 Catmull-Rom(앞뒤 키)
  const p0 = keys[Math.max(0, i - 1)], p3 = keys[Math.min(keys.length - 1, i + 2)];
  const cr = (x0: number, x1: number, x2: number, x3: number, s: number) =>
    0.5 * (2 * x1 + (-x0 + x2) * s + (2 * x0 - 5 * x1 + 4 * x2 - x3) * s * s + (-x0 + 3 * x1 - 3 * x2 + x3) * s * s * s);
  const s = i === keys.length - 2 ? u : i === 0 ? u : u * u * (3 - 2 * u) * 0.35 + u * 0.65;
  const pv = (sel: (k: (typeof keys)[number]) => V, j: number) => cr(sel(p0)[j], sel(a)[j], sel(b)[j], sel(p3)[j], s);
  const pos = new THREE.Vector3(pv((k) => k.pos, 0), pv((k) => k.pos, 1), pv((k) => k.pos, 2));
  const look = new THREE.Vector3(pv((k) => k.look, 0), pv((k) => k.look, 1), pv((k) => k.look, 2));
  const fov = mix(a.fov, b.fov, s);
  const ap = mix(0.0011, 0, smooth(T.head, T.land, t));
  return { pos, look, fov, focus: pos.distanceTo(look), aperture: ap };
}

function buildPath(c: Cache, kit: OpeningKit): CameraPath {
  const keys: CamKey[] = [];
  const end = T.handoff + 3;
  for (let t = 0; t <= end + 1e-6; t += 1 / 30) {
    const s = camAt(c, kit, t);
    keys.push({ t, pos: s.pos.toArray() as V, look: s.look.toArray() as V, fov: s.fov, focus: s.focus, aperture: s.aperture, ease: EASE.linear });
  }
  return new CameraPath(keys);
}

/** DOM 카드 사각형 → 이음 시각 카메라 앞 D m 평면의 판 자리 */
const CARD_D = 2.6;
function cardSlots(kit: OpeningKit, path: CameraPath, rects: NonNullable<OpeningRun['rects']>): [Slot, Slot] {
  const cam = cameraAt(kit, path, T.handoff, rects.vw / rects.vh);
  const fwd = new THREE.Vector3();
  cam.getWorldDirection(fwd);
  const worldH = 2 * CARD_D * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const one = (r: CardRect): Slot => {
    const nx = ((r.x + r.w / 2) / rects.vw) * 2 - 1;
    const ny = 1 - ((r.y + r.h / 2) / rects.vh) * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = cam.position.clone().addScaledVector(dir, CARD_D / dir.dot(fwd));
    const hWorld = (r.h / rects.vh) * worldH;
    return { p, q: cam.quaternion.clone(), s: (hWorld * 0.75) / 0.94 };
  };
  return [one(rects.a), one(rects.b)];
}
function cameraAt(kit: OpeningKit, path: CameraPath, t: number, aspect: number) {
  const smp = path.sample(t);
  const cam = new THREE.PerspectiveCamera(smp.fov * (kit.portrait ? kit.camera.portraitFov : 1), aspect, 0.1, 200);
  cam.position.copy(smp.pos);
  cam.lookAt(smp.look);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

/** 매 프레임. run은 앱이 채운다 */
export function choreographO413(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = kit.portrait;
  if (!cache || cache.kit !== kit || cache.portrait !== portrait || (t < 0.02 && !kit.manual)) {
    if (!cache || cache.kit !== kit || cache.portrait !== portrait || t < 0.02) cache = buildCache(kit, portrait);
  }
  const c = cache;
  const g = kit.ctx.gains;
  const lines = linesOf.get(kit);

  // ── 무대: 링이 흐려지는 동안 무대 조명·벽·빔이 내려간다. 붓끝만 남는다 ──
  // 무대는 1.1초에 걸쳐 내려간다(0.6초면 0.5초 화면이 거의 검었다, d2). 링은 붓끝만 남기고 0.9초까지 흐려진다
  const down = smooth(0, 1.1, t);
  const macro = smooth(T.fade + 0.6, T.band, t) * (1 - smooth(T.head + 0.1, T.loop + 0.2, t));
  const landed = smooth(T.land - 0.15, T.land + 0.7, t);
  g.wall = 1 - down;
  g.beams = 1 - down;
  g.dust = 1 - down;
  g.halo = 1 - smooth(0.1, 0.9, t);
  g.haze = mix(1, 0.2, down) * (1 - macro);
  // 트로피 조명: 띠·기둥 동안 거의 끔(붓끝 빛이 글자를 차례로 비추게) → 고리가 단에 내려앉으면 들어온다
  g.lights = mix(1, 0.05, down) * (1 - macro) + 0.035 * macro + 0.32 * landed * (1 - macro);
  kit.ctx.halo.visible = t < 0.95;
  kit.macro = macro;
  // 띠에서는 반사 환경을 거의 꺼서 붓끝 빛이 닿은 글자만 살아난다. 기둥을 오르며 '지나간 자리' 금 반사가 차오른다
  kit.envLevel = mix(1, 0.25, down) * mix(1, mix(0.1, 0.9, smooth(T.column, T.column + 1.4, t)), macro) * (1 + 0.4 * landed);
  kit.marbleEnv = mix(mix(1, 0.3, down), 0.05, macro);
  kit.macroKeyGain = mix(0.02, 0.07, smooth(T.column, T.column + 1.0, t));
  kit.castLevel = 0.7;
  kit.maxBlur = mix(0.012, 0.022, macro);
  kit.bloomThreshold = 1.05;
  kit.exposure = mix(1, 0.8, down);
  kit.floorReflect = mix(1, 0.3, down) * (1 - macro * 0.9);
  kit.camera.portraitFov = 1;
  kit.fill.intensity = 0;
  kit.burst.intensity = 0;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  if (kit.engraving) kit.engraving.visible = t > T.fade;
  // 고리가 단을 건너며 계단 금선이 따라 켜진다
  const rs = ringState(c, t);
  const stairOn = t >= T.land ? smooth(2.4, 6.0, rs.r) : 0;
  kit.stairEdge = mix(1, 0, down) * (1 - macro) + 0.35 * stairOn;
  kit.backdrop.low.setRGB(0.18, 0.15, 0.26);
  kit.backdrop.high.setRGB(0.01, 0.012, 0.02);
  kit.backdrop.sharp = 5;
  kit.backdrop.level = 0.22 * smooth(T.land, c.wallT, t);

  // 매크로 키: 카메라 반대쪽 옆 뒤 위(기둥에 긴 반사띠). 띠 구간은 거의 끔
  if (macro > 0 && kit.camera.last) {
    const cp = kit.camera.last.pos;
    const lk = kit.camera.last.look;
    const a = Math.atan2(cp.x, cp.z) - 1.3;
    kit.macroKey.position.set(Math.sin(a) * 3.2, lk.y + 1.3, Math.cos(a) * 3.2);
    kit.macroKey.target.position.copy(lk);
    kit.macroKey.target.updateMatrixWorld();
    kit.macroKey.angle = 0.2;
    kit.macroKey.penumbra = 0.7;
  }

  // ── 카메라 ──
  kit.camera.path = c.path;

  // ── 붓끝·고리 ──
  const cam = kit.ctx.camera;
  // 카메라 자리는 이 프레임 경로 값(키트가 choreograph 뒤에 놓는다)
  const smp = c.path.sample(t);
  const camTmp = _camTmp;
  camTmp.position.copy(smp.pos);
  camTmp.fov = smp.fov;
  const vh = kit.ctx.renderer.domElement.clientHeight || innerHeight;
  const px = kit.ctx.compact ? 1.5 : 1.8;
  void cam;
  if (lines) {
    const base = c.base;
    // 붓끝: 0 → loop. 꼬리는 지난 경로(앞 0.55초, 기둥에서는 0.8초)
    const tipOn = t < T.loop + 0.05;
    if (tipOn) {
      const tail = t < T.column ? 0.6 : 0.85;
      for (let i = 0; i < TAIL_N; i++) {
        const u = i / (TAIL_N - 1);
        tipAt(c, kit, t - u * tail, c.pts[i]);
      }
      // 머리 둘레 고리를 닫는 동안은 꼬리가 고리 위를 지나므로 머리 쪽만 굵게
      writeTube(
        lines.tip.geometry,
        c.pts,
        false,
        (i) => {
          const u = i / (TAIL_N - 1);
          // 붓끝 머리는 조금 굵게(1.35배), 꼬리로 가늘어진다
          const taper = u < 0.03 ? 0.7 + 0.65 * (u / 0.03) : 1.35 - 0.35 * smooth(0.03, 0.15, u) - smooth(0.25, 1, u) * 0.9;
          return worldRadius(camTmp, c.pts[i], px, vh) * taper;
        },
        (i) => {
          const u = i / (TAIL_N - 1);
          // 맨 앞은 입장 링처럼 조금 더 밝게, 꼬리로 갈수록 어둡게
          return (1 + 1.5 * (1 - smooth(0, 0.12, u))) * (1 - smooth(0.35, 1, u));
        },
        base,
        TAIL_N,
      );
      lines.tip.visible = true;
    } else lines.tip.geometry.setDrawRange(0, 0);
    // 고리: 머리 둘레에서 붓끝이 그은 만큼(head → loop) → 떨어짐 → 퍼짐 → 원통에 스며 사라짐
    const ringFade = 1 - smooth(c.wallT, c.wallT + 0.45, t);
    if (t > T.head && ringFade > 0) {
      let count = RING_N;
      let y = c.loopY;
      let r = c.loopR;
      if (t < T.loop) {
        // 그어진 각(붓끝 각 → 고리 끝)
        const u = clamp01((t - T.head) / (T.loop - T.head));
        const swept = 2 * Math.PI * (0.35 * u + 0.65 * inOutSoft(u));
        count = Math.max(2, Math.floor((swept / (2 * Math.PI)) * RING_N));
        r = mix(profileAt(c.prof, c.loopY) + 0.12, c.loopR, smooth(0, 0.3, u));
      } else {
        y = rs.y;
        r = rs.r;
      }
      for (let i = 0; i < count; i++) {
        const th = c.thColEnd - (i / RING_N) * 2 * Math.PI;
        c.ringPts[i].set(Math.sin(th) * r, y, Math.cos(th) * r);
      }
      const closed = count >= RING_N;
      writeTube(
        lines.ring.geometry,
        c.ringPts,
        closed,
        (i) => worldRadius(camTmp, c.ringPts[i], px, vh),
        () => ringFade,
        base,
        count,
      );
    } else lines.ring.geometry.setDrawRange(0, 0);
  }

  // ── 붓끝 점광(무대 tipLight): 붓끝을 따라가며 지나가는 자리를 비춘다 → 고리가 석상에 닿으면 그 받침에서 한 번 ──
  const tl = kit.ctx.tipLight;
  const tp = tipAt(c, kit, t);
  if (t < T.fade) {
    tl.position.copy(tp);
    tl.distance = 9;
    tl.intensity = 6 * smooth(0, 0.4, t);
  } else if (t < T.loop) {
    // 표면 바깥으로 조금 띄운다(띠·기둥 글자에 빛이 스쳐 지나가게)
    const out = _a.set(tp.x, 0, tp.z);
    const len = out.length();
    if (len > 1e-3) out.multiplyScalar(0.3 / len);
    tl.position.set(tp.x + out.x, tp.y + 0.06, tp.z + out.z);
    tl.distance = mix(9, 1.8, smooth(T.fade, T.band, t));
    // 금 면 바로 앞 점광은 하얗게 탔다(a1: 2.2) → 글자에 반짝임이 스칠 만큼만
    tl.intensity = mix(6, 0.45, smooth(T.fade, T.band, t)) * (t > T.column ? 1.2 : 1);
  } else if (t < T.land + 0.1) {
    // 떨어지는 고리 앞쪽(카메라 쪽) 한 점
    const a = Math.atan2(smp.pos.x, smp.pos.z);
    tl.position.set(Math.sin(a) * rs.r, rs.y + 0.15, Math.cos(a) * rs.r);
    tl.distance = 4;
    tl.intensity = 3.0;
  } else {
    // 지금 닿는 석상(가장 최근) 받침 앞
    let best: StatueId | null = null;
    let bestT = -1;
    for (const [id, tt] of c.touchT) if (t >= tt - 0.15 && tt > bestT) {
      bestT = tt;
      best = id;
    }
    const s = best ? kit.statues[best] : null;
    if (s && t < bestT + 0.9) {
      const sp = s.group.position;
      const dir = _b.set(sp.x, 0, sp.z).normalize();
      const toCam = _a.set(smp.pos.x - sp.x, 0, smp.pos.z - sp.z).normalize();
      tl.position.set(sp.x - dir.x * 0.9 + toCam.x * 0.9, RING_Y + 0.12, sp.z - dir.z * 0.9 + toCam.z * 0.9);
      tl.distance = 4.5;
      tl.intensity = 9 * (smooth(bestT - 0.15, bestT + 0.05, t) * (1 - smooth(bestT + 0.1, bestT + 0.85, t)));
    } else {
      const a = Math.atan2(smp.pos.x, smp.pos.z);
      tl.position.set(Math.sin(a) * rs.r, rs.y + 0.15, Math.cos(a) * rs.r);
      tl.distance = 4;
      tl.intensity = 3.0 * (1 - smooth(T.land, T.land + 0.5, t));
    }
  }

  // ── 석상: 고리가 받침에 닿는 순간 깨어난다 ──
  const statuesOn = t > T.loop;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    kit.showStatue(id, statuesOn);
    const at = c.touchT.get(id) ?? 99;
    const wake = smooth(at - 0.05, at + 0.35, t);
    const flare = smooth(at - 0.05, at + 0.15, t) * (1 - smooth(at + 0.15, at + 0.9, t));
    s.rimLevel = statuesOn ? (1.6 * wake + 0.6 * flare) * (RIM_TRIM[id] ?? 1) : 0;
    // 키 없이 림·금 끝으로만 읽힌다. 아주 약한 앞 키(돌 결이 겨우 보일 만큼)는 조금 늦게
    s.keyLevel = statuesOn ? 0.42 * smooth(at + 0.1, at + 0.9, t) : 0;
    s.glowLevel = 0.035 * (s.def.glowGain ?? 1) * wake;
    const home = c.keyHome.get(id);
    if (home) s.key.position.copy(home);
    const rh = c.rimHome.get(id);
    if (rh) {
      s.rim.color.copy(rh[0]);
      s.rim2.color.copy(rh[1]);
    }
    const u = (s.mesh?.material as THREE.MeshStandardMaterial | undefined)?.userData.uniforms as { uGoldRough?: { value: number } } | undefined;
    if (u?.uGoldRough) u.uGoldRough.value = 0.22;
  }

  // ── 92편: 고리가 원통 발치에 닿으면 아래 줄부터 켜진다 ──
  const f = kit.posters;
  if (f && c.layout.length === f.count) {
    f.group.visible = t > c.wallT - 0.8;
    f.blend(c.layout, c.layout, 1, 0);
    for (let i = 0; i < f.count; i++) f.frame[i] = 1;
    const rows = portrait ? 7 : 4;
    const rowOf = (i: number) => {
      const sl = c.layout[i];
      return Math.round((sl.p.y - c.layout[0].p.y) / (sl.s / 0.75 + 0.16));
    };
    for (let i = 0; i < f.count; i++) {
      const sl = c.layout[i];
      const hr = Math.hypot(sl.p.x, sl.p.z);
      // 고리가 이 판의 반경에 닿는 시각(원통 앞에서 미리 구한 시간표를 거꾸로)
      const arrive = c.wallT - 0.05 + (hr - 12.25) * 0.12;
      const row = Math.min(rows - 1, Math.max(0, rowOf(i)));
      const ti = arrive + row * (portrait ? 0.07 : 0.15);
      const on = smooth(ti, ti + 0.45, t);
      const peak = Math.exp(-Math.pow((t - ti - 0.5) / 0.35, 2)) * on;
      f.lit[i] = on + 0.3 * peak;
    }
    f.uniforms.level.value = 1.15;
    f.uniforms.sat.value = 0.9;
    f.uniforms.keyMix.value = 0.45;
    f.uniforms.keyPos.value.set(0, 9, 4);
    f.uniforms.keyRange.value = 24;
    handoff(t, kit, run, c, f);
  }
}
const _camTmp = new THREE.PerspectiveCamera();

function handoff(t: number, kit: OpeningKit, run: OpeningRun, c: Cache, f: NonNullable<OpeningKit['posters']>) {
  if (!run.rects || !run.pair) return;
  const key = `${run.rects.vw}x${run.rects.vh}:${run.rects.a.x},${run.rects.a.y},${run.rects.a.h}:${run.rects.b.x},${run.rects.b.y}`;
  if (c.cardsKey !== key) {
    c.cardsKey = key;
    c.cards = cardSlots(kit, c.path, run.rects);
  }
  const t0 = T.pick;
  const H = T.handoff;
  if (t < t0 - 0.6) return;
  // 고른 두 장이 원통에서 먼저 밝아진다(0.6초), 다른 판은 조금 어두워진다
  const pick = smooth(t0 - 0.6, t0, t);
  const others = smooth(t0, t0 + 0.6, t);
  for (let i = 0; i < f.count; i++) f.lit[i] *= mix(1, 0.55, others);
  run.pair.forEach((idx, j) => {
    const to = c.cards?.[j];
    if (idx < 0 || !to) return;
    const from = c.layout[idx];
    f.lit[idx] = mix(1, 2.2, pick);
    const k0 = clamp01((t - t0 - j * 0.12) / (H - t0 - 0.12));
    if (k0 <= 0) return;
    const k = 1 - Math.pow(1 - k0, 2.6);
    const inward = new THREE.Vector3(0, 0, 1).applyQuaternion(from.q);
    const out = from.p.clone().addScaledVector(inward, 2.2).add(new THREE.Vector3(0, 0.6, 0));
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(to.q);
    const pre = to.p.clone().addScaledVector(camUp, 0.1).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(to.q), 1.2);
    const u = 1 - k;
    const p = new THREE.Vector3()
      .copy(from.p)
      .multiplyScalar(u * u * u)
      .addScaledVector(out, 3 * u * u * k)
      .addScaledVector(pre, 3 * u * k * k)
      .addScaledVector(to.p, k * k * k);
    f.slots[idx].p.copy(p);
    f.slots[idx].q.slerpQuaternions(from.q, to.q, smooth(0.1, 0.85, k));
    const camPos = c.handCam ?? (c.handCam = c.path.sample(H).pos.clone());
    const angFrom = from.s / Math.max(0.1, from.p.distanceTo(camPos));
    const angTo = to.s / Math.max(0.1, to.p.distanceTo(camPos));
    f.slots[idx].s = mix(angFrom, angTo, smooth(0, 1, k)) * Math.max(0.1, p.distanceTo(camPos));
    f.lit[idx] = mix(mix(1, 2.2, pick), 1.0, smooth(0.5, 1, k));
    f.frame[idx] = mix(1, 0.89, smooth(0.6, 1, k));
  });
  f.uniforms.level.value = mix(f.uniforms.level.value, 1, smooth(t0, H, t));
  f.uniforms.sat.value = mix(f.uniforms.sat.value, 1, smooth(t0, H, t));
  f.uniforms.keyMix.value = mix(f.uniforms.keyMix.value, 0, smooth(t0, H, t));
  const dim = smooth(t0 + 0.4, H, t);
  for (let i = 0; i < f.count; i++) if (i !== run.pair[0] && i !== run.pair[1]) f.lit[i] *= mix(1, 0.3, dim);
}

/** 실험·녹화용: 1568×764·390×844 대결 화면에서 잰 카드 그림 상자(px). 앱은 실제로 잰 값을 쓴다 */
export const LAB_RECTS = {
  desktop: { a: { x: 436, y: 186, w: 306, h: 408 }, b: { x: 826, y: 186, w: 306, h: 408 }, vw: 1568, vh: 764 },
  mobile: { a: { x: 16, y: 262, w: 166, h: 221 }, b: { x: 208, y: 262, w: 166, h: 221 }, vw: 390, vh: 844 },
};

export { STATUE_ORDER };
