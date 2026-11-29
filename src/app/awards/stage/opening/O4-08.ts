// 오프닝 O4-08 "트로피 먼저, 느림 → 석상 사이로 한 번에 빠짐"(13초, 근거 research4/synthesis.md O4-08).
// 0.0–1.45 입장 카메라 자리에서 트로피 받침으로 날아든다(지금 출발 이동, 암전 없음)
// → 1.45–5.3 받침 '2026 · YASIRO GAME AWARDS' 띠 매크로. 4초 가까이 아주 느리게 옆으로 흐른다(가장 긴 정적)
// → 5.3–7.2 비틀린 기둥을 돌며 오른다(아주 느리게)
// → 7.2–8.5 단 한 번의 빠른 물러남: 기둥 앞에서 낮게 내려가며 뒤로, 앞 두 석상(일라오이·해병) 사이 틈을 지나 감속 도착.
//    지나간 두 석상이 화면 양옆으로 거대한 실루엣으로 들어오고(림이 켜진다), 트로피는 무대 가운데 작게 남는다
// → 8.5–11.6 와이드: 옆으로 흐르며 조금 올라선다. 남은 넷이 0.4초 간격으로 키를 받고, 석상 뒤 위 원통의 92편이 가운데부터 밝아진다
// → 11.6–13.0 원통의 두 판이 카드 자리로 날아와 13.0에 이음.
// 세로 화면(모바일)은 같은 순서. 앞 두 석상은 가깝게, 남은 넷은 트로피 뒤 양옆으로 층층이, 92편은 그 위 높은 원통.
// 공통 가드: 빛줄기·벽 0, bloom 임계 1.05, 2D 오버레이·흰 섬광·역광 burst 없음, 화면 안 광원 없음,
// 림 색은 석상마다 하나(둘째 림은 따뜻한 흰색 쪽), 휘도는 매크로 뒤 내려가지 않는다.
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
  /** 대진이 아직 안 왔으면 이 시각부터 시계를 늦추며 기다린다(두 판이 날아오기 직전) */
  holdAt: number;
  /** 셰이더 예열에 그릴 시각들(매크로·물러남·와이드·이음) */
  warmTimes: number[];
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

// ── 시각 ──
const LAND = 1.45;
const BAND_END = 5.3;
const PULL_T0 = 7.2;
const PASS = 7.65;
const ARRIVE = 8.5;
const HANDOFF = 13.0;
const CARDS_AT = 11.6;
/** 남은 넷이 키를 받는 시각(0.4초 간격, 와이드가 흐르는 방향 = 왼쪽부터) */
const REVEAL_T0 = 8.75;
const REVEAL_GAP = 0.4;
const WAVE_T0 = 8.9;

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rotY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// ── 트로피(가로·세로 공통) ──
/** 매크로 1(키트 MACRO1을 띠 오른쪽으로 0.15rad: 초점 밖 회색 기둥 반사를 피한다) */
const ROT = 0.15;
const M1: V = rotY([1.42, 1.9, 1.76], ROT);
const M1_LOOK: V = rotY([0.5, 1.75, 1.08], ROT);
const M1_END: V = rotY([1.7, 1.94, 1.3], ROT);
const M1_END_LOOK: V = rotY([0.82, 1.75, 0.82], ROT);

// ── 가로(데스크톱) 배치 ──
/** 앞 두 석상(문): 트로피 앞 바닥 양옆. 카메라가 그 사이로 빠져나간다. 객석 쪽을 조금 바깥으로 본다 */
const GATE_X = 7.4;
const GATE_Z = 9.4;
/** 남은 넷: 트로피 둘레 반원(반지름 11, 단 밖 바닥, 같은 높이) */
const at = (deg: number, r: number, y = 0): V => {
  const a = THREE.MathUtils.degToRad(deg);
  return [Math.sin(a) * r, y, -Math.cos(a) * r];
};
const FACE: V = [0, 0, 8];
const PLACE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-GATE_X, 0, GATE_Z], scale: 1.12, plinth: 0.55, face: [-3, 0, 30] },
  marine: { pos: [GATE_X, 0, GATE_Z], scale: 1.3, plinth: 0.55, face: [1.5, 0, 30] },
  steve: { pos: at(-52, 10.6), scale: 0.95, plinth: 0.55, face: FACE },
  magnus: { pos: at(-21, 11.2), scale: 1.25, plinth: 0.55, face: FACE },
  eve: { pos: at(21, 11.2), scale: 1.25, plinth: 0.55, face: FACE },
  spelunky: { pos: at(52, 10.6), scale: 1.15, plinth: 0.55, face: FACE },
};
/** 92편: 석상 반원 뒤 위 오목 원통 */
const CYL = { radius: 19, rows: 4, arc: 2.55, size: 1.95, y0: 10.45, eye: 6, lean: 0.12, depth: 0.4, tilt: 0.05 };
const CYL_CENTER: V = [0, 0, -3];

// ── 세로(모바일) ──
const GATE_X_TALL = 4.3;
const GATE_Z_TALL = 9.5;
const FACE_TALL: V = [0, 0, 10];
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-GATE_X_TALL, 0, GATE_Z_TALL], scale: 0.95, plinth: 0.55, face: [-1, 0, 30] },
  marine: { pos: [GATE_X_TALL, 0, GATE_Z_TALL], scale: 1.2, plinth: 0.55, face: [1, 0, 30] },
  steve: { pos: [-3.9, 0, -7.2], scale: 0.85, plinth: 1.1, face: FACE_TALL },
  spelunky: { pos: [3.9, 0, -7.2], scale: 1.0, plinth: 1.1, face: FACE_TALL },
  magnus: { pos: [-4.4, 3.0, -13.6], scale: 1.15, plinth: 1.2, face: FACE_TALL },
  eve: { pos: [4.4, 3.0, -13.6], scale: 1.15, plinth: 1.2, face: FACE_TALL },
};
const CYL_TALL = { radius: 17, rows: 9, arc: 1.25, size: 1.75, y0: 12.6, eye: 8, lean: 0.25, depth: 0.3, tilt: 0.04 };
const CYL_TALL_CENTER: V = [0, 0, -6];

/** 공개 순서(남은 넷, 화면 왼쪽부터) */
const REVEAL: StatueId[] = ['steve', 'magnus', 'eve', 'spelunky'];
const GATE: StatueId[] = ['illaoi', 'marine'];

let cache: { kit: OpeningKit; portrait: boolean; path: HermitePath; wall: Slot[] } | null = null;

/** 이 판의 카메라·포스터 배치(kit마다 한 번) */
function plan(kit: OpeningKit) {
  if (cache?.kit === kit && cache.portrait === kit.portrait) return cache;
  const portrait = kit.portrait;
  const n = kit.posters?.count ?? 92;
  const wall = portrait
    ? layoutCylinder(n, { ...CYL_TALL, center: new THREE.Vector3(...CYL_TALL_CENTER) })
    : layoutCylinder(n, { ...CYL, center: new THREE.Vector3(...CYL_CENTER) });
  const path = new HermitePath(keys(kit, portrait));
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

/** 카메라 키 하나로 이어진 경로(컷 없음): 날아들기 → 띠 → 기둥 → 물러남 → 와이드 */
function keys(kit: OpeningKit, portrait: boolean): HKey[] {
  const e = entryKey(kit);
  const out: HKey[] = [];
  const bandLen = BAND_END - LAND;
  const drift = new THREE.Vector3(...M1_END).sub(new THREE.Vector3(...M1)).divideScalar(bandLen);
  const driftL = new THREE.Vector3(...M1_END_LOOK).sub(new THREE.Vector3(...M1_LOOK)).divideScalar(bandLen);
  out.push({ t: 0, pos: e.pos, look: e.look, fov: e.fov, aperture: 0 });
  // 지금 출발처럼 날아들어 띠 앞에 '도착'(끝 속도 = 미끄러짐 속도라 멈추지 않고 이어진다)
  out.push({ t: LAND, pos: M1, look: M1_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  out.push({ t: BAND_END, pos: M1_END, look: M1_END_LOOK, fov: 30, focus: 1.12, aperture: 0.0012, v: drift.toArray() as V, lv: driftL.toArray() as V });
  // 기둥을 돌며 아주 느리게 오른다(아래에서 올려다보며)
  const a0 = Math.atan2(M1_END[0], M1_END[2]);
  const pt = (da: number, r: number, y: number): V => {
    const a = a0 + THREE.MathUtils.degToRad(da);
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  out.push({ t: 6.1, pos: pt(-13, 2.0, 2.45), look: [0, 3.9, 0], fov: 34, focus: 2.15, aperture: 0.0011 });
  const c1 = pt(-30, 1.85, 3.55);
  out.push({ t: PULL_T0, pos: c1, look: [0, 5.1, 0], fov: 36, focus: 2.15, aperture: 0.0009 });
  // 단 한 번의 빠른 물러남: 낮게 내려가며 뒤로, 앞 두 석상 사이(문)를 지나 감속 도착
  const [gz, arrive, arriveLook] = portrait
    ? [GATE_Z_TALL, [0, 3.3, 21] as V, [0, 7.2, -4] as V]
    : [GATE_Z, [-0.7, 3.1, 17.8] as V, [0, 5.8, -2] as V];
  // 문 통과는 일라오이 쪽으로 치우친다(야시로 주력, 금 신상이 카메라 바로 옆을 스친다). 석상과 1.2m 이상
  const passX = portrait ? -0.6 : -2.3;
  out.push({ t: PASS, pos: [passX, 2.55, gz], look: [passX * 0.3, 4.6, -1], fov: portrait ? 50 : 44, aperture: 0, v: [-0.4, 0.2, 17.5], lv: [0, 0.4, -2.2] });
  out.push({ t: ARRIVE, pos: arrive, look: arriveLook, fov: portrait ? 52 : 42, aperture: 0, v: [0.55, 0.55, 0.45], lv: [0.1, 0.9, -1.6] });
  // 와이드: 옆으로 흐르며 조금 올라서서 92편 원통을 화면에 들인다 → 이음까지 아주 느리게
  if (portrait) {
    out.push({ t: 10.4, pos: [0.9, 6.4, 25.5], look: [0.1, 10.6, -8], fov: 54, aperture: 0 });
    out.push({ t: CARDS_AT, pos: [1.35, 7.2, 27.0], look: [0.15, 11.4, -8], fov: 54, aperture: 0 });
    out.push({ t: HANDOFF, pos: [1.6, 7.45, 27.4], look: [0.2, 11.5, -8], fov: 54, focus: 3, aperture: 0, v: [0.1, 0.05, 0.12] });
    out.push({ t: HANDOFF + 2, pos: [1.75, 7.5, 27.6], look: [0.2, 11.5, -8], fov: 54, focus: 3, aperture: 0 });
  } else {
    out.push({ t: 10.0, pos: [0.7, 4.7, 18.9], look: [0.1, 9.2, -6], fov: 45, aperture: 0 });
    out.push({ t: CARDS_AT, pos: [1.25, 5.3, 19.4], look: [0.15, 10.2, -8], fov: 46, aperture: 0 });
    out.push({ t: HANDOFF, pos: [1.45, 5.45, 19.55], look: [0.2, 10.3, -8], fov: 46, focus: 3, aperture: 0, v: [0.12, 0.05, 0.06] });
    out.push({ t: HANDOFF + 2, pos: [1.65, 5.5, 19.65], look: [0.2, 10.3, -8], fov: 46, focus: 3, aperture: 0 });
  }
  return out;
}

const WARM = new THREE.Color(0xfff0dc);
/** 등 뒤 윤곽 림(셰이더) 세기: level 1일 때 */
const RIM_EDGE = 6;
/** 대기: 금·호박빛 한 색조(석상별 색 안개 대신) */
const AIR_LOW = new THREE.Color(0x4a2c10);
const AIR_HIGH = new THREE.Color(0x120a04);

type StoneUniforms = {
  uRimDir: { value: THREE.Vector3 };
  uRimCol: { value: THREE.Vector3 };
  uRimAmt: { value: number };
  uStone: { value: THREE.Vector3 };
  uGoldEnv: { value: number };
  uGoldRough: { value: number };
  uHam: { value: number };
};
/** 석상별 윤곽 림 배율: 금 관·판이 많은 석상(스펠렁키 채찍, 이브 포니테일, 스티브 칸)은 낮게 */
const RIM_GAIN: Record<StatueId, number> = { illaoi: 0.7, spelunky: 0.32, magnus: 1.0, steve: 0.5, eve: 0.3, marine: 0.62 };
const uniformsOf = (m: THREE.Mesh | null) => (m?.material as THREE.Material | undefined)?.userData.uniforms as StoneUniforms | undefined;

export const O4_08: Opening = {
  id: 'O4-08',
  handoffAt: HANDOFF,
  pickableAt: HANDOFF + 0.5,
  holdAt: CARDS_AT - 0.1,
  warmTimes: [3.0, 6.4, 7.6, 8.4, 9.6, 11.0, 12.4],
  allPostersWindow: [9.9, CARDS_AT],
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE),
  setup(kit) {
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      // 림 색 하나: 둘째 림은 첫 림 색과 따뜻한 흰색의 섞음
      s.rim2.color.copy(s.rim.color).lerp(WARM, 0.5);
      s.key.color.copy(WARM);
      const u = uniformsOf(s.mesh);
      if (u && s.mesh) {
        // 돌 바탕을 약 +1.2EV(검은 진흙 → 어두운 돌)
        if (!s.mesh.userData.o408Bright) {
          u.uStone.value.multiplyScalar(2.3);
          s.mesh.userData.o408Bright = true;
        }
        u.uGoldEnv.value = id === 'marine' ? 0.45 : 0.85;
        u.uGoldRough.value = id === 'marine' ? 0.6 : 0.24;
        u.uHam.value = id === 'illaoi' ? 0.15 : 0.06;
        const c = new THREE.Color(s.def.rim).lerp(WARM, 0.35).multiplyScalar(RIM_GAIN[id]);
        u.uRimCol.value.set(c.r, c.g, c.b);
        u.uRimDir.value.set(s.def.rimSide * 0.55, 0.42, -1).normalize();
      }
      // 석상 발이 받침 위에 뜨지 않게: 모델 바닥을 받침 윗면에 조금 묻는다
      if (s.mesh) {
        s.mesh.geometry.computeBoundingBox();
        const minY = s.mesh.geometry.boundingBox?.min.y ?? 0;
        s.mesh.position.y = s.plinthTop - minY * s.mesh.scale.y - 0.04;
      }
      // 림 원뿔이 석상을 지나 앞 바닥에 밝은 점으로 떨어지지 않게 석상 조금 뒤에서 끊는다
      for (const l of [s.rim, s.rim2]) {
        const d = l.getWorldPosition(new THREE.Vector3()).distanceTo(l.target.getWorldPosition(new THREE.Vector3()));
        l.distance = d * 1.45;
      }
    }
    kit.backdrop.low.copy(AIR_LOW);
    kit.backdrop.high.copy(AIR_HIGH);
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
    kit.daisEnv = 1;
    kit.backdrop.level = 0;
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.camera.path = null;
    if (kit.engraving) kit.engraving.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.posters) kit.posters.group.visible = false;
    showStatues(kit, false);
    floorMatte(kit, false);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      s.rimLevel = 0;
      s.keyLevel = 0;
      s.glowLevel = 0;
      const u = uniformsOf(s.mesh);
      if (u) u.uRimAmt.value = 0;
    }
  },
  choreograph(t, kit, run) {
    const { path, wall } = plan(kit);
    kit.camera.path = path;
    const portrait = kit.portrait;
    const g = kit.ctx.gains;
    // 입장 무대 → 매크로: 빛줄기·벽을 거두고, 트로피 조명은 날아드는 끝에 낮춘다
    g.beams = 1 - sm(0, 0.55, t);
    g.wall = 1 - sm(0.05, 0.75, t);
    g.dust = lerp(1, 0.3, sm(0, 1.2, t));
    g.haze = lerp(1, 0.45, sm(0, 1.2, t));
    g.spin = 0;
    const macroIn = sm(0.6, 1.4, t);
    // 물러나는 1초 동안 매크로가 풀린다(문을 지날 즈음 무대 조명으로)
    const macroOut = sm(PULL_T0 - 0.2, PASS + 0.05, t);
    const macro = macroIn * (1 - macroOut);
    kit.macro = macro;
    const wide = sm(PASS - 0.1, ARRIVE, t);
    // 트로피 조명: 매크로 동안 0.03 → 물러나며 다시 켜져 와이드에서 무대 가운데 주인공(모바일 와이드는 0.35 이하)
    const wideLights = portrait ? 0.35 : 0.8;
    g.lights = lerp(lerp(1, 0.03, macroIn), wideLights, macroOut);
    g.halo = 1 - macroIn + 0.5 * wide;
    kit.stairEdge = 1 - macroIn + 0.3 * wide;
    kit.floorReflect = lerp(lerp(1, 0, macroIn), 0.15, wide);
    kit.bloomThreshold = 1.05;
    // 세로 화면: 매크로 동안만 화각 1.9배
    kit.camera.portraitFov = portrait ? lerp(1, 1.9, macroIn) * (1 - macroOut) + macroOut : 1;
    if (kit.engraving) kit.engraving.visible = true;
    // 떠 있는 파편: 와이드에서만 조금(화면 가장자리·뒤). 전경 큰 파편은 끔
    if (kit.debris) {
      kit.debris.mesh.visible = t > PASS;
      kit.debris.mesh.count = Math.min(kit.debris.mesh.instanceMatrix.count, portrait ? 8 : 14);
    }
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    // 트로피는 매크로 동안 아주 천천히 돈다(반사띠가 흐른다). 입장 각도에서 이어서
    kit.ctx.trophy.rotation.y = spin0(kit) + 0.03 * Math.min(t, PULL_T0) + 0.01 * Math.max(0, t - PULL_T0);
    // 매크로 키: 띠 → 기둥으로 자리를 부드럽게 옮긴다
    // 띠 → 기둥 키 이동은 띠 매크로가 끝난 뒤 짧게(일찍 옮기면 띠가 4.7초쯤 어두워졌다)
    const kk = sm(5.15, 5.95, t);
    const from = new THREE.Vector3(...rotY([-1.53, 3.16, 2.68], ROT)).lerp(new THREE.Vector3(4.5, 4.0, -3), kk);
    const to = new THREE.Vector3(...rotY([0.5, 1.76, 1.08], ROT)).lerp(new THREE.Vector3(0, 4.5, 0), kk);
    kit.macroKey.position.copy(from);
    kit.macroKey.target.position.copy(to);
    kit.macroKey.target.updateMatrixWorld();
    // 매크로 키: 띠 위 받침 테가 흰 줄로 날지 않게 낮게. 기둥에서는 오른쪽 뒤 낮은 데서 비껴(위 뒤에서는 비틀린 면 하나에 흰 섬광으로 몰렸다)
    kit.macroKeyLevel = lerp(0.34, 0.3, kk);
    // 기둥에서는 라이트 카드 반사가 비틀린 면 하나에 몰려 흰 섬광이 됐다 → 낮춘다
    kit.macroEnvLevel = lerp(0.55, 0.38, kk);
    // 매크로 반사 환경(라이트 카드)이 단 대리석 클리어코트에 흰 빛 막대로 비쳤다
    kit.daisEnv = 1 - 0.97 * macro;
    kit.exposure = 1;
    // 대기: 금·호박빛 한 색조. 물러나며 오른다(석상이 그 앞에 실루엣으로 떨어진다)
    kit.backdrop.level = 0.15 * sm(5.0, 7.0, t) + 0.55 * sm(PULL_T0 - 0.4, ARRIVE - 0.3, t) - 0.15 * sm(10, 11.6, t);
    kit.burst.intensity = 0;
    kit.fill.intensity = 0.15 * wide;

    // 석상: 물러나기 전에는 숨김(카메라 뒤라 보이지도 않는다). 앞 둘(문)은 지나는 동안 림이 켜지고, 남은 넷은 0.4초 간격으로 키를 받는다
    showStatues(kit, t >= PULL_T0);
    floorMatte(kit, t >= PASS);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const u = uniformsOf(s.mesh);
      if (GATE.includes(id)) {
        // 7.45–7.85 림이 켜짐(1) → 도착하며 0.6으로 가라앉음. 정면 키는 거의 없다(실루엣)
        const ign = sm(7.45, 7.85, t);
        const level = ign * lerp(1, 0.6, sm(8.3, 9.3, t));
        s.rimLevel = level * 0.6;
        // 문 둘은 끝까지 실루엣(점토 몸 정면을 크게 비추지 않는다, 심사 §0)
        s.keyLevel = 0;
        s.glowLevel = 0;
        if (s.mesh) (s.mesh.material as THREE.MeshStandardMaterial).envMapIntensity = 0.25;
        if (u) u.uRimAmt.value = RIM_EDGE * level;
      } else {
        const i = REVEAL.indexOf(id);
        const t0 = REVEAL_T0 + i * REVEAL_GAP;
        const on = sm(t0, t0 + 0.45, t);
        // 켜지기 전: 어둠 속 윤곽만 아주 조금. 켜지면 림 + 약한 따뜻한 키(와이드 keyLevel ≤ 0.25)
        const level = lerp(0.12 * sm(PASS, ARRIVE, t), 0.75, on);
        s.rimLevel = level * 0.6;
        s.keyLevel = 0.25 * on;
        s.glowLevel = 0;
        if (s.mesh) (s.mesh.material as THREE.MeshStandardMaterial).envMapIntensity = lerp(0.3, 0.85, on);
        if (u) u.uRimAmt.value = RIM_EDGE * level * 0.7;
      }
    }

    // 92편: 물러남 끝부터 원통이 보인다(어둡게 0.6) → 가운데부터 물결로 1.0. 두 판은 카드 자리로
    const f = kit.posters;
    if (f) {
      f.group.visible = t >= PULL_T0 + 0.3;
      const cards = run.cards;
      const pair = run.pair;
      const k = sm(CARDS_AT, HANDOFF, t);
      if (cards && pair && k > 0) {
        const to = wall.slice();
        to[pair[0]] = cards[0];
        to[pair[1]] = cards[1];
        f.blend(wall, to, k, 0, (x) => x * x * (3 - 2 * x));
        // 두 번째 판은 0.1초 늦게 출발
        const k2 = sm(CARDS_AT + 0.1, HANDOFF, t);
        const e2 = k2 * k2 * (3 - 2 * k2);
        const s = f.slots[pair[1]];
        s.p.lerpVectors(wall[pair[1]].p, cards[1].p, e2);
        s.q.slerpQuaternions(wall[pair[1]].q, cards[1].q, e2);
        s.s = lerp(wall[pair[1]].s, cards[1].s, e2);
      } else f.blend(wall, wall, 1);
      const origin = portrait ? new THREE.Vector3(0, 17, -23) : new THREE.Vector3(0, 13, -21);
      waveIn(f, t, origin, portrait);
      f.uniforms.level.value = 1.3;
      f.uniforms.sat.value = lerp(0.55, 0.9, sm(WAVE_T0, 11.0, t));
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, portrait ? 13 : 11, 6);
      f.uniforms.keyRange.value = portrait ? 22 : 25;
      f.flat.fill(0);
      f.pop.fill(0);
      if (pair) {
        for (const [j, i] of pair.entries()) {
          const kj = sm(CARDS_AT + j * 0.1, HANDOFF - 0.1, t);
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
    return { pos: s.pos.clone(), look: s.look.clone(), fov: s.fov };
  },
};

let spinStart: { kit: OpeningKit; r: number } | null = null;
function spin0(kit: OpeningKit) {
  if (spinStart?.kit !== kit) spinStart = { kit, r: kit.ctx.trophy.rotation.y };
  return spinStart.r;
}

/** 오프닝을 시작하는 순간 입장 카메라·트로피 각도를 적어 둔다(경로 첫 키) */
export function beginO408(kit: OpeningKit) {
  entry = null;
  entry = entryKey(kit);
  cache = null;
  spinStart = { kit, r: kit.ctx.trophy.rotation.y };
}

/** 92편 물결: 처음엔 모두 어둡게(0.6) 보이고, origin(가운데 뒤)에서 퍼지며 한 편씩 1.0으로 밝아진다(지나갈 때 잠깐 더 밝다) */
function waveIn(f: NonNullable<OpeningKit['posters']>, t: number, origin: THREE.Vector3, portrait: boolean) {
  const speed = portrait ? 14 : 16;
  const fadeIn = sm(PULL_T0 + 0.3, ARRIVE, t);
  for (let i = 0; i < f.count; i++) {
    const s = f.slots[i];
    const ti = WAVE_T0 + s.p.distanceTo(origin) / speed;
    const k = clamp01((t - ti) / 0.4);
    const on = k * k * (3 - 2 * k);
    const d = (t - ti - 0.4) / 0.45;
    f.lit[i] = fadeIn * (0.6 + 0.4 * on) + 0.22 * Math.exp(-d * d) * on;
  }
}

/** 와이드 바닥 막(무대 원판)을 무광으로: 트로피 아래 조명이 바닥에 밝은 띠로 번졌다. 입장으로 돌아가면 되돌린다 */
let floorRec: { kit: OpeningKit; m: THREE.MeshStandardMaterial; r: number; mt: number } | null = null;
function floorMatte(kit: OpeningKit, on: boolean) {
  if (floorRec?.kit !== kit) {
    floorRec = null;
    for (const o of kit.ctx.scene.children) {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (m.isMesh && m.geometry?.type === 'CircleGeometry' && !(o as unknown as { isReflector?: boolean }).isReflector && mat?.isMeshStandardMaterial) {
        floorRec = { kit, m: mat, r: mat.roughness, mt: mat.metalness };
        break;
      }
    }
    if (!floorRec) return;
  }
  floorRec.m.roughness = on ? 1 : floorRec.r;
  floorRec.m.metalness = on ? 0 : floorRec.mt;
}

function showStatues(kit: OpeningKit, on: boolean) {
  // 그룹은 늘 보이게 둔다(광원 수가 바뀌면 셰이더를 다시 만든다). 메시(석상·받침)만 켜고 끈다. 색 안개 판은 쓰지 않는다
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.group.visible = true;
    for (const c of s.group.children) if ((c as THREE.Mesh).isMesh) c.visible = on && c !== s.glow;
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
  const p = new THREE.Vector3(cx * tanX * D, cy * tanY * D, -D).applyMatrix4(c.matrixWorld);
  const worldH = (rect.h / view.h) * 2 * D * tanY;
  const worldW = (rect.w / view.h) * 2 * D * tanY;
  // 판 그림 면은 판 폭 s의 0.94배, 높이는 그 4/3배. 카드 그림 상자가 3:4가 아니면 상자 안에 들어가는 쪽으로
  const s = Math.min((worldH * 0.75) / 0.94, worldW / 0.94);
  return { p, q: c.quaternion.clone(), s };
}
