// O4-12 "92편 벽이 돌아 열림: 판 사이로 석상"(12초). 설계: research4/synthesis.md O4-12 절.
//   0–0.5     위촉장이 닫히는 동안 입장 무대의 빛줄기·흐르는 벽이 물러난다(암전 없음)
//   0.4–3.1   트로피 뒤 정면 격자 벽(92칸, 트로피 자리는 문틀처럼 비움)이 트로피 자리에서 물결로 켜진다. 1.5초부터 92편 모두 보임
//   3.1–4.25  벽 앞에서 트로피 받침으로 밀고 들어가 '2026 · YASIRO GAME AWARDS' 띠에 착지
//   4.25–6.5  띠를 따라 drift. 초점 밖 뒤에서 판들이 가운데 열부터 바깥으로 세로축으로 돌아 옆면(금 테)을 보이며 열린다
//   6.5–8.3   기둥을 따라 오르며 돈다. 벌어진 틈 너머 석상 림이 가운데 쌍부터 켜진다(틈 = 원인, 림 = 결과)
//   8.3–10.6  머리에서 물러나 와이드. 열린 벽(판 옆면 금 테) 사이로 석상 여섯, 앞에 트로피
//   10.6–12.0 판들이 반쯤(45°) 되돌아 92편 앞면이 다시 비스듬히 보이고, 첫 판 두 장이 회전을 풀며 카드 자리로 → 12.0 DOM 카드
// 품질 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 화면 안 점광·흰 섬광·2D 오버레이 없음, 석상은 메시만 숨긴다(광원 개수가 바뀌면 재컴파일).
import * as THREE from 'three';
import { EASE, CameraPath, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import { cardSlot } from './handoff';
import type { Opening, OpeningRun } from './registry';

type V = [number, number, number];

const T_WAVE = 0.4;
const T_PUSH = 3.1;
const T_LAND = 4.25;
const T_OPEN = 4.5;
const T_ORBIT = 6.5;
const T_BACK = 8.3;
const T_HALF = 10.6;
const T_PAIR = 10.8;
const HANDOFF = 12.0;
/** 판 하나가 도는 시간(초)과 열 간격 */
const TURN = 1.05;
const COL_STEP = 0.06;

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
};

interface Cell {
  r: number;
  c: number;
  /** 가운데 열에서 몇 열 떨어졌나(0 = 가운데 쌍) */
  ring: number;
  /** 왼쪽 -1, 오른쪽 1 */
  side: -1 | 1;
  jitter: number;
}

const hash = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function wallCells(n: number, W: WallSpec): { cells: Cell[]; closed: Slot[] } {
  const pitchX = W.size + W.gap;
  const h = W.size / 0.75;
  const pitchY = h + W.gap;
  const cells: Cell[] = [];
  const closed: Slot[] = [];
  // 위 줄부터 채운다(포스터 0번이 왼쪽 위). 칸이 모자라면 아래 줄이 덜 찬다
  for (let r = W.rows - 1; r >= 0 && cells.length < n; r--)
    for (let c = 0; c < W.cols && cells.length < n; c++) {
      if (W.skip(r, c)) continue;
      const mid = (W.cols - 1) / 2;
      const i = cells.length;
      cells.push({ r, c, ring: Math.floor(Math.abs(c - mid)), side: c < mid ? -1 : 1, jitter: hash(i, 3) });
      closed.push({ p: new THREE.Vector3(W.x + (c - mid) * pitchX, W.y0 + h / 2 + r * pitchY, W.z), q: new THREE.Quaternion(), s: W.size });
    }
  return { cells, closed };
}

/** 판이 세로축으로 φ만큼 돈 자리(판 가운데를 축으로) */
function turned(src: Slot, phi: number, out: Slot): Slot {
  out.p.copy(src.p);
  out.q.setFromAxisAngle(UP, phi);
  out.s = src.s;
  return out;
}
const UP = new THREE.Vector3(0, 1, 0);

/** 열린 각: 와이드 카메라에서 본 시선에 판을 거의 옆으로 세운다(옆면 금 테가 카메라를 보고, 앞면은 바깥쪽으로 8°만 보인다) */
function openAngle(slot: Slot, cell: Cell, cam: V, lean: number): number {
  const psi = Math.atan2(cam[0] - slot.p.x, cam[2] - slot.p.z);
  return psi + cell.side * lean;
}

// ── 석상: 벽 뒤 얕은 반원(가운데가 조금 깊다), 같은 받침 높이. 트로피 머리 뒤 빈칸 너머는 비운다 ──
const PLACE_WIDE: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-10.0, 0, -6.0], scale: 1.12, plinth: 0.7, base: 'pedestal' },
  spelunky: { pos: [-6.7, 0, -6.6], scale: 1.32, plinth: 0.7, base: 'pedestal' },
  illaoi: { pos: [-3.5, 0, -7.0], scale: 1.12, plinth: 0.7, base: 'pedestal' },
  eve: { pos: [3.5, 0, -7.0], scale: 1.45, plinth: 0.7, base: 'pedestal' },
  magnus: { pos: [6.8, 0, -6.6], scale: 1.4, plinth: 0.7, base: 'pedestal' },
  marine: { pos: [10.0, 0, -6.0], scale: 1.5, plinth: 0.7, base: 'pedestal' },
};
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-2.9, 0.1, -6.4], scale: 1.1, plinth: 0.7, base: 'rock' },
  spelunky: { pos: [3.0, 0.1, -6.4], scale: 1.3, plinth: 0.7, base: 'rock' },
  illaoi: { pos: [-2.9, 6.3, -7.0], scale: 1.12, plinth: 0.9, base: 'rock' },
  eve: { pos: [3.0, 6.5, -7.0], scale: 1.4, plinth: 0.9, base: 'rock' },
  magnus: { pos: [-2.9, 12.4, -7.6], scale: 1.35, plinth: 0.9, base: 'rock' },
  marine: { pos: [3.0, 12.6, -7.6], scale: 1.4, plinth: 0.9, base: 'rock' },
};
/** 림이 켜지는 순서(가운데 쌍 → 바깥) */
const RIM_ORDER: Record<StatueId, number> = { illaoi: 0, eve: 0, spelunky: 1, magnus: 1, steve: 2, marine: 2 };
const RIM_ORDER_TALL: Record<StatueId, number> = { steve: 0, spelunky: 0, illaoi: 1, eve: 1, magnus: 2, marine: 2 };
/** 와이드 림 세기(석상마다 한 색) */
const WIDE_RIM: Record<StatueId, number> = { illaoi: 0.55, spelunky: 1.3, magnus: 1.5, steve: 0.9, eve: 1.2, marine: 0.8 };

// ── 카메라 ──
/** 받침 금 띠(트로피 축 기준 각 θ: 0 = 객석 쪽 +z, 커지면 오른쪽) */
const BAND_Y = 1.76;
const BAND_R = 1.19;
const bandCam = (th: number, camR: number, back: number): { pos: V; look: V } => ({
  // 띠를 조금 내려다본다(받침 윗면 너머 왼쪽 위로 벽 판들이 초점 밖에 걸린다)
  pos: [Math.sin(th + back) * camR, BAND_Y + 0.26, Math.cos(th + back) * camR],
  look: [Math.sin(th) * BAND_R, BAND_Y + 0.06, Math.cos(th) * BAND_R],
});
/** 띠 drift: 카메라는 띠 오른쪽 앞에 서서 왼쪽 뒤로 흐르는 띠를 본다(뒤 = 벽 왼쪽 판들이 초점 밖에 보인다) */
const BAND_TH0 = -0.4;
const BAND_TH1 = -0.75;
/** 카메라가 바라보는 띠 자리보다 오른쪽으로 돈 각. 카메라는 앞(+z) 오른쪽에서 받침 왼쪽 윤곽 쪽을 본다: 띠 글자가 오른쪽에서 왼쪽 윤곽으로
 *  휘어 물러나고, 윤곽 너머(화면 왼쪽)로 트로피 뒤 왼쪽 벽 판들이 초점 밖 빛 면으로 들어온다(판이 돌면 금 테 선으로 바뀐다) */
const BAND_BACK = 0.95;

interface Frame {
  pos: V;
  look: V;
  fov: number;
}
const OPEN_WIDE: Frame = { pos: [0, 5.6, 16.2], look: [0, 5.9, -4], fov: 40 };
const END_WIDE: Frame = { pos: [0, 5.5, 15.4], look: [0, 5.9, -4], fov: 40 };
const START_BACK: Frame = { pos: [0, 6.1, 22.6], look: [0, 6.0, 0], fov: 34 };
const OPEN_TALL: Frame = { pos: [0, 11.8, 17.0], look: [0, 11.4, -6], fov: 62 };
const END_TALL: Frame = { pos: [0, 11.6, 18.2], look: [0, 11.4, -6], fov: 62 };
// 세로: 벽(8 × 13)이 화면 폭의 91%를 채우는 거리(판 짧은 변 40px)
const START_TALL: Frame = { pos: [0, 12.05, 18.1], look: [0, 12.05, -3.5], fov: 58 };

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  aspect: number;
  path: CameraPath;
  cells: Cell[];
  closed: Slot[];
  open: number[];
  half: number[];
  cur: Slot[];
  grown: Slot[];
  cards: Slot[];
  flying: Slot[];
}
let cache: Cache | null = null;
let startPose: Frame | null = null;
let lastT = -1;

function buildPath(portrait: boolean): CameraPath {
  const sp = startPose!;
  const back = portrait ? START_TALL : START_BACK;
  const ow = portrait ? OPEN_TALL : OPEN_WIDE;
  const ew = portrait ? END_TALL : END_WIDE;
  const camR = portrait ? 3.4 : 3.0;
  const keys: CamKey[] = [
    { t: 0, pos: sp.pos, look: sp.look, fov: sp.fov, aperture: 0 },
    // 물러나 벽 전체를 담고(1.45초 도착: 92편이 다 켜지는 때), 밀고 들어가기 전까지 아주 느리게 다가간다
    { t: 1.45, pos: [back.pos[0], back.pos[1], back.pos[2] + 0.35], look: back.look, fov: back.fov, aperture: 0, ease: EASE.inOut },
    { t: T_PUSH, pos: back.pos, look: back.look, fov: back.fov, aperture: 0, ease: EASE.linear },
  ];
  // 받침으로 밀고 들어감 → 띠 drift(시간을 고르게 나눈 키에 이징한 각을 넣는다)
  // 세로 화면은 윤곽 구도가 좁아 띠 대부분이 어둠이었다(rm2 4~6초): 띠 정면을 비스듬히(앞 글자가 화면을 채운다)
  const TH0 = portrait ? 0.62 : BAND_TH0;
  const TH1 = portrait ? 0.2 : BAND_TH1;
  const BACK = portrait ? 0.32 : BAND_BACK;
  const b0 = bandCam(TH0, camR, BACK);
  const mid: V = [b0.pos[0] * 2.4, 3.2, 7.5];
  keys.push({ t: T_PUSH + 0.62, pos: mid, look: [b0.look[0] * 0.6, 2.6, b0.look[2] * 0.4], fov: 28, aperture: 0, ease: EASE.in });
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const th = TH0 + (TH1 - TH0) * EASE.drift(u);
    const b = bandCam(th, camR - 0.25 * u, BACK + 0.05 * u);
    const focus = Math.hypot(b.pos[0] - b.look[0], b.pos[1] - b.look[1], b.pos[2] - b.look[2]);
    keys.push({ t: T_LAND + (T_ORBIT - T_LAND) * u, pos: b.pos, look: b.look, fov: portrait ? 30 : 24, focus, aperture: 0.0017, ease: i === 0 ? EASE.out : EASE.linear });
  }
  // 기둥을 따라 오르며 돈다(띠 끝 자리에서 이어서). 바라보는 점도 띠 → 기둥 → 머리 아래로 오른다
  const bEnd = bandCam(TH1, camR - 0.25, BACK + 0.05);
  const a0 = Math.atan2(bEnd.pos[0], bEnd.pos[2]);
  const a1 = THREE.MathUtils.degToRad(-12);
  const M = 8;
  for (let i = 1; i <= M; i++) {
    const u = i / M;
    const e = inOut(u);
    // 오르기는 돌기보다 먼저(받침 검은 면에 오래 머물지 않고 기둥 너머 틈이 일찍 보이게)
    const eu = 1 - Math.pow(1 - u, 2.2);
    const a = a0 + (a1 - a0) * e;
    const r = Math.hypot(bEnd.pos[0], bEnd.pos[2]) + (3.3 - Math.hypot(bEnd.pos[0], bEnd.pos[2])) * eu;
    const y = bEnd.pos[1] + (5.9 - bEnd.pos[1]) * eu;
    const ly = bEnd.look[1] + (5.6 - bEnd.look[1]) * eu;
    const lr = BAND_R * (1 - e);
    const la = TH1 + (a1 - TH1) * e;
    // 기둥을 화면 왼쪽 1/3에 두고 오른쪽 2/3로 기둥 너머(열린 틈·석상 림)를 본다(rd1 6.8초: 기둥이 화면을 다 덮어 1초 가까이 어두웠다)
    const side = 0.62 * eu;
    const look: V = [Math.sin(la) * lr + Math.cos(a) * side, ly, Math.cos(la) * lr - Math.sin(a) * side];
    const pos: V = [Math.sin(a) * r, y, Math.cos(a) * r];
    keys.push({ t: T_ORBIT + (T_BACK - T_ORBIT) * u, pos, look, fov: portrait ? 36 : 32, focus: Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]), aperture: 0.0011 * (1 - 0.5 * e), ease: EASE.linear });
  }
  // 머리에서 물러나 와이드(물러나며 초점이 벽 너머로 넘어간다)
  keys.push(
    { t: T_BACK + 0.9, pos: [-0.3, 5.6, 7.2], look: [0, 5.3, -2], fov: (portrait ? 48 : 36), focus: 11, aperture: 0.0002, ease: EASE.in },
    { t: T_HALF, pos: ow.pos, look: ow.look, fov: ow.fov, focus: 22, aperture: 0, ease: EASE.out },
    { t: HANDOFF + 1.2, pos: ew.pos, look: ew.look, fov: ew.fov, aperture: 0, ease: EASE.linear },
  );
  return new CameraPath(keys);
}

/** 석상 메시(받침 포함)만 켜고 끈다. 광원은 그대로 둔다 */
function statueVisible(kit: OpeningKit, id: StatueId, on: boolean) {
  const s = kit.statues[id];
  if (!s) return;
  for (const c of s.group.children) if ((c as THREE.Mesh).isMesh && c !== s.glow) c.visible = on;
}

const tmpCam = new THREE.PerspectiveCamera();
const dA = new THREE.Vector3();
const dB = new THREE.Vector3();
const qa = new THREE.Quaternion();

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
      s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
      // 석상 빛이 석상 너머(앞 벽 판·단 계단)까지 가지 않게 사거리를 자른다. 림 원뿔이 벽 판 뒷면을 분홍·청록으로 물들이고
      // 계단 광택에 하얀 점광으로 맺혔다(a1 9.8초). 판 사이 밝기는 석상 림뿐이어야 한다
      for (const l of [s.rim, s.rim2, s.key]) l.distance = l.position.distanceTo(l.target.position) + 2.2;
    }
  }
  lastT = t;
  const f = kit.posters;
  if (cache === null || cache.portrait !== portrait || Math.abs(cache.aspect - aspect) > 0.01) {
    const n = f?.count ?? 92;
    const W = portrait ? WALL_TALL : WALL;
    const { cells, closed } = wallCells(n, W);
    const ow = portrait ? OPEN_TALL : OPEN_WIDE;
    const ew = portrait ? END_TALL : END_WIDE;
    // 판마다 ±5° 흔들어(행마다 다르게) 한 열이 한 덩어리 막대로 읽히지 않게 한다(a2: 같은 각의 금 옆면 여섯 장이 이어져 창살로 보였다)
    const open = closed.map((sl, i) => openAngle(sl, cells[i], ow.pos, THREE.MathUtils.degToRad(86 + (hash(i, 11) - 0.5) * 7)));
    const half = closed.map((sl, i) => openAngle(sl, cells[i], ew.pos, THREE.MathUtils.degToRad(45)));
    const mk = () => closed.map((sl) => ({ p: sl.p.clone(), q: new THREE.Quaternion(), s: sl.s }));
    cache = { kit, portrait, aspect, path: buildPath(portrait), cells, closed, open, half, cur: mk(), grown: mk(), cards: [], flying: [] };
  }
  const C = cache;
  kit.camera.path = C.path;
  kit.camera.portraitFov = 1;
  if (kit.engraving) kit.engraving.rotation.y = -kit.ctx.trophy.rotation.y;

  // ── 공통 가드 ──
  g.beams = 0;
  g.wall = 0;
  g.dust = 0.1;
  g.haze = 0.3;
  kit.bloomThreshold = 1.05;
  kit.stairEdge = 0;
  kit.stepGloss = 0.15;
  kit.floorReflect = 0.1;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.burst.intensity = 0;
  kit.aura.level = 0;
  kit.fill.intensity = 0;
  kit.backdrop.level = 0;
  kit.exposure = 1;
  if (kit.engraving) kit.engraving.visible = true;

  // ── 무대 밝기: 입장 → 벽 → 매크로(거의 끔) → 와이드 ──
  const intro = smooth(0, 0.6, t); // 입장 빛줄기·흐르는 벽이 물러남
  const down = smooth(T_PUSH + 0.2, T_LAND - 0.1, t); // 밀고 들어가며 무대 조명을 낮춘다
  const up = smooth(T_BACK + 0.3, T_HALF - 0.6, t); // 물러나며 와이드 밝기로
  const macroK = smooth(T_PUSH + 0.55, T_LAND, t) * (1 - smooth(T_BACK + 0.1, T_BACK + 0.8, t));
  g.wall = 1 - intro;
  g.beams = 1 - intro;
  const wideLights = portrait ? 0.34 : 0.46;
  const wallLights = portrait ? 0.32 : 0.62; // 세로는 단 앞 바닥이 밝은 판으로 보였다(a5m)
  g.lights = (1 - intro) * 1 + intro * (wallLights * (1 - down) + 0.03 * down) * (1 - up) + up * wideLights * (1 - 0.9 * smooth(T_PAIR, T_PAIR + 0.6, t));
  g.halo = ((1 - intro) * 1 + intro * 0.55 * (1 - down)) * (1 - up) + up * 0.35 * (1 - smooth(T_PAIR, T_PAIR + 0.6, t));
  kit.macro = macroK;
  kit.exposure = 1 - 0.15 * up;
  kit.stepGloss = 1 - 0.85 * intro;
  kit.stairEdge = 1 - intro;
  kit.floorReflect = 1 - (portrait ? 1 : 0.9) * intro;
  if (t < 0.6) kit.bloomThreshold = null;
  // 첫 판 두 장의 금 테가 트로피 조명을 받아 카드 사이에서 번졌다(rd2 11.5초)
  else kit.bloomThreshold = 1.05 + 0.3 * smooth(T_PAIR, T_PAIR + 0.5, t);
  kit.backdrop.level = 0.45 * smooth(T_OPEN, T_ORBIT, t);
  kit.backdrop.low.set(0x1c1726);
  kit.backdrop.high.set(0x06080c);
  // 앞(카메라 쪽) 위에서 오는 약한 따뜻한 빛: 와이드에서 옆으로 선 판의 금 옆면이 카메라 쪽으로 빛나게(판 사이 금 테 줄)
  kit.fill.position.set(2, 20, 30);
  kit.fill.color.set(0xfff0dc);
  // 첫 판 두 장이 트로피 앞을 지날 때는 트로피를 낮춘다(rd1 11.5초: 두 카드 틈으로 앞빛을 받은 기둥이 하얀 세로 막대로 번졌다)
  const pairDim = smooth(T_PAIR, T_PAIR + 0.6, t);
  kit.fill.intensity = 0.55 * smooth(T_BACK, T_HALF - 0.4, t) * (1 - pairDim);

  if (macroK > 0) {
    const smp = C.path.sample(t);
    const ac = Math.atan2(smp.pos.x, smp.pos.z);
    const inBand = 1 - smooth(T_ORBIT - 0.2, T_ORBIT + 0.5, t);
    // 띠 구간: 키를 카메라 오른쪽 위에 두고 띠 앞쪽 글자(윤곽보다 카메라 쪽)를 비스듬히 비춘다(b2: 윤곽만 밝고 앞 글자가 어두웠다).
    // 궤도 구간: 카메라 왼쪽 뒤 위(기둥 결을 옆에서). 카메라 높이로 내리면 띠가 하얗게 날았다(a4)
    const ka = ac + (portrait ? -1.15 : 0.45) * inBand - 1.15 * (1 - inBand);
    kit.macroKey.position.set(Math.sin(ka) * 3.3, smp.pos.y + 1.1, Math.cos(ka) * 3.3);
    kit.macroKeyGain = 0.62 - 0.34 * smooth(T_ORBIT, T_ORBIT + 0.6, t);
    kit.macroKey.angle = 0.14;
    kit.macroKey.distance = 5.5;
    const tb = ac - (portrait ? 0.32 : 0.5);
    kit.macroKey.target.position.set(
      Math.sin(tb) * BAND_R * inBand + smp.look.x * (1 - inBand),
      (BAND_Y + 0.02) * inBand + (smp.look.y + 0.12) * (1 - inBand),
      Math.cos(tb) * BAND_R * inBand + smp.look.z * (1 - inBand),
    );
    kit.macroKey.target.updateMatrixWorld();
  }
  // 매크로 동안 앞에서 아주 약한 빛: 뒤에서 돌아 선 판 옆면 금이 초점 밖에서 금 선으로 반짝이게
  kit.fill.intensity += 0.3 * smooth(T_OPEN, T_OPEN + 0.8, t) * (1 - smooth(T_BACK - 0.3, T_BACK, t));

  // ── 석상: 벽이 열린 뒤에만 보인다. 림은 가운데 쌍부터 ──
  const order = portrait ? RIM_ORDER_TALL : RIM_ORDER;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    const at = T_ORBIT - 0.35 + 0.3 * order[id];
    const on = smooth(at, at + 0.7, t);
    const hideBack = 1 - 0.55 * smooth(T_HALF, T_HALF + 0.9, t); // 판이 반쯤 되돌면 조금 물러남
    statueVisible(kit, id, t > T_OPEN);
    s.rimLevel = 1.8 * WIDE_RIM[id] * on * (1 + 0.35 * (1 - smooth(at + 0.4, at + 1.4, t))) * hideBack;
    s.keyLevel = 0.2 * on * up * hideBack;
    s.glowLevel = 0.09 * (s.def.glowGain ?? 1) * on;
  }

  if (!f) return;
  f.group.visible = t > T_WAVE - 0.05;
  f.thick = 1.5;
  // ── 판 자리: 닫힘 → 열림(가운데 열부터) → 반쯤 되돌림(바깥부터) ──
  for (let i = 0; i < f.count; i++) {
    const cell = C.cells[i];
    const d0 = T_OPEN + cell.ring * COL_STEP + cell.jitter * 0.05 + (cell.r % 2) * 0.015;
    const k1 = inOut(Math.min(Math.max((t - d0) / TURN, 0), 1));
    const ringMax = (portrait ? WALL_TALL.cols : WALL.cols) / 2 - 1;
    const d1 = T_HALF + (ringMax - cell.ring) * 0.035 + cell.jitter * 0.04;
    const k2 = inOut(Math.min(Math.max((t - d1) / 0.9, 0), 1));
    const phi = C.open[i] * k1 + (C.half[i] - C.open[i]) * k2;
    turned(C.closed[i], phi, C.cur[i]);
  }
  // 92편: 트로피 자리에서 물결로 켜진다(켜지는 순간 제자리에서 자란다: 꺼진 판이 먼저 보이면 검은 상자 격자로 읽혔다)
  const origin = new THREE.Vector3(0, portrait ? 5 : 4.2, -3.5);
  const speed = portrait ? 20 : 15; // 92편이 1.5초 넘게 함께 보이게 빨리(밀고 들어가기 전에 모두 켜진다)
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
  }
  f.uniforms.level.value = 1.08;
  f.uniforms.sat.value = 0.86;
  // 열린 판(옆으로 선 앞면)도 색이 조금은 읽히게: 열릴수록 점광 의존을 낮춘다
  f.uniforms.keyMix.value = 0.55 - 0.25 * smooth(T_OPEN, T_OPEN + 1.2, t);
  f.uniforms.keyPos.value.set(0, portrait ? 9 : 6.2, portrait ? 13 : 10);
  f.uniforms.keyRange.value = 34;

  const pair = run.pair;
  if (!pair || t < T_PAIR) {
    f.blend(C.grown, C.grown, 1);
    return;
  }
  // 첫 판 두 장: 회전을 풀며(0°에서 카메라를 보게) 앞으로 나와 카드 자리로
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
      // 회전부터 푼다(벽 판처럼 돌아 정면을 본 뒤 나온다)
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
  warmTimes: [0.05, 0.7, 2.0, 3.6, 4.6, 5.6, 7.0, 8.8, 9.8, 11.2],
  choreograph,
};
