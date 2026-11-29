// O4-03 "WCS 문법: 석상마다 한 컷 → 트로피 → 모두 모임"(18.8초, 손질 판). 설계: research4/synthesis.md O4-03 절, 고칠 목록: cand4/O4-03/critique.md.
//   0–0.6     무대 조명이 내려간다(암전 아님, 트로피 윤곽은 남는다)
//   0.6–8.6   석상 넷 × 2.0초(일라오이 신상 → 스펠렁키 모자·채찍 → 이브 머리·포니테일 → 스티브 곡괭이). 금 소품 근접에서 왼→오로
//             미끄러지며 그 석상 색 하나의 림 실루엣으로 빠진다. 몸통은 화면 밖·어둠(점토 마네킹으로 읽혔다, 비평 1)
//   8.6–12.4  트로피 받침 '2026 · YASIRO GAME AWARDS' 띠를 따라 궤도 drift(글자를 끝까지 읽힌다, 비평 7). 기둥 틸트는 뺐다(비평 3)
//   12.4      어둠 속 트로피 실루엣으로 컷 → 트로피 뒤에서 역광이 먼저 터지고(빛 안개·링) 그 빛이 안쪽 석상부터 바깥 석상으로
//             윤곽을 훑으며 와이드가 열린다. 떠 있는 돌 파편(비평 5)
//   12.4–14.8 모두 모인 와이드 푸시. 석상 넷은 트로피 뒤 반원에 높이를 달리해 겹치고, 일라오이·해병은 화면 가장자리 전경 실루엣(비평 4)
//   14.8–17.6 석상은 어둠으로 물러나고 그 앞 원통 92편에 물결. 카메라가 원통 중심에 서서 판이 모두 같은 크기(양 끝·아랫줄도 밝게, 비평 6).
//             가로는 트로피 자리를 비운 벽(트로피가 판을 가리지 않는다), 세로는 트로피 위로 올린 벽(비평 8)
//   17.6–18.8 첫 판 두 장이 제 시선 방향으로 곧장 다가온 뒤 카드 자리로(트로피를 뚫지 않는다, 비평 8) → 18.8 DOM 카드와 겹치고 캔버스가 걷힌다
// 품질 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 화면 안 점광·흰 섬광·2D 오버레이 없음, 석상은 메시만 숨긴다(광원 개수가 바뀌면 재컴파일).
import * as THREE from 'three';
import { CameraPath, EASE, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from '../stage/opening';
import { cardSlot } from './handoff';
import type { Opening, OpeningRun } from './registry';

type V = [number, number, number];

/** 석상 컷 순서(넷). 매그너스·해병은 와이드에서만(사람형 근접은 점토 마네킹으로 읽혔다) */
export const CUT_ORDER: StatueId[] = ['illaoi', 'spelunky', 'eve', 'steve'];
const CUT_LEN = 2.0;
export const CUTS = [0.6, 2.6, 4.6, 6.6, 8.6];
const T_MACRO = 8.6;
const T_WIDE = 12.4;
const T_POSTERS = 14.8;
const T_PAIR = 17.6;
const HANDOFF = 18.8;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};

// ── 배치: 석상 넷은 트로피 뒤 반원(높이를 달리해 겹침), 앞 둘은 화면 가장자리 전경 ──
const PLACE_WIDE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-10.6, -0.8, 13.2], scale: 2.1, plinth: 1.4, face: [0, 0, 26] },
  marine: { pos: [11.0, -0.6, 12.4], scale: 2.0, plinth: 1.6, face: [0, 0, 26] },
  steve: { pos: [-10.4, 0.6, -7.2], scale: 1.75, plinth: 2.0 },
  magnus: { pos: [-5.0, 3.9, -12.2], scale: 1.85, plinth: 2.2 },
  eve: { pos: [5.3, 5.0, -12.6], scale: 2.0, plinth: 2.2 },
  spelunky: { pos: [10.9, 1.5, -7.6], scale: 1.85, plinth: 2.0 },
};
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-6.9, -0.8, 13.6], scale: 1.6, plinth: 1.3, face: [0, 0, 30] },
  marine: { pos: [6.9, -0.6, 12.6], scale: 1.55, plinth: 1.4, face: [0, 0, 30] },
  steve: { pos: [-4.7, 4.2, -7.8], scale: 1.4, plinth: 2.0 },
  spelunky: { pos: [4.9, 5.4, -8.4], scale: 1.45, plinth: 2.0 },
  magnus: { pos: [-3.7, 10.0, -12.8], scale: 1.45, plinth: 2.2 },
  eve: { pos: [3.9, 11.6, -13.4], scale: 1.6, plinth: 2.2 },
};
/** 와이드에서 윤곽을 훑는 순서(초, 와이드 컷 뒤): 트로피 가까운 안쪽부터 바깥, 마지막에 전경 */
const SWEEP: Record<StatueId, number> = { magnus: 0.25, eve: 0.36, steve: 0.52, spelunky: 0.62, illaoi: 0.82, marine: 0.9 };
/** 와이드 림(석상마다 한 색). 일라오이 땋은 머리는 자기 림을 조금만 받아도 청록 네온이 됐다(probe) */
const WIDE_RIM: Record<StatueId, number> = { illaoi: 0.3, spelunky: 1.4, magnus: 1.6, steve: 0.8, eve: 1.2, marine: 0.7 };

// ── 석상 근접 컷(석상 로컬, 받침 윗면 원점, 배율 전): 시작 = 금 소품 근접, 끝 = 카메라가 오른쪽으로 미끄러져 림 실루엣 ──
interface Cut {
  p0: V;
  l0: V;
  p1: V;
  l1: V;
  fov: number;
  rim: number;
  key0: number;
  key1: number;
}
const CUT_SHOTS: Record<string, Cut> = {
  // 높이 든 금 신상 → 신상 + 머리 + 어깨 위 촉수 실루엣. 아래에서 올려다봐 몸통은 화면 아래 밖
  illaoi: { p0: [-0.35, 4.35, 1.45], l0: [-1.1, 4.95, 0.1], p1: [0.95, 3.75, 2.35], l1: [-0.55, 4.75, 0.0], fov: 30, rim: 0.7, key0: 0.42, key1: 0.1 },
  // 모자 챙(끝만 금) → 모자 + 채찍 S자. 부조 앞면을 비스듬히
  spelunky: { p0: [-0.95, 3.05, 2.5], l0: [-0.15, 3.0, 0.3], p1: [0.95, 2.65, 3.3], l1: [0.25, 2.75, 0.3], fov: 34, rim: 1.1, key0: 0.6, key1: 0.2 },
  // 머리·금 고리·포니테일 S자만(얼굴·가슴은 화면 밖). 옆 뒤에서 림 윤곽
  eve: { p0: [-1.35, 4.15, 0.6], l0: [-0.15, 3.92, -0.3], p1: [-0.8, 4.2, 1.4], l1: [-0.2, 3.8, -0.3], fov: 30, rim: 0.85, key0: 0.22, key1: 0.06 },
  // 곡괭이 금 머리 → 곡괭이 + 들어 올린 팔·머리 블록 실루엣
  steve: { p0: [0.2, 4.7, 1.45], l0: [0.7, 5.1, 0.3], p1: [1.7, 4.15, 2.3], l1: [0.35, 4.7, 0.3], fov: 32, rim: 2.6, key0: 0.95, key1: 0.3 },
};

// ── 매크로: 받침 금 띠를 따라 궤도(트로피 축 기준 각도 θ: 0 = 객석 쪽 +z, 커지면 카메라가 오른쪽으로) ──
const BAND_Y = 1.76;
const BAND_R = 1.19;
const M_CAM_R = 2.3;
const M_LOOK_BACK = 0.28; // 카메라는 바라보는 띠 자리보다 오른쪽 앞에 서서 띠가 화면을 비스듬히 지나간다
const M_LOOK0 = 0.42;
const M_LOOK1 = 2.25;
const macroAt = (u: number, portrait: boolean) => {
  const th = M_LOOK0 + (M_LOOK1 - M_LOOK0) * EASE.drift(u);
  const tc = th + M_LOOK_BACK;
  const camR = portrait ? 2.55 : M_CAM_R;
  return {
    pos: [Math.sin(tc) * camR, BAND_Y + 0.16, Math.cos(tc) * camR] as V,
    look: [Math.sin(th) * BAND_R, BAND_Y - 0.01, Math.cos(th) * BAND_R] as V,
    th,
  };
};

// ── 와이드 → 92편 벽(카메라가 원통 중심에 선다) ──
const WIDE: { pos: V; look: V; fov: number } = { pos: [0, 5.0, 20.5], look: [0, 6.6, -6], fov: 40 };
const WALL: { c: V; R: number; fov: number; rows: number; cols: number; y0: number } = { c: [0, 6.6, 14], R: 19.5, fov: 50, rows: 5, cols: 20, y0: 2.3 };
const WIDE_TALL: { pos: V; look: V; fov: number } = { pos: [0, 6.6, 28.5], look: [0, 9.6, -4], fov: 62 };
const WALL_TALL: { c: V; R: number; fov: number; rows: number; cols: number; y0: number } = { c: [0, 0, 4.2], R: 10, fov: 64, rows: 12, cols: 8, y0: 8.5 };

/** 92편 벽: 카메라 자리를 중심으로 한 원통(판이 모두 카메라를 보고 거리가 같다 = 판 크기가 고르다).
 *  가로: 5줄 × 20칸에서 가운데 두 칸 × 아래 네 줄을 비워 트로피 자리로(100 − 8 = 92). 세로: 트로피 위 12줄 × 8칸 */
function wallLayout(n: number, portrait: boolean, aspect: number): { slots: Slot[]; cam: V; look: V; fov: number } {
  const W = portrait ? WALL_TALL : WALL;
  const vf = THREE.MathUtils.degToRad(W.fov);
  const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const gap = portrait ? 0.04 : 0.1;
  const arc = hf * (portrait ? 0.965 : 0.93);
  const pitch = (arc * W.R) / W.cols;
  const size = pitch - gap;
  const h = size / 0.75;
  const rowH = h + gap * 1.2;
  const wallH = W.rows * rowH;
  const cy = portrait ? W.y0 + wallH / 2 : W.c[1];
  const C = new THREE.Vector3(W.c[0], cy, W.c[2]);
  const niche = (r: number, c: number) => !portrait && r < 4 && (c === W.cols / 2 - 1 || c === W.cols / 2);
  const cells: [number, number][] = [];
  for (let r = 0; r < W.rows && cells.length < n; r++) for (let c = 0; c < W.cols && cells.length < n; c++) if (!niche(r, c)) cells.push([r, c]);
  const hash = (i: number, s: number) => {
    const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const m = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const slots = cells.map(([r, c], i) => {
    const a = -arc / 2 + (arc * (c + 0.5)) / W.cols;
    const rr = W.R + (hash(i, 3) - 0.5) * 0.4;
    const p = new THREE.Vector3(C.x + Math.sin(a) * rr, W.y0 + h / 2 + r * rowH, C.z - Math.cos(a) * rr);
    m.lookAt(C, p, up);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(i, 5) - 0.5) * 0.05, (hash(i, 7) - 0.5) * 0.05, (hash(i, 9) - 0.5) * 0.03)));
    return { p, q, s: size };
  });
  return { slots, cam: C.toArray() as V, look: [C.x, C.y + (portrait ? 0 : 0.2), C.z - W.R] as V, fov: W.fov };
}

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  aspect: number;
  path: CameraPath;
  wall: ReturnType<typeof wallLayout>;
  cards: Slot[];
  flying: Slot[];
  grown: Slot[];
}
let cache: Cache | null = null;
let startPose: { pos: V; look: V; fov: number } | null = null;
let lastT = -1;

function statueCut(kit: OpeningKit, id: StatueId, t0: number, portrait: boolean): CamKey[] {
  const s = kit.statues[id]!;
  const c = CUT_SHOTS[id];
  const [p0, l0, p1, l1] = [c.p0, c.l0, c.p1, c.l1].map((v) => s.focus(v).toArray() as V);
  const fov = c.fov * (portrait ? 1.2 : 1);
  const d0 = s.focus(c.p0).distanceTo(s.focus(c.l0));
  const d1 = s.focus(c.p1).distanceTo(s.focus(c.l1));
  return [
    { t: t0, pos: p0, look: l0, fov, focus: d0, aperture: 0.0009, cut: true },
    { t: t0 + CUT_LEN, pos: p1, look: l1, fov: fov + 2, focus: d1, aperture: 0.0009, ease: EASE.drift },
  ];
}

function buildPath(kit: OpeningKit, portrait: boolean, wall: Cache['wall']): CameraPath {
  const sp = startPose!;
  const fwd = new THREE.Vector3(...sp.look).sub(new THREE.Vector3(...sp.pos)).normalize();
  const keys: CamKey[] = [
    { t: 0, pos: sp.pos, look: sp.look, fov: sp.fov, aperture: 0 },
    { t: CUTS[0], pos: new THREE.Vector3(...sp.pos).addScaledVector(fwd, 0.35).toArray() as V, look: sp.look, fov: sp.fov, aperture: 0, ease: EASE.linear },
  ];
  CUT_ORDER.forEach((id, i) => keys.push(...statueCut(kit, id, CUTS[i], portrait)));
  // 매크로 궤도: 시간을 고르게 나눈 키에 이미 이징한 각도를 넣는다(키마다 이징하면 속도가 출렁인다)
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const m = macroAt(u, portrait);
    const focus = Math.hypot(m.pos[0] - m.look[0], m.pos[1] - m.look[1], m.pos[2] - m.look[2]);
    keys.push({ t: T_MACRO + (T_WIDE - T_MACRO) * u, pos: m.pos, look: m.look, fov: portrait ? 34 : 30, focus, aperture: 0.0013, ease: EASE.linear, cut: i === 0 });
  }
  const W = portrait ? WIDE_TALL : WIDE;
  // 와이드: 아주 느린 푸시 → 92편이 켜지며 원통 중심(벽 카메라)까지
  const mid = new THREE.Vector3(...W.pos).lerp(new THREE.Vector3(...wall.cam), 0.28).toArray() as V;
  const midLook = new THREE.Vector3(...W.look).lerp(new THREE.Vector3(...wall.look), 0.25).toArray() as V;
  const hold = new THREE.Vector3(...wall.cam).add(new THREE.Vector3(0, 0, -0.35)).toArray() as V;
  keys.push(
    { t: T_WIDE, pos: W.pos, look: W.look, fov: W.fov, aperture: 0, cut: true },
    { t: T_POSTERS, pos: mid, look: midLook, fov: (W.fov + wall.fov) / 2, aperture: 0, ease: EASE.linear },
    { t: T_POSTERS + 1.6, pos: wall.cam, look: wall.look, fov: wall.fov, aperture: 0, ease: EASE.out },
    // 대진을 기다리면 이 구간에서 시계가 멈춘다(holdAt). 그 뒤 아주 느린 drift
    { t: HANDOFF + 1.0, pos: hold, look: wall.look, fov: wall.fov, aperture: 0, ease: EASE.linear },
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

function choreograph(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = run.portrait;
  const g = kit.ctx.gains;
  const aspect = kit.ctx.camera.aspect;
  // 시작(또는 처음부터 다시): 입장 대기 카메라 자리를 잡아 둔다(무대가 이 프레임에 놓은 자리)
  if (startPose === null || t < lastT - 0.5 || cache?.kit !== kit) {
    const cam = kit.ctx.camera;
    const look = new THREE.Vector3();
    cam.getWorldDirection(look);
    look.multiplyScalar(12).add(cam.position);
    startPose = { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov / (cam.aspect < 1.1 ? kit.camera.portraitFov : 1) };
    cache = null;
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (s) s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
    }
  }
  lastT = t;
  if (cache === null || cache.portrait !== portrait || Math.abs(cache.aspect - aspect) > 0.01) {
    const n = kit.posters?.count ?? 92;
    const wall = wallLayout(n, portrait, aspect);
    cache = { kit, portrait, aspect, path: buildPath(kit, portrait, wall), wall, cards: [], flying: [], grown: [] };
  }
  kit.camera.path = cache.path;
  kit.camera.portraitFov = 1;
  // 받침 금 띠는 트로피 흔들림(±20°, 무대 시계 기준)을 되돌려 늘 같은 자리에 글자가 오게 한다(트로피 회전은 확장 update 뒤에 놓여 한 프레임 늦은 값)
  if (kit.engraving) kit.engraving.rotation.y = -kit.ctx.trophy.rotation.y;

  // ── 공통 가드 ──
  g.beams = 0;
  g.wall = 0;
  g.dust = 0.12;
  g.haze = 0.3;
  kit.bloomThreshold = 1.05;
  kit.stairEdge = 0;
  kit.stepGloss = 0.15;
  kit.floorReflect = 0.1;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.burst.intensity = 0;
  kit.aura.level = 0;
  kit.macro = 0;
  kit.fill.intensity = 0;
  kit.backdrop.level = 0;
  kit.exposure = 1;
  if (kit.engraving) kit.engraving.visible = true;
  const f = kit.posters;
  if (f) f.group.visible = false;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.rimLevel = 0;
    s.keyLevel = 0;
    s.glowLevel = 0;
    statueVisible(kit, id, false);
  }

  if (t < CUTS[0]) {
    // 0–0.6: 입장 무대에서 조명만 내려간다(트로피 윤곽 림은 남는다)
    const k = smooth(0, CUTS[0], t);
    g.lights = 1 - 0.93 * k;
    g.halo = 1 - 0.7 * k;
    g.wall = 1 - k;
    g.beams = 1 - k;
    kit.floorReflect = 1 - 0.9 * k;
    kit.stairEdge = 1 - k;
    kit.stepGloss = 1 - 0.85 * k;
    kit.bloomThreshold = null;
    return;
  }

  if (t < T_MACRO) {
    // 석상 컷: 지금 석상만, 그 색 하나의 림. 정면 키는 빠지며 실루엣으로 끝난다
    const i = Math.min(CUT_ORDER.length - 1, Math.floor((t - CUTS[0]) / CUT_LEN));
    const id = CUT_ORDER[i];
    const s = kit.statues[id];
    const u = (t - CUTS[i]) / CUT_LEN;
    const c = CUT_SHOTS[id];
    g.lights = 0.04;
    g.halo = 0;
    kit.exposure = 0.72;
    kit.fill.intensity = 0.12;
    kit.floorReflect = 0;
    if (s) {
      statueVisible(kit, id, true);
      s.rimLevel = c.rim * (0.75 + 0.25 * smooth(0, 0.5, u));
      s.keyLevel = c.key0 + (c.key1 - c.key0) * smooth(0.1, 0.9, u);
      s.glowLevel = 0.05 * (s.def.glowGain ?? 1);
      // 뒤 하늘: 아주 옅게 그 석상 색으로(WCS: 석상마다 다른 색 공간)
      kit.backdrop.level = 0.4;
      kit.backdrop.low.set(s.def.rim).multiplyScalar(0.35).lerp(new THREE.Color(0x14101c), 0.5);
      kit.backdrop.high.set(0x07090d);
    }
    return;
  }

  if (t < T_WIDE) {
    // 트로피 매크로: 무대 조명은 거의 끄고 카메라 왼쪽 뒤 좁은 키 + 긴 라이트 카드 반사. 키는 카메라를 따라 돈다
    kit.macro = 1;
    g.lights = 0.025;
    g.halo = 0;
    kit.floorReflect = 0;
    kit.exposure = 0.6;
    const m = macroAt((t - T_MACRO) / (T_WIDE - T_MACRO), portrait);
    const ka = m.th + M_LOOK_BACK - 1.2;
    kit.macroKey.position.set(Math.sin(ka) * 3.1, 3.05, Math.cos(ka) * 3.1);
    // 키 원뿔을 띠 위로 좁게(받침 아래 검은 금속에 세로 흰 하이라이트 막대가 생겼다)
    kit.macroKey.angle = 0.1;
    kit.macroKey.distance = 4.5; // 띠 너머 단에 맺힌 점 하이라이트(c7)
    kit.macroKey.target.position.set(m.look[0], m.look[1] + 0.12, m.look[2]);
    kit.macroKey.target.updateMatrixWorld();
    return;
  }

  // ── 모두 모인 와이드: 어둠 속 트로피 실루엣 → 뒤에서 역광 → 안쪽부터 석상 윤곽 ──
  const w = t - T_WIDE;
  const post = smooth(T_POSTERS, T_POSTERS + 0.9, t); // 92편이 켜지며 석상·역광이 물러난다
  const open = smooth(0.45, 1.6, w); // 무대가 와이드 밝기로
  g.lights = (portrait ? 0.24 : 0.34) * open * (1 - 0.55 * post);
  g.halo = (0.25 + 0.75 * smooth(0.05, 0.4, w) - 0.45 * smooth(0.6, 1.6, w)) * (1 - 0.6 * post);
  kit.exposure = 1.25;
  kit.stepGloss = 1; // 와이드는 무대 환경(트로피 금 반사)을 되살린다
  kit.floorReflect = 0;
  kit.fill.intensity = 0.3 * open * (1 - post);
  kit.backdrop.level = (0.3 + 0.3 * smooth(0.1, 0.6, w)) * (1 - 0.7 * post);
  kit.backdrop.low.set(0x2a1d33);
  kit.backdrop.high.set(0x0b141c);
  // 역광 한 방: 트로피 뒤 아래에서 트로피 등으로(바닥은 비추지 않게 거리 감쇠), 빛 안개가 함께 오른다
  const burstK = smooth(0.0, 0.3, w) * (1 - 0.6 * smooth(0.5, 1.8, w)) * (1 - post);
  kit.burst.position.set(0, portrait ? 8.5 : 7.6, -8.5);
  kit.burst.target.position.set(0, portrait ? 7 : 6.2, 0);
  kit.burst.target.updateMatrixWorld();
  kit.burst.distance = 13;
  kit.burst.intensity = 1100 * burstK;
  kit.aura.level = 0.62 * burstK + 0.07 * open * (1 - post);
  kit.aura.color.set(0xffb06a);
  kit.aura.pos.set(0, portrait ? 8.2 : 6.8, -2.2); // 단 뒤 모서리에 아래가 잘리지 않게 위로(c2)
  kit.aura.size = portrait ? [10, 14] : [17, 12];
  // 떠 있는 돌 파편: 역광에 걸려 깊이를 만든다(벽이 켜지면 판 앞을 가리므로 숨긴다)
  if (kit.debris) kit.debris.mesh.visible = t < T_POSTERS + 0.2;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    const sweep = smooth(SWEEP[id], SWEEP[id] + 0.45, w);
    statueVisible(kit, id, post < 0.999);
    s.rimLevel = WIDE_RIM[id] * sweep * (1 + 0.5 * (1 - smooth(SWEEP[id] + 0.3, SWEEP[id] + 1.2, w))) * (1 - post);
    s.keyLevel = 0.2 * open * (1 - post);
    s.glowLevel = 0.045 * (s.def.glowGain ?? 1) * sweep * (1 - post);
  }

  if (!f || t < T_POSTERS - 0.1) return;
  // 92편: 트로피 자리에서 물결로 켜지고, 판은 모두 벽 카메라를 본다(카메라 가까이 둔 점광이라 양 끝·아랫줄도 고르다)
  f.group.visible = true;
  const lay = cache.wall.slots;
  const C = cache.wall.cam;
  posterWave(f, t, { t0: T_POSTERS, origin: new THREE.Vector3(0, portrait ? C[1] - 3 : 4.5, portrait ? -5 : -5), speed: 14, rise: 0.4, peak: 0.3, base: 0, slots: lay });
  f.uniforms.level.value = 1.12;
  f.uniforms.sat.value = 0.88;
  f.uniforms.keyMix.value = 0.45;
  f.uniforms.keyPos.value.set(C[0], C[1] + 1.2, C[2]);
  f.uniforms.keyRange.value = 40;
  // 판은 켜지는 순간 제자리에서 자란다(꺼진 판이 먼저 보이면 검은 상자 격자로 읽혔다, sd1 14.5초)
  if (cache.grown.length === 0) cache.grown = lay.map((sl) => ({ p: sl.p, q: sl.q, s: sl.s }));
  for (let i = 0; i < f.count; i++) {
    const k = Math.min(1, f.lit[i] * 1.6);
    cache.grown[i].s = lay[i].s * (0.55 + 0.45 * k * k * (3 - 2 * k)) * (k > 0.001 ? 1 : 0);
  }
  const pair = run.pair;
  if (!pair || t < T_PAIR) {
    f.blend(lay, cache.grown, 1);
    return;
  }
  // 첫 판 두 장: 제 시선 방향 그대로 카메라 쪽으로 다가온 뒤(트로피와 화면에서 겹치지 않으니 트로피를 뚫지 않는다) 카드 자리로 옆걸음
  const pairK = smooth(T_PAIR, HANDOFF - 0.1, t);
  const smp = cache.path.sample(t);
  tmpCam.aspect = aspect;
  tmpCam.fov = smp.fov;
  tmpCam.near = 0.1;
  tmpCam.far = 200;
  tmpCam.position.copy(smp.pos);
  tmpCam.lookAt(smp.look);
  tmpCam.updateMatrixWorld();
  tmpCam.updateProjectionMatrix();
  const to = lay.slice();
  if (run.cards) {
    if (cache.cards.length === 0) {
      cache.cards = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
      cache.flying = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
    }
    const u = Math.min(Math.max((t - T_PAIR) / (HANDOFF - 0.1 - T_PAIR), 0), 1);
    const kd = EASE.out(u); // 거리: 빨리 다가와서
    const kl = smooth(0.3, 1, u); // 방향: 나중에 카드 자리로
    run.cards.forEach((r, j) => {
      const card = cardSlot(tmpCam, r, 3, cache!.cards[j]);
      const src = lay[pair[j]];
      dA.copy(src.p).sub(tmpCam.position);
      const d0 = dA.length();
      dA.normalize();
      dB.copy(card.p).sub(tmpCam.position);
      const d1 = dB.length();
      dB.normalize();
      const fl = cache!.flying[j];
      fl.p.copy(dA.lerp(dB, kl).normalize()).multiplyScalar(d0 + (d1 - d0) * kd).add(tmpCam.position);
      fl.q.slerpQuaternions(src.q, card.q, smooth(0.15, 0.9, u));
      fl.s = src.s + (card.s - src.s) * smooth(0.05, 0.95, u);
      to[pair[j]] = fl;
    });
    f.blend(lay, to, 1);
  } else f.blend(lay, lay, 1);
  for (let i = 0; i < f.count; i++) f.lit[i] *= 1 - 0.7 * pairK;
  for (const j of pair) f.lit[j] = 1 + 0.25 * pairK;
  f.uniforms.sat.value = 0.88 + 0.12 * pairK;
}

export const O4_03: Opening = {
  id: 'O4-03',
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE_WIDE),
  length: HANDOFF + 0.6,
  handoffAt: HANDOFF,
  holdAt: T_PAIR - 0.4,
  mountAt: T_PAIR - 1.0,
  // 비트마다 재질 상태(보이는 메시·파편·빛 안개·투명 바닥)가 달라 셰이더를 미리 컴파일한다
  warmTimes: [0.05, 0.7, 2.7, 4.7, 6.7, 9.5, 12.45, 13.6, 15.2, 18.0],
  choreograph,
};
