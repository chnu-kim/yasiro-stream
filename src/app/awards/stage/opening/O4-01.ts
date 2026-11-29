// 오프닝 O4-01 보수안: 지금 출발에 세 가지만 끼움 + 석상 앞 낮은 팬 (약 13초, 근거 research4/synthesis.md O4-01).
// 0.0–1.35 지금 출발처럼 트로피로 날아든다(암전 없이) → 1.35–4.2 받침 '2026' 띠 매크로 미끄러짐 → 4.2–6.0 비틀린 기둥을 돌며 오른다
// → 6.0–7.0 물러나며 낮게 왼쪽으로 → 7.0–10.2 석상 앞을 왼쪽→오른쪽으로 낮게 지나간다(지나가는 석상마다 제 색 림이 켜진다)
// → 10.2–11.4 크레인업하며 와이드로, 뒤 원통 92편이 물결로 켜진다 → 11.4–13.0 와이드 drift, 12.0부터 첫 판 두 장이 카드 자리로 → 13.0 이음.
// 세로 화면(모바일)은 같은 순서를 세로로: 매크로 → 석상 탑을 아래→위로 오르는 틸트 → 와이드(92편은 석상 위 높은 띠).
// 공통 가드(synthesis §1): 빛줄기·벽 0, bloom 임계 1.05, 석상 비트 노출 −0.5EV, 림 색 하나(둘째 림은 따뜻한 흰색 쪽으로 0.4),
// 전경 파편 끔, 와이드 바닥 반사 0.15, 흰 섬광·역광 burst 없음, 2D 오버레이 없음, 휘도는 매크로 뒤 오르기만.
import * as THREE from 'three';
import { HermitePath, type HKey } from './hermite';
import { layoutCylinder, STATUE_ORDER, type OpeningKit, type Slot, type StatueId, type StatuePlacement } from './index';

type V = [number, number, number];

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(없으면 이음 없이 페이드) */
  pair: [number, number] | null;
  /** DOM 카드 그림 자리를 이음 시점 카메라 앞 월드 자리로 바꾼 것 */
  cards: [Slot, Slot] | null;
}

export interface Opening {
  id: string;
  /** 첫 판 카드가 나타나는 시각(초) */
  handoffAt: number;
  /** 고를 수 있게 되는 시각 */
  pickableAt: number;
  placement(portrait: boolean): Partial<Record<StatueId, StatuePlacement>>;
  /** kit.ready 뒤 한 번: 배치·림 색 */
  setup(kit: OpeningKit): void;
  /** 입장 동안: 입장 장면 그대로(석상·판 숨김, 무대 값) */
  idle(kit: OpeningKit): void;
  choreograph(t: number, kit: OpeningKit, run: OpeningRun): void;
  /** 이음 시각 카메라(카드 자리 역투영용) */
  handoffCamera(kit: OpeningKit): { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** 92편이 모두 보이는 시각 창(검사용) */
  allPostersWindow: [number, number];
}

const HANDOFF = 13.0;
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rotY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// ── 가로(데스크톱) ──
/** 매크로 1(키트 MACRO1을 띠 오른쪽으로 0.15rad: 초점 밖 회색 기둥 반사를 피한다, 가드 '매크로') */
const ROT = 0.15;
const M1: V = rotY([1.42, 1.9, 1.76], ROT);
const M1_LOOK: V = rotY([0.5, 1.75, 1.08], ROT);
const M1_END: V = rotY([1.66, 1.93, 1.36], ROT);
const M1_END_LOOK: V = rotY([0.78, 1.75, 0.86], ROT);

/** 석상 반원(같은 높이 바위, 왼쪽 앞 일라오이가 전경). 팬 경로(z 12.5)에서 9m 이상 */
const PLACE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-13.2, 0.35, 2.6], scale: 1.7, plinth: 1.3 },
  steve: { pos: [-11.6, 0.35, -5.2], scale: 1.45, plinth: 1.3 },
  magnus: { pos: [-5.9, 0.35, -10.2], scale: 1.95, plinth: 1.3 },
  eve: { pos: [5.9, 0.35, -10.2], scale: 1.9, plinth: 1.3 },
  spelunky: { pos: [11.6, 0.35, -5.2], scale: 1.75, plinth: 1.3 },
  marine: { pos: [13.2, 0.35, 2.6], scale: 1.95, plinth: 1.3 },
};
/** 팬: 카메라 높이 2.0, 왼쪽 → 오른쪽 */
const PAN0: V = [-12.4, 2.0, 12.6];
const PAN1: V = [8.6, 2.1, 12.8];
const PAN_T0 = 7.0;
const PAN_T1 = 10.2;
/** 석상마다 화면 가운데를 지나는 시각(림이 켜지는 기준) */
const PASS_AT = STATUE_ORDER.map((_, i) => 7.4 + i * 0.52);
/** 와이드: 트로피·석상 반원·위 92편 */
const WIDE: V = [0, 6.1, 23.8];
const WIDE_LOOK: V = [0, 10.45, -8];
const WIDE_FOV = 42.5;
const WIDE_END: V = [0, 6.0, 23.3];
const WIDE_END_LOOK: V = [0, 10.4, -8];
const CYL = { radius: 17, rows: 5, arc: 2.4, size: 1.98, y0: 11.4, eye: 6.5, lean: 0.25, depth: 0.45, tilt: 0.05 };

// ── 세로(모바일) ──
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-3.8, 0.3, 7.2], scale: 1.35, plinth: 1.1 },
  marine: { pos: [4.0, 0.3, 6.0], scale: 1.4, plinth: 1.1 },
  steve: { pos: [-4.6, 3.0, -3.0], scale: 1.25, plinth: 1.4 },
  spelunky: { pos: [4.7, 3.3, -3.8], scale: 1.3, plinth: 1.4 },
  magnus: { pos: [-3.7, 6.4, -9.4], scale: 1.4, plinth: 1.6 },
  eve: { pos: [3.8, 6.8, -10.0], scale: 1.45, plinth: 1.6 },
};
const TALL_ORDER: StatueId[] = ['illaoi', 'marine', 'steve', 'spelunky', 'magnus', 'eve'];
const WIDE_TALL: V = [0, 13, 36];
const WIDE_TALL_LOOK: V = [0, 16, -6];
const WIDE_TALL_FOV = 52;
/** 세로 92편: 석상 탑 위 8줄 × 12 */
const CYL_TALL = { radius: 15.5, rows: 8, arc: 1.5, size: 1.9, y0: 15.4, eye: 13, lean: 0.3, depth: 0.3, tilt: 0.04 };

let cache: { kit: OpeningKit; portrait: boolean; path: HermitePath; wall: Slot[] } | null = null;

/** 이 판의 카메라·포스터 배치(kit마다 한 번) */
function plan(kit: OpeningKit) {
  if (cache?.kit === kit && cache.portrait === kit.portrait) return cache;
  const portrait = kit.portrait;
  const n = kit.posters?.count ?? 92;
  const wall = portrait
    ? layoutCylinder(n, { ...CYL_TALL, center: new THREE.Vector3(0, 0, -3) })
    : layoutCylinder(n, { ...CYL, center: new THREE.Vector3(0, 0, -2) });
  const path = new HermitePath(portrait ? tallKeys(kit) : wideKeys(kit));
  cache = { kit, portrait, path, wall };
  return cache;
}

/** 입장 카메라(시작하기 순간 자리) */
let entry: { pos: V; look: V; fov: number } | null = null;

function entryKey(kit: OpeningKit) {
  if (entry) return entry;
  const cam = kit.ctx.camera;
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  const look = cam.position.clone().addScaledVector(dir, cam.position.length());
  return { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov };
}

function wideKeys(kit: OpeningKit): HKey[] {
  const e = entryKey(kit);
  const keys: HKey[] = [];
  const drift = new THREE.Vector3(...M1_END).sub(new THREE.Vector3(...M1)).divideScalar(4.2 - 1.35);
  const driftL = new THREE.Vector3(...M1_END_LOOK).sub(new THREE.Vector3(...M1_LOOK)).divideScalar(4.2 - 1.35);
  keys.push({ t: 0, pos: e.pos, look: e.look, fov: e.fov, aperture: 0 });
  // 지금 출발처럼 날아들어 띠 앞에 '도착'(끝 속도 = 미끄러짐 속도라 멈추지 않고 이어진다)
  keys.push({ t: 1.35, pos: M1, look: M1_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  // 기둥을 돌며 오른다(아래에서 올려다보며): 띠 끝 → 비틀린 기둥 → 꿀붕이 얼굴 아래. 반사띠가 결을 따라 흐른다
  const a0 = Math.atan2(M1_END[0], M1_END[2]);
  const climb: { t: number; da: number; r: number; y: number; look: V; fov: number }[] = [
    { t: 5.0, da: -22, r: 1.95, y: 2.75, look: [0, 4.7, 0], fov: 36 },
    { t: 6.0, da: -50, r: 2.35, y: 3.55, look: [0, 6.55, 0], fov: 38 },
  ];
  for (const c of climb) {
    const a = a0 + THREE.MathUtils.degToRad(c.da);
    keys.push({ t: c.t, pos: [Math.sin(a) * c.r, c.y, Math.cos(a) * c.r], look: c.look, fov: c.fov, aperture: c.t < 5.5 ? 0.0012 : 0.0008 });
  }
  keys.splice(2, 0, { t: 4.2, pos: M1_END, look: M1_END_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  // 팬: 지나가는 석상을 차례로 본다(바라볼 점 = 석상 윗몸 가중 평균). 0.2초 간격 키
  const ids = STATUE_ORDER;
  const focusOf = ids.map((id) => {
    const s = kit.statues[id]!;
    const f = s.focus('face');
    // 석상 높이의 3/5쯤(머리·소품 사이)
    const top = s.plinthTop + s.def.height * (s.mesh?.scale.x ?? 1) * 0.62;
    return new THREE.Vector3(f.x, s.group.position.y + top, f.z);
  });
  const lookAt = (t: number) => {
    let w = 0;
    const out = new THREE.Vector3();
    ids.forEach((_, i) => {
      const g = Math.exp(-(((t - PASS_AT[i]) / 0.42) ** 2));
      out.addScaledVector(focusOf[i], g);
      w += g;
    });
    return out.divideScalar(Math.max(w, 1e-6));
  };
  const panV = new THREE.Vector3(...PAN1).sub(new THREE.Vector3(...PAN0)).divideScalar(PAN_T1 - PAN_T0);
  // 물러남: 꿀붕이 아래에서 왼쪽 앞 낮은 자리로(끝 속도 = 팬 속도)
  keys.push({ t: PAN_T0, pos: PAN0, look: lookAt(PAN_T0).toArray() as V, fov: 40, aperture: 0, v: panV.toArray() as V });
  for (let t = PAN_T0 + 0.4; t < PAN_T1 - 0.01; t += 0.4) {
    const k = (t - PAN_T0) / (PAN_T1 - PAN_T0);
    const p = new THREE.Vector3(...PAN0).lerp(new THREE.Vector3(...PAN1), k);
    p.z += Math.sin(k * Math.PI) * 0.9; // 가운데에서 조금 멀리(트로피를 지날 때 단과 거리)
    keys.push({ t, pos: p.toArray() as V, look: lookAt(t).toArray() as V, fov: 40, aperture: 0 });
  }
  keys.push({ t: PAN_T1, pos: PAN1, look: lookAt(PAN_T1).toArray() as V, fov: 40, aperture: 0, v: panV.clone().multiplyScalar(0.6).toArray() as V });
  // 크레인업: 오른쪽 끝에서 올라서며 가운데 와이드로
  keys.push({ t: 11.4, pos: WIDE, look: WIDE_LOOK, fov: WIDE_FOV, focus: 26, aperture: 0, v: [0, -0.06, -0.36] });
  keys.push({ t: HANDOFF, pos: WIDE_END, look: WIDE_END_LOOK, fov: WIDE_FOV, focus: 3, aperture: 0, v: [0, 0, -0.18] });
  keys.push({ t: HANDOFF + 2, pos: [WIDE_END[0], WIDE_END[1] - 0.02, WIDE_END[2] - 0.3], look: WIDE_END_LOOK, fov: WIDE_FOV, focus: 3, aperture: 0 });
  return keys;
}

/** 세로: 매크로는 같은 자리(세로 화각 배율 1.9), 석상은 아래 → 위 틸트, 끝은 높은 와이드 */
function tallKeys(kit: OpeningKit): HKey[] {
  const keys = wideKeys(kit).filter((k) => k.t <= 6.0);
  const focusOf = TALL_ORDER.map((id) => {
    const s = kit.statues[id]!;
    const top = s.plinthTop + s.def.height * (s.mesh?.scale.x ?? 1) * 0.6;
    return new THREE.Vector3(s.group.position.x, s.group.position.y + top, s.group.position.z);
  });
  const passAt = TALL_ORDER.map((_, i) => 7.4 + i * 0.52);
  const lookAt = (t: number) => {
    let w = 0;
    const out = new THREE.Vector3();
    focusOf.forEach((f, i) => {
      const g = Math.exp(-(((t - passAt[i]) / 0.5) ** 2));
      out.addScaledVector(f, g);
      w += g;
    });
    return out.divideScalar(Math.max(w, 1e-6));
  };
  // 낮은 앞에서 시작해 뒤로 물러나며 올라간다(석상 탑을 아래에서 위로 훑는다)
  const P0 = new THREE.Vector3(-1.2, 2.0, 18.5);
  const P1 = new THREE.Vector3(1.0, 8.6, 24.5);
  const v = P1.clone().sub(P0).divideScalar(PAN_T1 - PAN_T0);
  for (let t = PAN_T0; t <= PAN_T1 + 1e-6; t += 0.4) {
    const k = (t - PAN_T0) / (PAN_T1 - PAN_T0);
    const p = P0.clone().lerp(P1, k);
    const key: HKey = { t, pos: p.toArray() as V, look: lookAt(t).toArray() as V, fov: 48, aperture: 0 };
    if (t === PAN_T0) key.v = v.toArray() as V;
    keys.push(key);
  }
  keys.push({ t: 11.4, pos: WIDE_TALL, look: WIDE_TALL_LOOK, fov: WIDE_TALL_FOV, aperture: 0, v: [0, -0.05, -0.36] });
  keys.push({ t: HANDOFF, pos: [WIDE_TALL[0], WIDE_TALL[1] - 0.08, WIDE_TALL[2] - 0.6], look: WIDE_TALL_LOOK, fov: WIDE_TALL_FOV, focus: 3, aperture: 0, v: [0, 0, -0.18] });
  keys.push({ t: HANDOFF + 2, pos: [WIDE_TALL[0], WIDE_TALL[1] - 0.1, WIDE_TALL[2] - 0.9], look: WIDE_TALL_LOOK, fov: WIDE_TALL_FOV, focus: 3, aperture: 0 });
  return keys;
}

const WARM = new THREE.Color(0xfff0dc);

export const O4_01: Opening = {
  id: 'O4-01',
  handoffAt: HANDOFF,
  pickableAt: HANDOFF + 0.5,
  allPostersWindow: [11.2, 12.7],
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE),
  setup(kit) {
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      // 림 색 하나: 둘째 림은 첫 림 색과 따뜻한 흰색의 0.4 섞음(r3 심사 8)
      s.rim2.color.copy(s.rim.color).lerp(WARM, 0.4);
      // 정면 키는 따뜻한 중성 하나
      s.key.color.copy(WARM);
      // 해병 바이저(평평한 금 판)가 카메라를 보면 흰 점으로 날았다(r3 심사 3)
      if (id === 'marine') {
        const u = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as { uGoldEnv?: { value: number } } | undefined;
        if (u?.uGoldEnv) u.uGoldEnv.value = 0.18;
        const r = (s.mesh?.material as THREE.Material | undefined)?.userData.uniforms as { uGoldRough?: { value: number } } | undefined;
        if (r?.uGoldRough) r.uGoldRough.value = 0.58;
      }
      // 림 원뿔이 석상을 지나 앞 바닥·단에 밝은 점으로 떨어졌다(와이드). 석상 조금 뒤에서 끊는다
      s.group.updateMatrixWorld();
      for (const l of [s.rim, s.rim2]) {
        const d = l.getWorldPosition(new THREE.Vector3()).distanceTo(l.target.getWorldPosition(new THREE.Vector3()));
        l.distance = d * 1.45;
      }
    }
    entry = null;
    cache = null;
  },
  idle(kit) {
    const g = kit.ctx.gains;
    g.beams = 1;
    g.wall = 1;
    g.halo = 1;
    g.dust = 1;
    g.haze = 1;
    g.lights = 1;
    g.spin = 1;
    kit.macro = 0;
    kit.exposure = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.backdrop.level = 0;
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.camera.path = null;
    if (kit.engraving) kit.engraving.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.posters) kit.posters.group.visible = false;
    showStatues(kit, false);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      s.rimLevel = 0;
      s.keyLevel = 0;
      s.glowLevel = 0;
    }
  },
  choreograph(t, kit, run) {
    const { path, wall } = plan(kit);
    kit.camera.path = path;
    const portrait = kit.portrait;
    const g = kit.ctx.gains;
    // 입장 무대 → 매크로(0~1.35): 빛줄기·벽·금가루를 거두고, 트로피 조명은 날아드는 끝에 낮춘다
    g.beams = 1 - sm(0, 0.55, t);
    g.wall = 1 - sm(0.05, 0.75, t);
    g.dust = lerp(1, 0.25, sm(0, 1.2, t));
    g.haze = lerp(1, 0.35, sm(0, 1.2, t));
    g.spin = 0;
    const macroIn = sm(0.55, 1.3, t);
    const macroOut = sm(5.85, 6.9, t);
    const macro = macroIn * (1 - macroOut);
    kit.macro = macro;
    // 트로피 조명: 매크로 동안 0.03, 물러나면 은은하게(석상 팬 동안 뒤 금빛), 와이드에서 주인공 밝기로
    // 세로 와이드는 바닥 막이 위 조명을 받아 밝게 떴다(r3 심사 9) → 0.32 이하
    const after = lerp(0.2, portrait ? 0.32 : 0.5, sm(10.2, 11.6, t));
    g.lights = lerp(lerp(1, 0.03, macroIn), after, macroOut);
    g.halo = 1 - macroIn + 0.55 * sm(10.6, 11.8, t);
    kit.stairEdge = 1 - macroIn + 0.35 * sm(10.4, 11.6, t);
    kit.floorReflect = lerp(lerp(1, 0, macroIn), 0.15, sm(6, 7, t));
    kit.bloomThreshold = 1.05;
    kit.camera.portraitFov = portrait ? lerp(1, 1.9, macroIn) * (1 - macroOut) + macroOut : 1;
    if (kit.engraving) kit.engraving.visible = true;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    // 트로피는 매크로 동안 아주 천천히 돈다(반사띠가 흐른다). 입장 각도에서 이어서
    kit.ctx.trophy.rotation.y = spin0(kit) + 0.035 * Math.min(t, 6.5);
    // 매크로 키: 띠 → 기둥으로 자리를 부드럽게 옮긴다
    const kk = sm(3.9, 4.8, t);
    const from = new THREE.Vector3(...rotY([-1.53, 3.16, 2.68], ROT)).lerp(new THREE.Vector3(0.6, 9.5, -4.5), kk);
    const to = new THREE.Vector3(...rotY([0.5, 1.76, 1.08], ROT)).lerp(new THREE.Vector3(0, 5.6, 0), kk);
    kit.macroKey.position.copy(from);
    kit.macroKey.target.position.copy(to);
    kit.macroKey.target.updateMatrixWorld();
    // 꿀붕이 아래에서 키가 정면 점광처럼 맺혔다(6.0) → 오르는 끝에 낮춘다
    kit.macroKeyLevel = lerp(0.6, 0.42, kk) * (1 - 0.55 * sm(5.3, 5.95, t));
    kit.macroEnvLevel = lerp(0.55, 0.8, kk);
    // 매크로 반사 환경(라이트 카드)이 단 대리석 클리어코트에 흰 빛 막대로 비쳤다
    kit.daisEnv = 1 - 0.97 * macro;
    // 노출: 석상 비트 −0.5EV, 92편에서 조금 되돌림
    kit.exposure = lerp(1, 0.72, sm(6.0, 7.0, t)) * lerp(1, 1.12, sm(10.6, 11.8, t));
    // 뒤 하늘 안개: 매크로 뒤 물러나며 아주 옅게(석상 실루엣이 떨어지게)
    kit.backdrop.level = 0.75 * sm(5.9, 7.2, t) * (1 - 0.35 * sm(10.6, 11.8, t));
    kit.burst.intensity = 0;
    kit.fill.intensity = 0.6 * sm(6.0, 7.4, t);

    // 석상: 매크로 동안 숨김, 물러날 때 어둠 속에 있다가 지나갈 때 림이 켜진다(가장 가까울 때 0.9 → 0.6에 머묾)
    const show = t >= 5.9;
    showStatues(kit, show);
    const order = portrait ? TALL_ORDER : STATUE_ORDER;
    order.forEach((id, i) => {
      const s = kit.statues[id];
      if (!s) return;
      const at = 7.4 + i * 0.52;
      const on = sm(at - 0.3, at, t);
      const settle = sm(at + 0.05, at + 0.7, t);
      s.rimLevel = on * lerp(2.1, 1.25, settle) * (1 - 0.2 * sm(11.0, 12.0, t)) * (id === 'marine' ? 0.6 : 1);
      s.keyLevel = 0.3 * sm(6.4, 7.4, t) + 0.18 * on * (1 - settle);
      s.glowLevel = 0.075 * (s.def.glowGain ?? 1) * on;
    });

    // 92편: 팬이 끝날 즈음 판이 어둠 속에 서 있고(lit 0.03), 크레인업과 함께 가운데 뒤부터 물결로 켜진다
    const f = kit.posters;
    if (f) {
      f.group.visible = t >= 9.6;
      const cards = run.cards;
      const pair = run.pair;
      const k = sm(12.2, HANDOFF, t);
      if (cards && pair && k > 0) {
        const to = wall.slice();
        to[pair[0]] = cards[0];
        to[pair[1]] = cards[1];
        f.blend(wall, to, k, 0, (x) => x * x * (3 - 2 * x));
        // 두 판만 늦춤 0.15(두 번째가 0.15 늦게 출발)
        const k2 = sm(12.35, HANDOFF, t);
        const s = f.slots[pair[1]];
        s.p.lerpVectors(wall[pair[1]].p, cards[1].p, k2 * k2 * (3 - 2 * k2));
        s.q.slerpQuaternions(wall[pair[1]].q, cards[1].q, k2 * k2 * (3 - 2 * k2));
        s.s = lerp(wall[pair[1]].s, cards[1].s, k2 * k2 * (3 - 2 * k2));
      } else f.blend(wall, wall, 1);
      const origin = portrait ? new THREE.Vector3(0, 22, -18) : new THREE.Vector3(0, 16, -19);
      waveLit(f, t, origin, portrait);
      f.uniforms.level.value = 1.18;
      f.uniforms.sat.value = lerp(0.55, 0.85, sm(10.4, 12.0, t));
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, portrait ? 13 : 9.5, portrait ? 5 : 4);
      f.uniforms.keyRange.value = portrait ? 20 : 22;
      f.flat.fill(0);
      f.pop.fill(0);
      if (pair) {
        for (const [j, i] of pair.entries()) {
          const kj = sm(12.2 + j * 0.15, HANDOFF - 0.1, t);
          f.flat[i] = kj;
          f.pop[i] = kj;
          f.lit[i] = lerp(f.lit[i], 1.12, kj);
        }
      }
    }
  },
  handoffCamera(kit) {
    const { path } = plan(kit);
    const s = path.sample(HANDOFF);
    // 이음 시각의 세로 화각 배율은 1(매크로 동안만 1.9). 지금 값(kit.camera.portraitFov)을 쓰면 매크로 중에 잰 카드 자리가 두 배로 커졌다
    return { pos: s.pos.clone(), look: s.look.clone(), fov: s.fov };
  },
};

let spinStart: { kit: OpeningKit; r: number } | null = null;
function spin0(kit: OpeningKit) {
  if (spinStart?.kit !== kit) spinStart = { kit, r: kit.ctx.trophy.rotation.y };
  return spinStart.r;
}

/** 오프닝을 시작하는 순간 입장 카메라·트로피 각도를 적어 둔다(경로 첫 키) */
export function beginO401(kit: OpeningKit) {
  entry = null;
  entry = entryKey(kit);
  cache = null;
  spinStart = { kit, r: kit.ctx.trophy.rotation.y };
}

function waveLit(f: NonNullable<OpeningKit['posters']>, t: number, origin: THREE.Vector3, portrait: boolean) {
  const t0 = 9.95;
  const speed = portrait ? 18 : 22;
  for (let i = 0; i < f.count; i++) {
    const ti = t0 + f.slots[i].p.distanceTo(origin) / speed;
    const k = clamp01((t - ti) / 0.4);
    const on = k * k * (3 - 2 * k);
    const d = (t - ti - 0.4) / 0.45;
    f.lit[i] = 0.03 + 0.97 * on + 0.32 * Math.exp(-d * d) * on;
  }
}

function showStatues(kit: OpeningKit, on: boolean) {
  // 그룹은 늘 보이게 둔다(광원 수가 바뀌면 셰이더를 다시 만든다). 메시(석상·받침·안개 판)만 켜고 끈다
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.group.visible = true;
    for (const c of s.group.children) if ((c as THREE.Mesh).isMesh) c.visible = on;
  }
}

/** 카드 그림 자리(px, 화면 기준) → 이음 카메라 앞 D m 평면의 판 자리 */
export function cardSlot(rect: { x: number; y: number; w: number; h: number }, view: { w: number; h: number }, cam: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }, D = 3): Slot {
  const c = new THREE.PerspectiveCamera(cam.fov, view.w / view.h, 0.1, 100);
  c.position.copy(cam.pos);
  c.lookAt(cam.look);
  c.updateMatrixWorld();
  const cx = ((rect.x + rect.w / 2) / view.w) * 2 - 1;
  const cy = -(((rect.y + rect.h / 2) / view.h) * 2 - 1);
  const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const tanX = tanY * c.aspect;
  // 카메라 공간: 앞 = −z
  const p = new THREE.Vector3(cx * tanX * D, cy * tanY * D, -D).applyMatrix4(c.matrixWorld);
  const worldH = (rect.h / view.h) * 2 * D * tanY;
  // 판 그림 면은 판 폭 s의 0.94배, 높이는 그 4/3배
  const worldW = (rect.w / view.h) * 2 * D * tanY;
  // 카드 그림 상자가 3:4가 아니면(모바일은 더 좁다) 상자 안에 들어가는 쪽으로
  const s = Math.min((worldH * 0.75) / 0.94, worldW / 0.94);
  return { p, q: c.quaternion.clone(), s };
}
