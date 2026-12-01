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
  /** DOM 카드 그림 상자 크기(px). 있으면 날아온 판이 상자 비율·cover 잘림까지 맞춘다(O5app) */
  boxes?: [{ w: number; h: number }, { w: number; h: number }] | null;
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
/** 문(앞 두 석상) 선을 지나는 시각. 물러남은 1.4초(7.2–8.6, 손질: 1.0초는 실루엣이 눈에 남지 않았다) */
const PASS = 7.6;
const ARRIVE = 8.6;
const HANDOFF = 13.0;
const CARDS_AT = 11.6;
/** 뒤 넷의 림이 하나씩 켜지는 시각(0.45초 간격, 화면 왼쪽부터). 와이드의 사건 */
const REVEAL_T0 = 8.75;
const REVEAL_GAP = 0.45;
/** 92편 점등: 트로피에서 바깥으로 퍼진다 */
const WAVE_T0 = 9.0;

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
/** 앞 두 석상(문): 단 앞 모서리 양옆에 받침 위로. 카메라가 그 사이(각 6m)로 빠져나가며 두 석상이 화면 양 끝에서 크게 들어온다 */
const GATE_X = 8.2;
const GATE_Z = 9.0;
/** 뒤 넷: 트로피 뒤 반원(같은 높이 받침 위 기념비). 트로피 키(6.2m)의 0.9배 안팎으로 보이게 키웠다(손질: 22~28%는 미니어처였다) */
const at = (deg: number, r: number, y = 0): V => {
  const a = THREE.MathUtils.degToRad(deg);
  return [Math.sin(a) * r, y, -Math.cos(a) * r];
};
const FACE: V = [0, 0, 16];
const PED = 1.25;
const PLACE: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-GATE_X, 0, GATE_Z], scale: 1.0, plinth: 0.6, base: 'pedestal', face: [-4, 0, 30] },
  marine: { pos: [GATE_X, 0, GATE_Z], scale: 1.6, plinth: 0.6, base: 'pedestal', face: [4, 0, 30] },
  steve: { pos: at(-58, 10.2), scale: 1.22, plinth: PED, base: 'pedestal', face: FACE },
  magnus: { pos: at(-24, 10.6), scale: 1.8, plinth: PED, base: 'pedestal', face: FACE },
  eve: { pos: at(24, 10.6), scale: 1.85, plinth: PED, base: 'pedestal', face: FACE },
  spelunky: { pos: at(58, 10.2), scale: 1.9, plinth: PED, base: 'pedestal', face: FACE },
};
/** 92편: 석상 반원 뒤 위 오목 원통 */
const CYL = { radius: 19, rows: 4, arc: 50 / 19, size: 2.3, y0: 9.5, eye: 8, lean: 0.12, depth: 0.4, tilt: 0.05 };
/** 원통 양 끝을 아래로 휘게(m, (1 − cos 각)배): 가까운 양 끝이 화면 위로 솟아 Nav에 붙었다. 윗줄이 화면에서 거의 수평이 된다 */
const CYL_DIP = 4;
const CYL_CENTER: V = [0, 0, -3];

// ── 세로(모바일) ──
const GATE_X_TALL = 3.3;
const GATE_Z_TALL = 10.5;
const FACE_TALL: V = [0, 0, 26];
/** 세로: 문 둘은 화면 아래 양 모서리 전경, 남은 넷은 트로피 양옆 두 층(앞 층은 바닥 받침, 뒤 층은 높은 기둥 받침).
 *  손질: 화면 높이 12~16%는 장난감이었다 → 트로피의 0.8배 안팎으로 키우고 가운데로 모았다 */
const PLACE_TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-GATE_X_TALL, 0, GATE_Z_TALL], scale: 0.78, plinth: 0.5, base: 'pedestal', face: [-1, 0, 30] },
  marine: { pos: [GATE_X_TALL, 0, GATE_Z_TALL], scale: 1.05, plinth: 0.5, base: 'pedestal', face: [1, 0, 30] },
  steve: { pos: [-3.9, 0, -3.6], scale: 1.05, plinth: 1.0, base: 'pedestal', face: FACE_TALL },
  spelunky: { pos: [3.9, 0, -3.6], scale: 1.7, plinth: 1.0, base: 'pedestal', face: FACE_TALL },
  magnus: { pos: [-4.4, 0, -11.5], scale: 1.4, plinth: 4.2, base: 'pedestal', face: [6, 0, 26] },
  eve: { pos: [4.4, 0, -11.5], scale: 1.7, plinth: 4.2, base: 'pedestal', face: FACE_TALL },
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
    : layoutCylinder(n, { ...CYL, center: new THREE.Vector3(...CYL_CENTER) }).map((s) => {
        const a = Math.atan2(s.p.x - CYL_CENTER[0], -(s.p.z - CYL_CENTER[2]));
        s.p.y -= CYL_DIP * (1 - Math.cos(a));
        return s;
      });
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
  // 띠 → 기둥: 받침 윗면 위로 넘어가지 않고 띠 높이에서 옆으로 돌아(띠가 화면 아래에 남은 채) 고개만 든다 → 기둥을 돌며 오른다
  // (손질: 윗면을 넘어가던 5.0–6.0초가 검은 받침 윗면으로 꺼졌다)
  const a0 = Math.atan2(M1_END[0], M1_END[2]);
  const pt = (da: number, r: number, y: number): V => {
    const a = a0 + THREE.MathUtils.degToRad(da);
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  out.push({ t: 5.95, pos: pt(-12, 2.12, 1.98), look: [0, 2.75, 0], fov: 32, focus: 2.0, aperture: 0.0011 });
  out.push({ t: 6.55, pos: pt(-21, 2.02, 2.55), look: [0, 4.2, 0], fov: 34, focus: 2.1, aperture: 0.001 });
  const c1 = pt(-30, 1.9, 3.4);
  out.push({ t: PULL_T0, pos: c1, look: [0, 5.1, 0], fov: 36, focus: 2.15, aperture: 0.0009 });
  // 단 한 번의 빠른 물러남(1.4초): 낮게 내려가며 뒤로, 앞 두 석상 사이(문)를 지나 감속 도착
  const [gz, arrive, arriveLook] = portrait
    ? [GATE_Z_TALL, [-0.6, 6.9, 25] as V, [0, 12.6, -6] as V]
    : [GATE_Z, [-0.9, 6.9, 20.7] as V, [-0.05, 9.5, -6] as V];
  // 낮게(눈높이 2.5m) 뒤로 빠지며 문 두 석상이 화면 양 끝에서 위아래를 넘치는 크기로 들어오고(7.8–8.2), 마지막 0.6초에 감속하며 올라서서(크레인 업)
  // 두 석상이 화면 아래 양 모서리로 가라앉고 반원·92편이 드러난다
  out.push({ t: PASS, pos: [0, 2.45, gz - 2.5], look: [0, 4.4, -1], fov: portrait ? 52 : 50, aperture: 0, v: [-0.2, 0, 21], lv: [0, 0, -1.5] });
  out.push({ t: PASS + 0.42, pos: portrait ? [-0.3, 2.7, gz + 6.5] : [-0.3, 2.75, gz + 7.2], look: [0, 5.0, -2], fov: portrait ? 58 : 60, aperture: 0, v: [-0.5, 3.2, 10], lv: [0, 2.8, -2.5] });
  out.push({ t: ARRIVE, pos: arrive, look: arriveLook, fov: portrait ? 52 : 46, aperture: 0, v: [0.3, 0.06, 0.2], lv: [0.05, 0.05, -0.3] });
  // 와이드: 옆(오른쪽)으로 흐른다 → 이음까지 아주 느리게
  if (portrait) {
    out.push({ t: 10.4, pos: [-0.2, 7.0, 25.4], look: [0, 12.9, -6.5], fov: 54, aperture: 0 });
    out.push({ t: CARDS_AT, pos: [0.3, 7.1, 25.7], look: [0.05, 13.1, -7], fov: 54, aperture: 0 });
    out.push({ t: HANDOFF, pos: [0.55, 7.15, 25.85], look: [0.1, 13.2, -7], fov: 54, focus: 3, aperture: 0, v: [0.1, 0.03, 0.08] });
    out.push({ t: HANDOFF + 2, pos: [0.7, 7.2, 26.0], look: [0.1, 13.2, -7], fov: 54, focus: 3, aperture: 0 });
  } else {
    out.push({ t: 10.0, pos: [-0.45, 6.98, 20.9], look: [-0.02, 9.5, -6], fov: 46, aperture: 0 });
    out.push({ t: CARDS_AT, pos: [0.45, 7.04, 21.1], look: [0.03, 9.5, -6], fov: 46, aperture: 0 });
    out.push({ t: HANDOFF, pos: [0.85, 7.06, 21.2], look: [0.05, 9.5, -6], fov: 46, focus: 3, aperture: 0, v: [0.2, 0.02, 0.05] });
    out.push({ t: HANDOFF + 2, pos: [1.2, 7.07, 21.3], look: [0.06, 9.5, -6], fov: 46, focus: 3, aperture: 0 });
  }
  return out;
}

const WARM = new THREE.Color(0xfff0dc);
/** 등 뒤 윤곽 림(셰이더) 세기: level 1일 때 */
const RIM_EDGE = 4.5;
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
/** 석상마다 림 색 하나(WCS: 석상마다 다른 색 윤곽). 이브는 분홍 대신 보라(분홍 머리 채색 피규어로 읽혔다) */
const RIM_COLOR: Record<StatueId, number> = { illaoi: 0x34e0b4, marine: 0x4a86ff, steve: 0x86ff58, magnus: 0xff4632, eve: 0x9b72ff, spelunky: 0xffa63a };
/** 셰이더 윤곽 림(색) 배율 */
// 가는 관(땋은 머리·포니테일)·복셀 칸 모서리는 몸 전체가 윤곽이라 빛나는 줄(네온)이 됐다 → 낮게
const RIM_EDGE_GAIN: Record<StatueId, number> = { illaoi: 0.14, marine: 0.8, steve: 0.12, magnus: 0.28, eve: 0.09, spelunky: 0.5 };
/** 스폿 림(형태) 배율: 평평한 면이 많은 석상은 낮게 */
const RIM_SPOT: Record<StatueId, number> = { illaoi: 0.5, marine: 0.7, steve: 0.55, magnus: 1.0, eve: 1.0, spelunky: 0.7 };
const uniformsOf = (m: THREE.Mesh | null) => (m?.material as THREE.Material | undefined)?.userData.uniforms as StoneUniforms | undefined;

export const O4_08: Opening = {
  id: 'O4-08',
  handoffAt: HANDOFF,
  pickableAt: HANDOFF + 0.5,
  holdAt: CARDS_AT - 0.1,
  warmTimes: [3.0, 6.1, 7.6, 8.0, 8.4, 9.6, 11.0, 12.4],
  allPostersWindow: [8.8, CARDS_AT],
  placement: (portrait) => (portrait ? PLACE_TALL : PLACE),
  setup(kit) {
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const rimCol = new THREE.Color(RIM_COLOR[id]);
      // 림: 석상마다 색 하나. 등 뒤 '위'에서 좁게(윤곽을 판다). 스폿 빛 자체는 흰빛 쪽으로 눌러 면이 색으로 물들지 않게 하고(손질: 분홍 머리·청록 촉수),
      // 색은 셰이더 윤곽 림(uRimCol)이 맡는다. 둘째 림은 반대쪽 뒤 따뜻한 흰빛 약하게
      const sc = s.mesh?.scale.x ?? 1;
      const h = s.def.height * sc;
      s.rim.color.copy(rimCol).lerp(WARM, 0.85);
      s.rim.position.set(s.def.rimSide * 1.3 * sc, s.plinthTop + h * 1.55, -3.3 * sc);
      s.rim.target.position.set(-s.def.rimSide * 0.15 * sc, s.plinthTop + h * 0.62, 0.2 * sc);
      s.rim.angle = 0.27;
      s.rim.penumbra = 0.7;
      s.rim2.color.copy(WARM);
      s.rim2.angle = 0.3;
      s.key.color.copy(WARM);
      s.rimBase = 380 * RIM_SPOT[id];
      const u = uniformsOf(s.mesh);
      if (u && s.mesh) {
        // 어두운 돌 하나(여섯 모두 같은 바탕, 붉은 기·푸른 기 없이 중성 짙은 회색). 키를 거의 끄므로 바탕은 조금 밝게
        u.uStone.value.set(0.074, 0.07, 0.066).multiplyScalar(1.9);
        u.uGoldEnv.value = 0.85;
        u.uGoldRough.value = 0.26;
        // 망치 자국은 일라오이 신상에만(r3 심사 2: 금마다 같은 셀 무늬가 반복)
        u.uHam.value = id === 'illaoi' ? 0.12 : 0;
        const c = rimCol.clone().multiplyScalar(RIM_EDGE_GAIN[id]);
        u.uRimCol.value.set(c.r, c.g, c.b);
        u.uRimDir.value.set(s.def.rimSide * 0.65, 0.3, -1).normalize();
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
    metalRing(kit);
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
    const ring = metalRing(kit);
    if (ring) ring.visible = false;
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
    // 손질: 트로피 키를 올려 주인공 순위를 되돌린다(0.8 → 1.05)
    const wideLights = portrait ? 0.5 : 1.05;
    g.lights = lerp(lerp(1, 0.03, macroIn), wideLights, macroOut);
    // 링: 와이드에서는 가는 빛 선(헤일로) 대신 두께 있는 금속 링(손질: 2D 선 장식으로 읽혔다)
    g.halo = (1 - macroIn) * (1 - wide) + 0.12 * wide;
    const ring = metalRing(kit);
    if (ring) {
      ring.visible = wide > 0.001;
      (ring.material as THREE.MeshPhysicalMaterial).opacity = wide;
      (ring.material as THREE.MeshPhysicalMaterial).transparent = wide < 0.999;
    }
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
    // 매크로 키(띠): 띠 왼쪽 앞 위에서 낮게. 띠 위 받침 테가 흰 줄로 날지 않게 낮은 세기.
    // 손질: 한 키를 띠 → 기둥으로 옮기던 5.3–6.5에 화면이 꺼졌고(키가 띠를 떠남), 옮기는 중간에 비틀린 면 하나가 흰 섬광이 됐다(6.1).
    // → 띠 키는 제자리에 두고 화면에서 띠가 빠지는 만큼 줄이며, 기둥은 둘째 키(kit.burst 광원을 기둥 키로 씀: 오른쪽 뒤 낮은 데서 비껴)가 겹쳐 받는다
    kit.macroKey.angle = 0.2;
    kit.macroKey.position.set(...rotY([-1.53, 3.16, 2.68], ROT));
    kit.macroKey.target.position.set(...rotY([0.5, 1.76, 1.08], ROT));
    kit.macroKey.target.updateMatrixWorld();
    const bandOut = sm(5.9, 6.7, t);
    kit.macroKeyLevel = 0.34 * (1 - 0.6 * bandOut);
    const pillar = sm(5.45, 6.35, t) * (1 - sm(PULL_T0 + 0.05, PASS, t));
    const bk = kit.burst;
    bk.position.set(4.5, 4.0, -3);
    bk.target.position.set(0, 4.5, 0);
    bk.target.updateMatrixWorld();
    bk.angle = 0.22;
    bk.penumbra = 0.85;
    bk.distance = 30;
    bk.decay = 1.4;
    // 기둥에서는 라이트 카드 반사가 비틀린 면 하나에 몰려 흰 섬광이 됐다 → 낮춘다
    kit.macroEnvLevel = lerp(0.55, 0.62, bandOut);
    // 매크로 반사 환경(라이트 카드)이 단 대리석 클리어코트에 흰 빛 막대로 비쳤다
    kit.daisEnv = 1 - 0.97 * macro;
    kit.exposure = 1;
    // 대기: 금·호박빛 한 색조. 물러나며 오른다(석상이 그 앞에 실루엣으로 떨어진다)
    kit.backdrop.level = 0.15 * sm(5.0, 7.0, t) + 0.55 * sm(PULL_T0 - 0.4, ARRIVE - 0.3, t) - 0.15 * sm(10, 11.6, t);
    // 기둥 키(burst 광원): 매크로 키와 같은 세기 기준(150 × 0.3), 매크로 노출이 풀리면 같이 꺼진다
    kit.burst.intensity = 150 * 0.62 * pillar * macro;
    kit.fill.intensity = 0.06 * wide;
    stageLights(kit, wide);

    // 석상: 물러나기 전에는 숨김(카메라 뒤라 보이지도 않는다). 앞 둘(문)은 지나는 동안 림이 켜지고, 남은 넷은 0.4초 간격으로 키를 받는다
    showStatues(kit, t >= PULL_T0);
    floorMatte(kit, t >= PASS);
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const u = uniformsOf(s.mesh);
      if (GATE.includes(id)) {
        // 문 둘: 화면 끝에 들어오는 7.35–7.75에 림이 켜짐(1.1) → 도착하며 0.75로 가라앉음. 정면 키는 끈다(윤곽만 남은 실루엣)
        const ign = sm(7.3, 7.7, t);
        const level = ign * lerp(1.1, 0.75, sm(8.4, 9.4, t));
        s.rimLevel = level;
        s.keyLevel = 0.04 * ign;
        s.glowLevel = 0;
        if (s.mesh) (s.mesh.material as THREE.MeshStandardMaterial).envMapIntensity = 0.15;
        if (u) u.uRimAmt.value = RIM_EDGE * level;
      } else {
        const i = REVEAL.indexOf(id);
        const t0 = REVEAL_T0 + i * REVEAL_GAP;
        const on = sm(t0, t0 + 0.3, t);
        // 와이드의 사건: 어둠 속 돌 덩어리가 하나씩 색 윤곽으로 깨어난다(켜지는 순간 1.35까지 튀었다가 1.0으로).
        // 정면 키는 아주 약하게(돌 결만), 바탕은 대기에 묻힌 실루엣
        const flare = Math.exp(-Math.pow((t - t0 - 0.35) / 0.35, 2));
        const level = lerp(0.06 * sm(PASS, ARRIVE, t), 1.0, on) + 0.35 * flare * on;
        s.rimLevel = level;
        s.keyLevel = 0.09 * on;
        s.glowLevel = 0;
        if (s.mesh) (s.mesh.material as THREE.MeshStandardMaterial).envMapIntensity = lerp(0.2, 0.55, on);
        if (u) u.uRimAmt.value = RIM_EDGE * level;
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
      // 점등은 트로피 머리에서 바깥으로 퍼진다(시선을 트로피 → 벽으로)
      const origin = new THREE.Vector3(0, 7.2, 0);
      waveIn(f, t, origin, portrait);
      // 손질: 1.3은 벽이 트로피보다 시선을 끌었다 → 0.9
      f.uniforms.level.value = 0.9;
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

/** 와이드: 무대 앞 채움 점광(0, 5, 13)이 석상 앞면을 회색 점토로 비췄다 → 낮추고, 트로피 위 좁은 키를 올린다(트로피 주인공).
 *  무대가 이번 프레임 세기를 정한 뒤(kit.update 앞) 곱한다 */
let lightRec: { kit: OpeningKit; fill: THREE.PointLight | null; key: THREE.SpotLight | null } | null = null;
function stageLights(kit: OpeningKit, wide: number) {
  if (lightRec?.kit !== kit) {
    let fill: THREE.PointLight | null = null;
    let key: THREE.SpotLight | null = null;
    for (const o of kit.ctx.scene.children) {
      const l = o as THREE.Light;
      if ((l as THREE.PointLight).isPointLight && Math.abs(l.position.z - 13) < 0.01 && Math.abs(l.position.y - 5) < 0.01) fill = l as THREE.PointLight;
      if ((l as THREE.SpotLight).isSpotLight && Math.abs(l.position.y - 18) < 0.01 && Math.abs(l.position.z - 7) < 0.01) key = l as THREE.SpotLight;
    }
    lightRec = { kit, fill, key };
  }
  if (lightRec.fill) lightRec.fill.intensity *= 1 - 0.7 * wide;
  if (lightRec.key) lightRec.key.intensity *= 1 + 0.35 * wide;
}

/** 트로피 뒤 헤일로 자리에 같은 호의 두께 있는 금속 링(관 반지름 0.085m, 단면이 둥근 금). kit마다 한 번 만든다 */
let ringRec: { kit: OpeningKit; mesh: THREE.Mesh } | null = null;
function metalRing(kit: OpeningKit): THREE.Mesh | null {
  if (ringRec?.kit === kit) return ringRec.mesh;
  const halo = kit.ctx.halo;
  const src = halo.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const arc = (src?.geometry as THREE.TorusGeometry | undefined)?.parameters?.arc;
  if (!arc) return null;
  const geo = new THREE.TorusGeometry(4.5, 0.085, 20, 300, arc);
  geo.rotateZ(Math.PI / 2 - arc / 2);
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace),
    metalness: 1,
    roughness: 0.32,
    clearcoat: 0.3,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'o408-metal-ring';
  mesh.visible = false;
  halo.add(mesh);
  ringRec = { kit, mesh };
  return mesh;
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
