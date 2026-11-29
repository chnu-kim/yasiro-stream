// O4-03 "WCS 문법: 석상마다 한 컷 → 트로피 → 모두 모임"(16초). 설계: research4/synthesis.md O4-03 절.
//   0–0.6   무대 조명이 0.05로 내려간다(암전 아님, 트로피 윤곽은 남는다). 카메라는 입장 대기 자리에서 조금 다가간다
//   0.6–6.6 석상 여섯 × 1컷(1.0초씩). 금 소품 근접에서 시작해 왼→오로 미끄러지며 낮은 림 실루엣으로 빠진다. 컷마다 그 석상 색 하나의 림
//   6.6–9.6 트로피 '2026' 각인 띠 매크로 drift(가장 긴 컷, 같은 왼→오)
//   9.6–10.2 비틀린 기둥을 아래에서 위로 틸트
//   10.2    트로피 뒤 역광 한 번과 함께 모두 모인 와이드로 컷 → 12.8까지 느린 푸시
//   12.8–14.8 석상 반원 뒤 원통 92편에 물결, 2초 동안 모두 보임
//   14.8–16 첫 판 두 장이 카드 자리로 온다 → 16.0 DOM 카드와 겹치고 캔버스가 걷힌다
// 품질 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 석상 비트 노출 0.72, 림은 석상마다 한 색(+따뜻한 흰빛 섞은 둘째 림),
// 화면 안 광원·흰 섬광·2D 오버레이 없음, 전경 파편 없음. 석상은 그룹이 아니라 메시만 숨긴다(광원 개수가 바뀌면 재컴파일).
import * as THREE from 'three';
import { CameraPath, EASE, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId } from '../stage/opening';
import { cardSlot } from './handoff';
import type { Opening, OpeningRun } from './registry';

type V = [number, number, number];

export const CUTS = [0.6, 1.6, 2.6, 3.6, 4.6, 5.6, 6.6];
const T_MACRO1 = 6.6;
const T_MACRO2 = 9.6;
const T_WIDE = 10.2;
const T_POSTERS = 12.8;
const T_PAIR = 14.8;
const HANDOFF = 16.0;

/** 매크로 1: 받침 '2026' 띠를 비스듬히. 키트 MACRO1에서 띠 오른쪽으로 0.15rad 돌려 왼쪽 초점 밖 반사를 피한다(synthesis §1) */
const rotY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const M1_ROT = -0.15;
const MACRO1: CamKey & { pos: V; look: V } = { t: 0, pos: rotY([1.42, 1.9, 1.76], M1_ROT), look: rotY([0.5, 1.75, 1.08], M1_ROT), fov: 30, focus: 1.12, aperture: 0.0012 };
const MACRO1_END: { pos: V; look: V } = { pos: rotY([1.7, 1.93, 1.3], M1_ROT), look: rotY([0.8, 1.75, 0.84], M1_ROT) };
/** 매크로 2: 비틀린 기둥을 아래에서, 위로 틸트 */
const MACRO2: CamKey & { pos: V } = { t: 0, pos: [1.3, 3.0, 1.45], look: [0, 4.1, 0], fov: 38, focus: 1.6, aperture: 0.0014 };
const MACRO2_END: { pos: V; look: V } = { pos: [1.22, 3.15, 1.5], look: [0, 6.0, 0] };
/** 모두 모인 와이드(가로·세로) → 92편 원통 정면으로 계속 밀고 들어간다.
 *  설계의 R18 원통(석상 반원 뒤)은 석상 넷이 판 23장을 가렸고 판 짧은 변이 30px였다(a1 검사). 그래서 92편은 키트 reveal(트로피를 감싼 R10 원통,
 *  뒤 석상 앞)에 켜고, 와이드 푸시를 그 정면 자리까지 잇는다. 뒤 석상은 판이 켜지며 벽 뒤로 물러난다 */
const WIDE: { pos: V; look: V; fov: number } = { pos: [0, 4.4, 20.5], look: [0, 6.0, -4], fov: 52 };
const WIDE_MID: V = [0, 4.75, 17.2];
const REVEAL: { pos: V; look: V; fov: number } = { pos: [0, 5.75, 13.9], look: [0, 4.95, -4], fov: 50 };
const REVEAL_HOLD: V = [0, 5.8, 13.3];
const WIDE_TALL: { pos: V; look: V; fov: number } = { pos: [0, 6.6, 28.5], look: [0, 9.4, -4], fov: 62 };
const WIDE_TALL_MID: V = [0, 7.2, 22];
const REVEAL_TALL: { pos: V; look: V; fov: number } = { pos: [0, 9.0, 9.4], look: [0, 9.0, -6], fov: 66 };
const REVEAL_TALL_HOLD: V = [0, 9.1, 8.8];

/** 92편 원통: 키트 reveal(가로) / revealTall(세로) */
export function posterLayout(kit: OpeningKit, portrait: boolean): Slot[] {
  return portrait ? kit.layouts.revealTall : kit.layouts.reveal;
}

/** 석상별 컷 손질(a1): 스티브는 평평한 면이 많아 림이 약해 컷 끝이 검게 꺼졌다, 이브 칼·해병 바이저는 금 면이 키·림을 받아 빛 막대처럼 날았다 */
const CUT_TRIM: Record<StatueId, { rim: number; key: number }> = {
  illaoi: { rim: 0.65, key: 1 },
  spelunky: { rim: 1, key: 1 },
  magnus: { rim: 0.75, key: 1.1 },
  steve: { rim: 2.6, key: 1.6 },
  eve: { rim: 0.7, key: 0.9 },
  marine: { rim: 0.8, key: 0.22 },
};
/** 와이드 림(일라오이 땋은 머리가 청록 네온으로 읽혔다) */
/** 와이드 림(probe: 일라오이 땋은 머리는 뒤를 향한 면이라 자기 림을 0.3만 받아도 청록 네온이 됐다 → 0.05. 스티브는 0.2(앞을 향한 림이 옆에 번짐). d4: 스티브 림을 키웠더니 초록 빛이 옆 일라오이 땋은 머리에 번져 청록 네온이 됐다) */
const WIDE_RIM: Record<StatueId, number> = { illaoi: 0.05, spelunky: 0.85, magnus: 0.9, steve: 0.2, eve: 0.6, marine: 0.75 };

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  path: CameraPath;
  layout: Slot[];
  cards: Slot[];
  cardsFor: OpeningRun['cards'];
}
let cache: Cache | null = null;
let startPose: { pos: V; look: V; fov: number } | null = null;
let lastT = -1;

/** 석상 근접 한 컷: 금 소품에서 시작해 카메라 기준 오른쪽으로 미끄러지며 낮아지고 조금 물러난다 */
/** 석상 로컬 구도로 직접 정한 컷(a2): 이브 칼날은 얇은 SDF 면이라 림을 받으면 지글지글한 번개 모양으로 빛났다.
 *  컷을 머리·포니테일 실루엣으로 옮긴다(컷 끝 프레임에서 가장 잘 읽혔다) */
const CUSTOM_CUT: Partial<Record<StatueId, { p0: V; l0: V; p1: V; l1: V }>> = {
  eve: { p0: [1.15, 3.2, 1.55], l0: [0.05, 3.85, -0.2], p1: [1.75, 2.75, 1.25], l1: [-0.15, 3.6, -0.35] },
};

function statueCut(kit: OpeningKit, id: StatueId, t0: number, portrait: boolean): CamKey[] {
  const s = kit.statues[id]!;
  const custom = CUSTOM_CUT[id];
  if (custom) {
    const [p0, l0, p1, l1] = [custom.p0, custom.l0, custom.p1, custom.l1].map((v) => s.focus(v).toArray() as V);
    const fov = portrait ? 36 : 32;
    const d0 = s.focus(custom.p0).distanceTo(s.focus(custom.l0));
    return [
      { t: t0, pos: p0, look: l0, fov, focus: d0, aperture: 0.0009, cut: true },
      { t: t0 + 1.0, pos: p1, look: l1, fov: fov + 2, focus: d0 + 0.5, aperture: 0.0009, ease: EASE.drift },
    ];
  }
  const sh = s.shot('face');
  const prop = s.focus('prop');
  const face = s.focus('face');
  const dir = sh.look.clone().sub(sh.pos);
  const dist = dir.length();
  dir.normalize();
  // 시작: face 구도를 0.3m 당긴 자리, 소품을 본다
  const p0 = sh.pos.clone().addScaledVector(dir, 0.3);
  const l0 = sh.look.clone().lerp(prop, 0.5);
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const k = (s.group.scale.x || 1) * 1.1;
  const p1 = p0.clone().addScaledVector(right, 0.6 * k).addScaledVector(dir, -0.45 * k).add(new THREE.Vector3(0, -0.28 * k, 0));
  const l1 = sh.look.clone().lerp(face, 0.55).addScaledVector(right, 0.25 * k);
  const fov = portrait ? 36 : 32;
  const aperture = 0.0009;
  return [
    { t: t0, pos: p0.toArray() as V, look: l0.toArray() as V, fov, focus: dist - 0.3, aperture, cut: true },
    { t: t0 + 1.0, pos: p1.toArray() as V, look: l1.toArray() as V, fov: fov + 2, focus: dist + 0.3, aperture, ease: EASE.drift },
  ];
}

function buildPath(kit: OpeningKit, portrait: boolean): CameraPath {
  const sp = startPose!;
  const fwd = new THREE.Vector3(...sp.look).sub(new THREE.Vector3(...sp.pos)).normalize();
  const keys: CamKey[] = [
    { t: 0, pos: sp.pos, look: sp.look, fov: sp.fov, aperture: 0 },
    { t: CUTS[0], pos: new THREE.Vector3(...sp.pos).addScaledVector(fwd, 0.35).toArray() as V, look: sp.look, fov: sp.fov, aperture: 0, ease: EASE.linear },
  ];
  STATUE_ORDER.forEach((id, i) => keys.push(...statueCut(kit, id, CUTS[i], portrait)));
  keys.push(
    { ...MACRO1, t: T_MACRO1, cut: true },
    { ...MACRO1, t: T_MACRO2, pos: MACRO1_END.pos, look: MACRO1_END.look, ease: EASE.drift },
    { ...MACRO2, t: T_MACRO2, cut: true },
    { ...MACRO2, t: T_WIDE, pos: MACRO2_END.pos, look: MACRO2_END.look, ease: EASE.inOut },
  );
  const W = portrait ? WIDE_TALL : WIDE;
  const mid = portrait ? WIDE_TALL_MID : WIDE_MID;
  const R = portrait ? REVEAL_TALL : REVEAL;
  const hold = portrait ? REVEAL_TALL_HOLD : REVEAL_HOLD;
  keys.push(
    { t: T_WIDE, pos: W.pos, look: W.look, fov: W.fov, aperture: 0, cut: true },
    { t: T_POSTERS, pos: mid, look: W.look, fov: W.fov, aperture: 0, ease: EASE.linear },
    { t: T_PAIR, pos: R.pos, look: R.look, fov: R.fov, aperture: 0, ease: EASE.out },
    // 대진을 기다리면 이 구간에서 시계가 멈춘다(holdAt). 그 뒤 아주 느린 drift
    { t: HANDOFF + 1.0, pos: hold, look: R.look, fov: R.fov, aperture: 0, ease: EASE.linear },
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

function choreograph(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = run.portrait;
  const g = kit.ctx.gains;
  // 시작(또는 처음부터 다시): 입장 대기 카메라 자리를 잡아 둔다(무대가 이 프레임에 놓은 자리)
  if (startPose === null || t < lastT - 0.5 || cache?.kit !== kit) {
    const cam = kit.ctx.camera;
    const look = new THREE.Vector3();
    cam.getWorldDirection(look);
    look.multiplyScalar(12).add(cam.position);
    startPose = { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov / (cam.aspect < 1.1 ? kit.camera.portraitFov : 1) };
    cache = null;
    // 림 색 하나(둘째 림은 같은 색 + 따뜻한 흰빛 0.4, synthesis §1)
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (s) s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
    }
  }
  lastT = t;
  if (cache === null || cache.portrait !== portrait) {
    cache = { kit, portrait, path: buildPath(kit, portrait), layout: kit.posters ? posterLayout(kit, portrait) : [], cards: [], cardsFor: null };
  }
  kit.camera.path = cache.path;
  // 세로 화각 배율: 와이드·92편 구도는 세로 전용(WIDE_TALL·REVEAL_TALL)이라 1, 석상 근접은 1.25, 매크로는 1.9(m1: 1.6을 다 걸어 와이드가 99°로 멀어졌다)
  kit.camera.portraitFov = portrait ? (t >= CUTS[0] && t < T_MACRO1 ? 1.25 : 1) : 1;

  // ── 공통 가드 ──
  g.beams = 0;
  g.wall = 0;
  g.dust = 0.15;
  g.haze = 0.3;
  kit.bloomThreshold = 1.05;
  kit.stairEdge = 0;
  kit.floorReflect = 0.15;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.burst.intensity = 0;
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
    kit.floorReflect = 1 - 0.85 * k;
    kit.stairEdge = 1 - k;
    kit.bloomThreshold = null;
    return;
  }

  if (t < T_MACRO1) {
    // 석상 컷: 지금 석상만, 그 색 하나의 림. 정면 키는 0.5 → 0.12로 빠지며 실루엣으로 끝난다
    const i = Math.min(5, Math.floor(t - CUTS[0]));
    const id = STATUE_ORDER[i];
    const s = kit.statues[id];
    const u = t - CUTS[i];
    g.lights = 0.05;
    g.halo = 0;
    kit.exposure = 0.72;
    kit.fill.intensity = 0.25;
    if (s) {
      statueVisible(kit, id, true);
      const trim = CUT_TRIM[id];
      s.rimLevel = trim.rim;
      s.keyLevel = (0.5 + (0.12 - 0.5) * smooth(0.1, 0.95, u)) * trim.key;
      s.glowLevel = 0.06 * (s.def.glowGain ?? 1);
      // 뒤 하늘: 아주 옅게 그 석상 색으로(WCS: 석상마다 다른 색 공간)
      kit.backdrop.level = 0.4;
      kit.backdrop.low.set(s.def.rim).multiplyScalar(0.35).lerp(new THREE.Color(0x14101c), 0.5);
      kit.backdrop.high.set(0x07090d);
    }
    return;
  }

  if (t < T_WIDE) {
    // 트로피 매크로: 무대 조명은 거의 끄고 옆 뒤 좁은 키 + 긴 라이트 카드 반사
    kit.macro = 1;
    g.lights = 0.03;
    g.halo = 0;
    // 노출: 어두운 석상 컷(t10 0.1)에서 금 띠 정면(t10 0.88)으로 하드 컷하면 섬광처럼 튀었다(d4). 띠는 0.62, 기둥은 0.85
    kit.exposure = t < T_MACRO2 ? 0.62 : 0.85;
    if (portrait) kit.camera.portraitFov = 1.9;
    const m1 = t < T_MACRO2;
    kit.macroKey.position.set(...(m1 ? rotY([-1.53, 3.16, 2.68], M1_ROT) : ([1.4, 13.5, -7.5] as V)));
    kit.macroKey.target.position.set(...(m1 ? rotY([0.5, 1.76, 1.08], M1_ROT) : ([0, 5.4, 0] as V)));
    kit.macroKey.target.updateMatrixWorld();
    return;
  }

  // ── 모두 모인 와이드 ──
  const w = t - T_WIDE;
  // 세로 화면은 트로피 아래 바닥 빛 웅덩이가 화면 아래를 하얗게 채웠다(m1)
  g.lights = portrait ? 0.26 : 0.38;
  g.halo = 0.55;
  kit.floorReflect = 0.05;
  kit.fill.intensity = 0.35;
  kit.backdrop.level = 0.55;
  kit.backdrop.low.set(0x2a1d3d);
  kit.backdrop.high.set(0x0d1a24);
  // 역광 한 번: 트로피 뒤 위에서 600 → 250
  kit.burst.position.set(0, 10, -10);
  kit.burst.target.position.set(0, 6, 0);
  kit.burst.target.updateMatrixWorld();
  kit.burst.intensity = 600 - 350 * smooth(0.2, 1.6, w);
  // 거리 감쇠: 단 앞 바닥에 밝은 띠가 생겼다(a2)
  kit.burst.distance = 17;
  const pairK = smooth(T_PAIR, HANDOFF - 0.1, t);
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    statueVisible(kit, id, true);
    s.rimLevel = WIDE_RIM[id] * (1 - 0.45 * pairK);
    s.keyLevel = 0.16;
    s.glowLevel = 0.05 * (s.def.glowGain ?? 1);
  }

  if (!f || t < T_POSTERS - 0.2) return;
  // 92편: 물결로 켜지고 트로피 앞 점광으로 비춘다
  f.group.visible = true;
  const lay = cache.layout;
  posterWave(f, t, { t0: T_POSTERS, origin: new THREE.Vector3(0, portrait ? 9 : 4, -12), speed: 11, rise: 0.45, peak: 0.35, base: 0, slots: lay });
  f.uniforms.level.value = 1.2;
  f.uniforms.sat.value = 0.85;
  f.uniforms.keyMix.value = 1;
  f.uniforms.keyPos.value.set(0, portrait ? 9 : 6.2, 2.5);
  f.uniforms.keyRange.value = portrait ? 9 : 10.5;
  const pair = run.pair;
  if (!pair || t < T_PAIR) {
    f.blend(lay, lay, 1);
    return;
  }
  // 첫 판 두 장: 원통 자리 → 카드 자리(지금 카메라 앞 3m)
  const smp = cache.path.sample(t);
  tmpCam.aspect = kit.ctx.camera.aspect;
  tmpCam.fov = smp.fov * (portrait ? kit.camera.portraitFov : 1);
  tmpCam.near = 0.1;
  tmpCam.far = 200;
  tmpCam.position.copy(smp.pos);
  tmpCam.lookAt(smp.look);
  tmpCam.updateMatrixWorld();
  tmpCam.updateProjectionMatrix();
  const to = lay.slice();
  if (run.cards) {
    if (cache.cards.length === 0) cache.cards = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
    run.cards.forEach((r, j) => {
      cardSlot(tmpCam, r, 3, cache!.cards[j]);
      to[pair[j]] = cache!.cards[j];
    });
  }
  f.blend(lay, to, pairK);
  for (let i = 0; i < f.count; i++) f.lit[i] *= 1 - 0.7 * pairK;
  for (const j of pair) f.lit[j] = 1 + 0.25 * pairK;
  f.uniforms.sat.value = 0.85 + 0.15 * pairK;
}

export const O4_03: Opening = {
  id: 'O4-03',
  // 가로: 앞 두 석상을 바깥으로(92편 원통 양 끝을 가렸다, a2 검사 가림 3~4장)
  placement: (portrait) => (portrait ? undefined : { illaoi: { pos: [-10.2, -0.4, 6.4], scale: 2.0, plinth: 1.6 }, marine: { pos: [11.2, 0.4, 4.2], scale: 1.95, plinth: 1.9 } }),
  length: HANDOFF + 0.6,
  handoffAt: HANDOFF,
  holdAt: T_PAIR - 0.4,
  mountAt: T_PAIR - 1.0,
  choreograph,
};
