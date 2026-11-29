// O4-12 "92편 벽이 열림: 문 사이로 석상"(14.2초). 설계: research4/synthesis.md O4-12 절, 손질: cand4/O4-12/critique.md 고칠 목록.
//   0–0.6     위촉장이 닫히는 동안 입장 무대의 빛줄기·흐르는 벽이 물러난다(암전 없음)
//   0.4–3.1   트로피 뒤 정면 격자 벽(92칸, 트로피 자리는 문틀처럼 비움)이 트로피 자리에서 물결로 켜진다. 1.5초부터 92편 모두 보임
//   3.1–4.25  벽 앞에서 트로피 받침으로 밀고 들어가 '2026 · YASIRO GAME AWARDS' 띠에 착지
//   4.25–7.0  띠를 따라 drift. 5.55초부터 초점이 띠에서 뒤 벽으로 넘어가고(rack focus), 벽이 가운데에서 갈라져 양쪽 날개로
//             미끄러져 열린다(판은 28°까지만 돈다: 옆면으로 세운 판 줄은 창살로 읽혔다)
//   7.0–10.6  석상 컷(WCS 순서): 부분(일라오이 금 신상) → 머리 실루엣(이브 역광) → 전신(해병). 세로는 부분 → 둘씩 세 컷
//   10.6–12.6 모두 모인 와이드: 트로피 뒤 반원(가운데가 높다), 양옆은 열린 벽 날개(포스터 앞면이 비스듬히). 역광 한 번
//   12.4–14.2 날개가 반쯤 되돌아오고, 첫 판 두 장이 카드 자리로 → 14.2 DOM 카드
// 품질 가드: 빛줄기·벽 0, bloom 임계 1.08+, 화면 안 점광·흰 섬광·2D 오버레이 없음, 석상은 메시만 숨긴다(광원 개수가 바뀌면 재컴파일).
// 석상 림은 매 프레임 카메라 반대쪽 뒤에 다시 놓는다: 어느 컷에서도 림이 윤곽에만 걸리고 몸 앞면을 물들이지 않는다.
import * as THREE from 'three';
import { EASE, CameraPath, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, type StatuePlacement, type StatueInstance } from '../stage/opening';
import { cardSlot } from './handoff';
import type { Opening, OpeningRun } from './registry';

type V = [number, number, number];

const T_WAVE = 0.4;
const T_PUSH = 3.1;
const T_LAND = 4.25;
/** 초점이 띠에서 벽으로 넘어가기 시작 */
const T_RACK = 5.55;
/** 벽이 갈라져 미끄러지기 시작(rack focus가 벽에 닿는 무렵) */
const T_SLIDE = 5.8;
const SLIDE = 1.25;
const T_CUT1 = 6.8;
const T_CUT2 = 8.2;
const T_CUT3 = 9.45;
const T_WIDE = 10.6;
const T_HALF = 12.4;
const T_PAIR = 12.8;
const HANDOFF = 14.2;
// 세로: 부분 → 둘씩 세 컷
const T_P1 = 8.0;
const T_P2 = 8.95;
const T_P3 = 9.9;
const T_WIDE_TALL = 10.85;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const inOut = EASE.inOut;

// ── 벽(정면 격자) ──
interface WallSpec {
  cols: number;
  rows: number;
  size: number;
  gap: number;
  /** 벽 가운데 x, 맨 아랫줄 아래 y, 벽 평면 z */
  x: number;
  y0: number;
  z: number;
  /** 비울 칸(r = 아래부터, c = 왼쪽부터) */
  skip: (r: number, c: number) => boolean;
  /** 열린 날개: 안쪽 끝 |x|, 날개 각(앞쪽으로 접힘), 반쯤 되돌린 자리 */
  wingX: number;
  wingA: number;
  halfX: number;
  halfA: number;
}
const WALL: WallSpec = {
  cols: 18,
  rows: 6,
  size: 1.28,
  gap: 0.07,
  x: 0,
  y0: 1.25,
  z: -3.5,
  // 트로피 자리(가운데 네 열 × 아래 네 줄)를 비운 문틀 모양: 108 − 16 = 92. 트로피가 판을 가리지 않는다
  skip: (r, c) => c >= 7 && c <= 10 && r < 4,
  wingX: 10.9,
  wingA: THREE.MathUtils.degToRad(28),
  halfX: 7.4,
  halfA: THREE.MathUtils.degToRad(38),
};
const WALL_TALL: WallSpec = {
  cols: 8,
  rows: 13,
  size: 1.2,
  gap: 0.06,
  x: 0,
  y0: 1.25,
  z: -3.5,
  // 가운데 두 열 × 아래 여섯 줄: 104 − 12 = 92
  skip: (r, c) => (c === 3 || c === 4) && r < 6,
  wingX: 6.6,
  wingA: THREE.MathUtils.degToRad(24),
  halfX: 4.3,
  halfA: THREE.MathUtils.degToRad(34),
};

interface Cell {
  r: number;
  c: number;
  /** 가운데에서 몇 번째 열인가(0 = 가운데 쌍) */
  ring: number;
  /** 왼쪽 -1, 오른쪽 1 */
  side: -1 | 1;
  jitter: number;
}

const hash = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const UP = new THREE.Vector3(0, 1, 0);

function wallCells(n: number, W: WallSpec): { cells: Cell[]; closed: Slot[]; open: Slot[]; half: Slot[] } {
  const pitchX = W.size + W.gap;
  const h = W.size / 0.75;
  const pitchY = h + W.gap;
  const cells: Cell[] = [];
  const closed: Slot[] = [];
  const open: Slot[] = [];
  const half: Slot[] = [];
  const mid = (W.cols - 1) / 2;
  /** 날개 자리: 안쪽 끝에서 바깥으로 j번째 판, 앞쪽(+z)으로 a만큼 접힌 직선 위. 앞면은 가운데(트로피 쪽)를 본다 */
  const wing = (cell: Cell, y: number, x0: number, a: number): Slot => {
    const along = (cell.ring + 0.5) * pitchX;
    return {
      p: new THREE.Vector3(cell.side * (x0 + along * Math.cos(a)), y, W.z + along * Math.sin(a)),
      q: new THREE.Quaternion().setFromAxisAngle(UP, -cell.side * a),
      s: W.size,
    };
  };
  // 위 줄부터 채운다(포스터 0번이 왼쪽 위). 칸이 모자라면 아래 줄이 덜 찬다
  for (let r = W.rows - 1; r >= 0 && cells.length < n; r--)
    for (let c = 0; c < W.cols && cells.length < n; c++) {
      if (W.skip(r, c)) continue;
      const i = cells.length;
      const cell: Cell = { r, c, ring: Math.floor(Math.abs(c - mid)), side: c < mid ? -1 : 1, jitter: hash(i, 3) };
      cells.push(cell);
      const y = W.y0 + h / 2 + r * pitchY;
      closed.push({ p: new THREE.Vector3(W.x + (c - mid) * pitchX, y, W.z), q: new THREE.Quaternion(), s: W.size });
      open.push(wing(cell, y, W.wingX, W.wingA));
      half.push(wing(cell, y, W.halfX, W.halfA));
    }
  return { cells, closed, open, half };
}

/** 두 자리 사이(위치는 곧게, 회전은 구면 보간). 미끄러지는 동안 판이 앞으로 조금 나와 옆 판과 겹치지 않는다 */
function between(a: Slot, b: Slot, k: number, out: Slot, lift = 0): Slot {
  const ax = a.p.x, ay = a.p.y, az = a.p.z;
  out.p.set(ax + (b.p.x - ax) * k, ay + (b.p.y - ay) * k, az + (b.p.z - az) * k + lift * Math.sin(Math.PI * k));
  out.q.slerpQuaternions(a.q, b.q, k);
  out.s = a.s + (b.s - a.s) * k;
  return out;
}

// ── 석상 ──
// 가로: 트로피 뒤 반원, 가운데 쌍이 가장 깊고 높다(높이 단계). 바깥 쌍(스티브·해병)은 앞쪽 단 위 밝은 자리, 화면 안쪽에 둔다
const PLACE_WIDE: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-8.5, 0.2, -4.45], scale: 1.02, plinth: 0.55, base: 'pedestal' },
  spelunky: { pos: [-6.0, 0, -6.4], scale: 1.18, plinth: 1.35, base: 'pedestal' },
  illaoi: { pos: [-3.15, 0, -8.0], scale: 1.12, plinth: 2.3, base: 'pedestal' },
  eve: { pos: [3.15, 0, -8.0], scale: 1.42, plinth: 2.3, base: 'pedestal' },
  magnus: { pos: [6.1, 0, -6.6], scale: 1.12, plinth: 1.35, base: 'pedestal' },
  marine: { pos: [8.5, 0.2, -4.45], scale: 1.3, plinth: 0.55, base: 'pedestal' },
};
// 세로: 둘씩 세 층. 한 쌍은 왼쪽 아래 · 오른쪽 위로 엇갈려(둘씩 끊은 컷에서 위아래로 화면을 채운다)
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-1.75, 0.2, -5.6], scale: 0.95, plinth: 0.6, base: 'rock' },
  spelunky: { pos: [1.75, 2.6, -6.6], scale: 1.0, plinth: 0.8, base: 'rock' },
  illaoi: { pos: [-1.75, 8.0, -7.2], scale: 0.95, plinth: 0.8, base: 'rock' },
  eve: { pos: [1.8, 10.0, -6.9], scale: 1.2, plinth: 0.8, base: 'rock' },
  magnus: { pos: [-1.6, 15.6, -7.8], scale: 0.95, plinth: 0.8, base: 'rock' },
  marine: { pos: [1.8, 17.4, -7.4], scale: 1.1, plinth: 0.8, base: 'rock' },
};
const PAIRS_TALL: [StatueId, StatueId][] = [
  ['steve', 'spelunky'],
  ['illaoi', 'eve'],
  ['magnus', 'marine'],
];
/** 림 세기(석상마다 한 색) */
const RIM: Record<StatueId, number> = { illaoi: 0.75, spelunky: 1.5, magnus: 0.8, steve: 2.2, eve: 0.9, marine: 1.2 };
/** 와이드에서 림이 켜지는 순서(가운데 쌍 → 바깥) */
const RIM_ORDER: Record<StatueId, number> = { illaoi: 0, eve: 0, spelunky: 1, magnus: 1, steve: 2, marine: 2 };

// ── 카메라 ──
/** 받침 금 띠(트로피 축 기준 각 θ: 0 = 객석 쪽 +z, 커지면 오른쪽) */
const BAND_Y = 1.76;
const BAND_R = 1.19;
const bandCam = (th: number, camR: number, back: number): { pos: V; look: V } => ({
  pos: [Math.sin(th + back) * camR, BAND_Y + 0.26, Math.cos(th + back) * camR],
  look: [Math.sin(th) * BAND_R, BAND_Y + 0.06, Math.cos(th) * BAND_R],
});
const BAND_TH0 = -0.4;
const BAND_TH1 = -0.78;
/** 카메라가 바라보는 띠 자리보다 오른쪽으로 돈 각: 받침 왼쪽 윤곽 너머로 뒤 벽 왼쪽 판들이 들어온다 */
const BAND_BACK = 0.95;

interface Frame {
  pos: V;
  look: V;
  fov: number;
}
const WIDE_A: Frame = { pos: [0, 4.6, 11.6], look: [0, 4.4, -5], fov: 40 };
const WIDE_B: Frame = { pos: [0, 4.9, 13.6], look: [0, 4.6, -5], fov: 40 };
const START_BACK: Frame = { pos: [0, 6.1, 22.6], look: [0, 6.0, 0], fov: 34 };
const WIDE_TALL_A: Frame = { pos: [0, 10.6, 19.5], look: [0, 10.4, -6], fov: 62 };
const WIDE_TALL_B: Frame = { pos: [0, 10.8, 21.5], look: [0, 10.6, -6], fov: 62 };
// 세로: 벽(8 × 13)이 화면 폭의 91%를 채우는 거리(판 짧은 변 40px)
const START_TALL: Frame = { pos: [0, 12.05, 18.1], look: [0, 12.05, -3.5], fov: 58 };

const tmpV = new THREE.Vector3();

/** 석상 하나를 화면 높이 frac만큼 채우는 컷: 석상 앞(로컬 +z)에서 yaw만큼 돈 쪽, 낮은 눈높이 → 조금 올려다본다 */
function heroShot(s: StatueInstance, o: { yaw: number; frac: number; fov: number; camY: number; lookY: number; push: number }): { a: Frame; b: Frame } {
  const scale = s.mesh?.scale.x ?? 1;
  const H = s.def.height * scale;
  const d = H / (o.frac * 2 * Math.tan(THREE.MathUtils.degToRad(o.fov / 2)));
  s.group.updateMatrixWorld();
  const base = s.group.getWorldPosition(new THREE.Vector3());
  const yaw = s.group.rotation.y + o.yaw;
  const at = (dist: number): V => [base.x + Math.sin(yaw) * dist, base.y + s.plinthTop + H * o.camY, base.z + Math.cos(yaw) * dist];
  const look: V = [base.x, base.y + s.plinthTop + H * o.lookY, base.z];
  return { a: { pos: at(d), look, fov: o.fov }, b: { pos: at(d * (1 - o.push)), look, fov: o.fov } };
}

/** 둘씩 끊은 세로 컷: 두 석상 가운데를 비스듬히 */
function pairShot(a: StatueInstance, b: StatueInstance, side: number): { a: Frame; b: Frame } {
  const ha = a.def.height * (a.mesh?.scale.x ?? 1);
  const hb = b.def.height * (b.mesh?.scale.x ?? 1);
  a.group.updateMatrixWorld();
  b.group.updateMatrixWorld();
  const pa = a.group.getWorldPosition(new THREE.Vector3());
  const pb = b.group.getWorldPosition(new THREE.Vector3());
  const top = Math.max(pa.y + a.plinthTop + ha, pb.y + b.plinthTop + hb);
  const bot = Math.min(pa.y, pb.y);
  const c = pa.clone().add(pb).multiplyScalar(0.5);
  const fov = 52;
  const span = top - bot;
  const d = span / (0.74 * 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
  const yaw = side * 0.3;
  const cy = (top + bot) / 2;
  const look: V = [c.x, cy, c.z];
  const at = (dist: number, dy: number): V => [c.x + Math.sin(yaw) * dist, cy - span * 0.12 + dy, c.z + Math.cos(yaw) * dist];
  return { a: { pos: at(d, 0), look, fov }, b: { pos: at(d * 0.93, span * 0.04), look, fov } };
}

interface Hero {
  t0: number;
  t1: number;
  ids: StatueId[];
  silhouette: boolean;
}
interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  aspect: number;
  path: CameraPath;
  cells: Cell[];
  closed: Slot[];
  open: Slot[];
  half: Slot[];
  cur: Slot[];
  grown: Slot[];
  cards: Slot[];
  flying: Slot[];
  /** 컷마다 주인공 석상(그 컷은 그 석상 빛만 세게) */
  heroes: Hero[];
}
let cache: Cache | null = null;
let startPose: Frame | null = null;
let lastT = -1;

function cutKeys(keys: CamKey[], t0: number, t1: number, f: { a: Frame; b: Frame }, aperture: number) {
  const fa = Math.hypot(f.a.pos[0] - f.a.look[0], f.a.pos[1] - f.a.look[1], f.a.pos[2] - f.a.look[2]);
  const fb = Math.hypot(f.b.pos[0] - f.b.look[0], f.b.pos[1] - f.b.look[1], f.b.pos[2] - f.b.look[2]);
  keys.push(
    { t: t0, pos: f.a.pos, look: f.a.look, fov: f.a.fov, focus: fa, aperture, cut: true },
    { t: t1 - 0.001, pos: f.b.pos, look: f.b.look, fov: f.b.fov, focus: fb, aperture, ease: EASE.linear },
  );
}

/** 일라오이 금 신상 부분 컷(아래에서 올려다보며 아주 느리게 밀기) */
function idolShot(kit: OpeningKit, fov: number): { a: Frame; b: Frame } {
  const il = kit.statues.illaoi!;
  const p = il.shot('part');
  const lp = il.focus('prop');
  const look = lp.toArray() as V;
  const pa: V = [p.pos.x, p.pos.y, p.pos.z];
  const pb: V = [p.pos.x + (lp.x - p.pos.x) * 0.1, p.pos.y + (lp.y - p.pos.y) * 0.1, p.pos.z + (lp.z - p.pos.z) * 0.1];
  return { a: { pos: pa, look, fov }, b: { pos: pb, look, fov: fov - 1 } };
}

function buildPath(kit: OpeningKit, portrait: boolean, heroes: Hero[]): CameraPath {
  const sp = startPose!;
  const back = portrait ? START_TALL : START_BACK;
  const camR = portrait ? 3.4 : 3.0;
  const keys: CamKey[] = [
    { t: 0, pos: sp.pos, look: sp.look, fov: sp.fov, aperture: 0 },
    { t: 1.45, pos: [back.pos[0], back.pos[1], back.pos[2] + 0.35], look: back.look, fov: back.fov, aperture: 0, ease: EASE.inOut },
    { t: T_PUSH, pos: back.pos, look: back.look, fov: back.fov, aperture: 0, ease: EASE.linear },
  ];
  // 받침으로 밀고 들어감 → 띠 drift. 세로는 띠 정면을 비스듬히
  const TH0 = portrait ? 0.62 : BAND_TH0;
  const TH1 = portrait ? 0.12 : BAND_TH1;
  const BACK = portrait ? 0.32 : BAND_BACK;
  const b0 = bandCam(TH0, camR, BACK);
  const mid: V = [b0.pos[0] * 2.4, 3.2, 7.5];
  keys.push({ t: T_PUSH + 0.62, pos: mid, look: [b0.look[0] * 0.6, 2.6, b0.look[2] * 0.4], fov: 28, aperture: 0, ease: EASE.in });
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const t = T_LAND + (T_CUT1 - 0.001 - T_LAND) * u;
    const th = TH0 + (TH1 - TH0) * EASE.drift(u);
    // rack focus 동안 카메라가 조금 물러나며 올라 벽이 화면에 더 들어온다
    const r = smooth(T_RACK, T_CUT1, t);
    const b = bandCam(th, camR - 0.25 * u + 0.9 * r, BACK + 0.05 * u + 0.1 * r);
    b.pos[1] += 0.55 * r;
    b.look[1] += 0.9 * r;
    const bandF = Math.hypot(b.pos[0] - b.look[0], b.pos[1] - b.look[1], b.pos[2] - b.look[2]);
    // 벽까지 거리: 시선을 벽 평면(z = −3.5)까지 늘인 길이
    const dz = b.look[2] - b.pos[2];
    const wallF = dz < -0.01 ? (bandF * (b.pos[2] + 3.5)) / -dz : bandF * 2.4;
    const focus = bandF + (Math.min(wallF, 9) - bandF) * smooth(T_RACK, T_RACK + 0.75, t);
    keys.push({ t, pos: b.pos, look: b.look, fov: portrait ? 30 : 24, focus, aperture: 0.0019, ease: i === 0 ? EASE.out : EASE.linear });
  }
  const S = kit.statues;
  if (!portrait) {
    cutKeys(keys, T_CUT1, T_CUT2, idolShot(kit, 34), 0.0012);
    // 머리 실루엣: 이브를 뒤 3/4에서 역광으로(포니테일·검 윤곽, 몸 앞면은 어둠: 직접 깎은 몸이 마네킹으로 읽히지 않게). 화면 높이 80% 이상
    cutKeys(keys, T_CUT2, T_CUT3, heroShot(S.eve!, { yaw: 2.35, frac: 1.2, fov: 30, camY: 0.5, lookY: 0.66, push: 0.06 }), 0.0006);
    // 전신: 해병(부푼 어깨 갑옷), 화면 높이 약 68%
    cutKeys(keys, T_CUT3, T_WIDE, heroShot(S.marine!, { yaw: 0.42, frac: 0.82, fov: 34, camY: 0.16, lookY: 0.5, push: 0.06 }), 0.0006);
    heroes.push(
      { t0: T_CUT1, t1: T_CUT2, ids: ['illaoi'], silhouette: false },
      { t0: T_CUT2, t1: T_CUT3, ids: ['eve'], silhouette: true },
      { t0: T_CUT3, t1: T_WIDE, ids: ['marine'], silhouette: false },
    );
    keys.push(
      { t: T_WIDE, pos: WIDE_A.pos, look: WIDE_A.look, fov: WIDE_A.fov, aperture: 0, cut: true },
      { t: HANDOFF + 1.2, pos: WIDE_B.pos, look: WIDE_B.look, fov: WIDE_B.fov, aperture: 0, ease: EASE.linear },
    );
  } else {
    cutKeys(keys, T_CUT1, T_P1, idolShot(kit, 44), 0.0012);
    heroes.push({ t0: T_CUT1, t1: T_P1, ids: ['illaoi'], silhouette: false });
    const ts = [T_P1, T_P2, T_P3, T_WIDE_TALL];
    PAIRS_TALL.forEach(([a, b], i) => {
      cutKeys(keys, ts[i], ts[i + 1], pairShot(S[a]!, S[b]!, i % 2 === 0 ? 1 : -1), 0.0005);
      heroes.push({ t0: ts[i], t1: ts[i + 1], ids: [a, b], silhouette: i === 1 });
    });
    keys.push(
      { t: T_WIDE_TALL, pos: WIDE_TALL_A.pos, look: WIDE_TALL_A.look, fov: WIDE_TALL_A.fov, aperture: 0, cut: true },
      { t: HANDOFF + 1.2, pos: WIDE_TALL_B.pos, look: WIDE_TALL_B.look, fov: WIDE_TALL_B.fov, aperture: 0, ease: EASE.linear },
    );
  }
  return new CameraPath(keys);
}

/** 석상 메시(받침 포함)만 켜고 끈다. 광원은 그대로 둔다 */
function statueVisible(kit: OpeningKit, id: StatueId, on: boolean) {
  const s = kit.statues[id];
  if (!s) return;
  for (const c of s.group.children) if ((c as THREE.Mesh).isMesh && c !== s.glow) c.visible = on;
}

/** 석상 빛을 카메라 기준으로 다시 놓는다: 림은 카메라 반대쪽 뒤 위(윤곽만), 둘째 림은 반대쪽 뒤 낮게(약하게),
 *  키는 카메라 쪽에서 림 반대편으로 55° 비껴 위에서(돌 결과 금 끝이 먼저 읽힌다) */
function aimLights(s: StatueInstance, cam: THREE.Vector3) {
  const scale = s.mesh?.scale.x ?? 1;
  const H = s.def.height * scale;
  const ph = s.plinthTop;
  s.group.updateMatrixWorld();
  const lc = s.group.worldToLocal(tmpV.copy(cam));
  let dx = lc.x;
  let dz = lc.z;
  const L = Math.hypot(dx, dz) || 1;
  dx /= L;
  dz /= L;
  // 카메라에서 본 오른쪽
  const px = dz;
  const pz = -dx;
  const side = s.def.rimSide;
  const R = Math.max(3.2, 2.2 * scale + H * 0.55);
  // 옆으로 많이 비끼면 카메라 쪽 옆면이 림 색으로 물들었다(일라오이 청록·이브 분홍 포니테일): 거의 바로 뒤 위에서
  s.rim.position.set(-dx * R + px * side * R * 0.35, ph + H * 1.15, -dz * R + pz * side * R * 0.35);
  s.rim.target.position.set(dx * 0.25 * scale, ph + H * 0.5, dz * 0.25 * scale);
  s.rim2.position.set(-dx * R * 0.85 - px * side * R * 0.7, ph + H * 0.55, -dz * R * 0.85 - pz * side * R * 0.7);
  s.rim2.target.position.set(dx * 0.2 * scale, ph + H * 0.45, dz * 0.2 * scale);
  const ka = -side * 0.95;
  const kx = dx * Math.cos(ka) - dz * Math.sin(ka);
  const kz = dx * Math.sin(ka) + dz * Math.cos(ka);
  s.key.position.set(kx * R * 1.25, ph + H * 1.2, kz * R * 1.25);
  s.key.target.position.set(0, ph + H * 0.55, 0);
  s.key.angle = 0.42;
  for (const l of [s.rim, s.rim2, s.key]) {
    l.target.updateMatrixWorld();
    l.distance = l.position.distanceTo(l.target.position) + H * 0.6 + 1.5;
  }
}

const tmpCam = new THREE.PerspectiveCamera();
const dA = new THREE.Vector3();
const dB = new THREE.Vector3();
const qa = new THREE.Quaternion();
const camNow = new THREE.Vector3();
const ORIGIN_W = new THREE.Vector3(0, 4.2, -3.5);
const ORIGIN_T = new THREE.Vector3(0, 5, -3.5);

function choreograph(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = run.portrait;
  const g = kit.ctx.gains;
  const aspect = kit.ctx.camera.aspect;
  if (startPose === null || t < lastT - 0.5 || cache?.kit !== kit) {
    const cam = kit.ctx.camera;
    const look = new THREE.Vector3();
    cam.getWorldDirection(look);
    look.multiplyScalar(12).add(cam.position);
    startPose = { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov };
    cache = null;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      // 이브 분홍은 넓은 포니테일 면을 통째로 물들였다 → 흰빛 쪽으로 더 옅게
      s.rim.color.set(s.def.rim).lerp(new THREE.Color(0xfff4e8), id === 'eve' ? 0.6 : 0.3);
      // 둘째 림은 같은 색을 따뜻한 흰빛 쪽으로, 아주 약하게(석상마다 색 하나 + 따뜻한 키 하나: 컷마다 색이 제멋대로였다)
      s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xffe8cc), 0.55).multiplyScalar(0.32);
      s.key.color.set(0xffefdc);
    }
  }
  lastT = t;
  const f = kit.posters;
  if (cache === null || cache.portrait !== portrait || Math.abs(cache.aspect - aspect) > 0.01) {
    const n = f?.count ?? 92;
    const W = portrait ? WALL_TALL : WALL;
    const { cells, closed, open, half } = wallCells(n, W);
    const mk = () => closed.map((sl) => ({ p: sl.p.clone(), q: new THREE.Quaternion(), s: sl.s }));
    const heroes: Hero[] = [];
    cache = { kit, portrait, aspect, path: buildPath(kit, portrait, heroes), cells, closed, open, half, cur: mk(), grown: mk(), cards: [], flying: [], heroes };
  }
  const C = cache;
  kit.camera.path = C.path;
  kit.camera.portraitFov = 1;
  if (kit.engraving) kit.engraving.rotation.y = -kit.ctx.trophy.rotation.y;
  const T_W = portrait ? T_WIDE_TALL : T_WIDE;

  // ── 공통 가드 ──
  g.dust = 0.1;
  g.haze = 0.3;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.burst.intensity = 0;
  kit.aura.level = 0;
  kit.fill.intensity = 0;
  if (kit.engraving) kit.engraving.visible = true;

  // ── 구간 ──
  const inCuts = t >= T_CUT1 && t < T_W;
  const wideK = t >= T_W ? 1 : 0;
  const hero = C.heroes.find((h) => t >= h.t0 && t < h.t1) ?? null;

  // ── 무대 밝기: 입장 → 벽 → 매크로(거의 끔) → 석상 컷(트로피 조명 거의 끔) → 와이드 ──
  const intro = smooth(0, 0.6, t);
  const down = smooth(T_PUSH + 0.2, T_LAND - 0.1, t);
  const macroK = smooth(T_PUSH + 0.55, T_LAND, t) * (t < T_CUT1 ? 1 : 0);
  const pairDim = smooth(T_PAIR, T_PAIR + 0.6, t);
  g.wall = 1 - intro;
  g.beams = 1 - intro;
  const wideLights = portrait ? 0.4 : 0.55;
  const wallLights = portrait ? 0.32 : 0.62; // 세로는 단 앞 바닥이 밝은 판으로 보였다(a5m)
  if (t < T_CUT1) {
    g.lights = (1 - intro) * 1 + intro * (wallLights * (1 - down) + 0.03 * down);
    g.halo = (1 - intro) * 1 + intro * 0.55 * (1 - down);
  } else if (inCuts) {
    g.lights = 0.03;
    g.halo = 0;
  } else {
    g.lights = wideLights * (1 - 0.9 * pairDim);
    g.halo = 0;
  }
  kit.macro = macroK;
  kit.exposure = inCuts ? 1.05 : 1 - 0.1 * wideK;
  kit.stepGloss = 1 - 0.85 * intro;
  kit.stairEdge = 1 - intro + 0.25 * wideK * (1 - pairDim);
  kit.floorReflect = (1 - (portrait ? 1 : 0.9) * intro) * (t < T_W ? 1 : 0.55);
  kit.bloomThreshold = t < 0.6 ? null : 1.08 + 0.3 * smooth(T_PAIR, T_PAIR + 0.5, t);
  // 뒤 하늘 안개: 벽이 열리면 깊이가 생긴다. 석상 컷은 그 석상 색 쪽으로 아주 옅게(역광 실루엣의 바탕)
  kit.backdrop.level = 0.45 * smooth(T_SLIDE, T_CUT1, t) + (inCuts ? 0.25 : 0) + 0.15 * wideK;
  kit.backdrop.low.set(0x1c1726);
  kit.backdrop.high.set(0x06080c);
  if (hero) {
    const s = kit.statues[hero.ids[0]];
    if (s) kit.backdrop.low.set(s.def.rim).multiplyScalar(hero.silhouette ? 0.16 : 0.08).add(new THREE.Color(0x0e0c12));
  }
  // 앞 위에서 오는 약한 따뜻한 빛: 와이드에서 날개 포스터 앞면과 석상 앞면 돌 색
  kit.fill.position.set(2, 20, 30);
  kit.fill.color.set(0xfff0dc);
  kit.fill.intensity = (0.85 * wideK + 0.18 * smooth(T_SLIDE, T_SLIDE + 0.8, t) * (t < T_CUT1 ? 1 : 0)) * (1 - pairDim);
  // 역광 한 번: 와이드가 열리는 순간 석상들 뒤 위에서
  if (t >= T_W) {
    const bk = Math.exp(-Math.pow((t - T_W - 0.35) / 0.55, 2));
    kit.burst.position.set(0, portrait ? 26 : 13, portrait ? -16 : -15);
    kit.burst.target.position.set(0, portrait ? 10 : 3.5, -5);
    kit.burst.target.updateMatrixWorld();
    kit.burst.angle = 0.55;
    kit.burst.distance = 45;
    kit.burst.intensity = 700 * bk * (1 - pairDim);
  }

  if (macroK > 0) {
    const smp = C.path.sample(t);
    const ac = Math.atan2(smp.pos.x, smp.pos.z);
    const ka = ac + (portrait ? -1.15 : 0.45);
    kit.macroKey.position.set(Math.sin(ka) * 3.3, smp.pos.y + 1.1, Math.cos(ka) * 3.3);
    kit.macroKeyGain = 0.62 * (1 - 0.35 * smooth(T_RACK, T_CUT1, t));
    kit.macroKey.angle = 0.14;
    kit.macroKey.distance = 5.5;
    const tb = ac - (portrait ? 0.32 : 0.5);
    kit.macroKey.target.position.set(Math.sin(tb) * BAND_R, BAND_Y + 0.02, Math.cos(tb) * BAND_R);
    kit.macroKey.target.updateMatrixWorld();
  }

  // ── 석상 ──
  camNow.copy(C.path.sample(t).pos);
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    // 석상 컷은 주인공만 남긴다(옆 석상이 화면에 끼면 진열장처럼 산만했다)
    statueVisible(kit, id, t > T_SLIDE && (!inCuts || (hero?.ids.includes(id) ?? true)));
    aimLights(s, camNow);
    const back = 1 - 0.6 * smooth(T_HALF, T_HALF + 0.9, t); // 날개가 되돌면 조금 물러남
    let rim = 0;
    let key = 0;
    let glow = 0;
    if (t < T_CUT1) {
      // 벽이 열리는 동안 틈 너머로 림만 막 켜진다
      rim = 1.0 * smooth(T_SLIDE + 0.2, T_CUT1 - 0.3, t);
      key = 0.35 * smooth(T_SLIDE + 0.4, T_CUT1, t);
    } else if (inCuts) {
      const on = hero?.ids.includes(id) ?? false;
      const sil = hero?.silhouette ?? false;
      rim = on ? (sil ? 0.5 : 0.9) : 0;
      key = on ? (sil ? (portrait ? 0.25 : 0) : hero?.t0 === T_CUT1 ? 0.15 : 1.35) : 0;
      glow = on ? (sil ? 0.16 : 0.07) : 0;
    } else {
      const at = T_W + 0.1 + 0.18 * RIM_ORDER[id];
      const k = smooth(at, at + 0.5, t);
      rim = (0.75 + 0.35 * (1 - smooth(at + 0.4, at + 1.6, t))) * k + 0.3 * (1 - k);
      key = 1.3 * k + 0.4;
      glow = 0.06 * k;
    }
    // 세로 둘씩 컷: 매그너스 림이 떠 있는 바위 윗면을 빨간 웅덩이로 칠했다
    s.rimLevel = rim * RIM[id] * back * (portrait && id === 'magnus' ? 0.55 : 1);
    s.keyLevel = key * back;
    s.glowLevel = glow * (s.def.glowGain ?? 1);
  }

  if (!f) return;
  f.group.visible = t > T_WAVE - 0.05;
  f.thick = 1.2;
  // ── 판 자리: 닫힘 → 양쪽 날개로 미끄러짐(한 짝이 같이 움직인다: 엇갈리면 판끼리 부딪쳤다) → 반쯤 되돌림 ──
  for (let i = 0; i < f.count; i++) {
    const cell = C.cells[i];
    const d0 = T_SLIDE + cell.jitter * 0.06 + (cell.r % 2) * 0.03;
    const k1 = inOut(Math.min(Math.max((t - d0) / SLIDE, 0), 1));
    const d1 = T_HALF + cell.jitter * 0.05;
    const k2 = inOut(Math.min(Math.max((t - d1) / 1.0, 0), 1));
    between(C.closed[i], C.open[i], k1, C.cur[i], 0.5);
    if (k2 > 0) between(C.cur[i], C.half[i], k2, C.cur[i]);
  }
  // 92편: 트로피 자리에서 물결로 켜진다(켜지는 순간 제자리에서 자란다)
  const origin = portrait ? ORIGIN_T : ORIGIN_W;
  const speed = portrait ? 20 : 15;
  for (let i = 0; i < f.count; i++) {
    const ti = T_WAVE + C.closed[i].p.distanceTo(origin) / speed;
    const k = Math.min(Math.max((t - ti) / 0.4, 0), 1);
    const on = k * k * (3 - 2 * k);
    const dd = (t - ti - 0.4) / 0.4;
    f.lit[i] = on + 0.28 * Math.exp(-dd * dd) * on;
    const kk = Math.min(1, on * 1.4);
    C.grown[i].p.copy(C.cur[i].p);
    C.grown[i].q.copy(C.cur[i].q);
    C.grown[i].s = C.cur[i].s * (0.6 + 0.4 * kk * kk * (3 - 2 * kk)) * (kk > 0.001 ? 1 : 0);
    // 석상 컷에서는 날개 포스터를 낮춘다(석상 뒤 바탕에 걸리면 산만하다)
    if (inCuts) f.lit[i] *= 0.2;
  }
  f.uniforms.level.value = 1.08;
  f.uniforms.sat.value = 0.86;
  // 날개(비스듬한 앞면)도 색이 읽히게: 열릴수록 점광 의존을 낮춘다
  f.uniforms.keyMix.value = 0.55 - 0.3 * smooth(T_SLIDE, T_SLIDE + 1.2, t);
  f.uniforms.keyPos.value.set(0, portrait ? 9 : 6.2, portrait ? 13 : 10);
  f.uniforms.keyRange.value = 34;

  const pair = run.pair;
  if (!pair || t < T_PAIR) {
    f.blend(C.grown, C.grown, 1);
    return;
  }
  // 첫 판 두 장: 날개에서 회전을 풀며(정면) 나와 카드 자리로
  const pairK = smooth(T_PAIR, HANDOFF - 0.1, t);
  const smp = C.path.sample(HANDOFF);
  tmpCam.aspect = aspect;
  tmpCam.fov = smp.fov;
  tmpCam.near = 0.1;
  tmpCam.far = 200;
  tmpCam.position.copy(smp.pos);
  tmpCam.lookAt(smp.look);
  tmpCam.updateMatrixWorld();
  tmpCam.updateProjectionMatrix();
  const to = C.grown.slice();
  if (run.cards) {
    if (C.cards.length === 0) {
      C.cards = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
      C.flying = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
    }
    const u = Math.min(Math.max((t - T_PAIR) / (HANDOFF - 0.1 - T_PAIR), 0), 1);
    const kd = EASE.out(u);
    const kl = smooth(0.25, 1, u);
    run.cards.forEach((r, j) => {
      const card = cardSlot(tmpCam, r, 3, C.cards[j]);
      const src = C.grown[pair[j]];
      qa.copy(C.closed[pair[j]].q);
      dA.copy(src.p).sub(tmpCam.position);
      const d0 = dA.length();
      dA.normalize();
      dB.copy(card.p).sub(tmpCam.position);
      const d1 = dB.length();
      dB.normalize();
      const fl = C.flying[j];
      fl.p.copy(dA.lerp(dB, kl).normalize()).multiplyScalar(d0 + (d1 - d0) * kd).add(tmpCam.position);
      fl.q.slerpQuaternions(src.q, qa, smooth(0, 0.35, u)).slerp(card.q, smooth(0.3, 0.95, u));
      fl.s = src.s + (card.s - src.s) * smooth(0.05, 0.95, u);
      to[pair[j]] = fl;
    });
  }
  f.blend(C.grown, to, 1);
  for (let i = 0; i < f.count; i++) f.lit[i] *= 1 - 0.65 * pairK;
  for (const j of pair) f.lit[j] = 1 + 0.25 * pairK;
  f.uniforms.sat.value = 0.86 + 0.14 * pairK;
}

export const O4_12: Opening = {
  id: 'O4-12',
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE_WIDE),
  length: HANDOFF + 0.6,
  handoffAt: HANDOFF,
  holdAt: T_HALF - 0.4,
  holdCap: T_PAIR - 0.02,
  mountAt: T_PAIR - 1.0,
  warmTimes: [0.05, 0.7, 2.0, 3.6, 4.6, 6.2, 7.5, 8.7, 9.9, 10.9, 11.6, 13.4],
  choreograph,
};
