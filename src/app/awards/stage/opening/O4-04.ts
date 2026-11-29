// 오프닝 4차 O4-04 "역광 한 방에서 시작: 실루엣 → 돌 → 금" (약 15초, 시작하기 → 첫 판). 손질판(비평 critique.md 고칠 목록 1~8).
// 근거: research4/synthesis.md O4-04 절, cand4/O4-04/critique.md, 포켓몬 WCS 2022 석상 구간(부분 → 얼굴 → 모두 모인 와이드).
//   0.0–0.5   위촉장이 닫히는 동안 무대 조명·벽·헤일로가 내려간다(입장 카메라 그대로)
//   0.5–2.0   어둠 속 컷 → 낮은 와이드. 트로피 뒤 위 역광 + 좁은 수평선 하늘이 열려 트로피와 석상 여섯이 실루엣으로 선다
//   2.0–4.85  근접 셋(컷): 일라오이 금 신상 → 해병 바이저 → 스티브 곡괭이. 컷마다 낮은 옆 키가 그 석상에 들어와 금 끝이 반짝인다
//             (가로 화면 = 0.95초씩. 세로 화면도 같은 근접)
//   4.85–7.6  와이드 한 번(가로): 키가 다 들어온 석상 + 석상 머리 위 원통 띠 92편이 아래 줄부터 켜진다
//             세로: 석상 와이드 대신 92편 높은 띠를 아래에서 위로 틸트하며 훑는다
//   7.6–8.6   트로피 머리(꿀붕이 금 조각)로 밀고 들어간다. 92편 띠는 트로피 둘레 고리로 내려와 매크로 뒤 흐린 빛이 된다
//   8.6–11.6  머리 매크로 → 비틀린 기둥을 타고 내려오는 느린 틸트
//   11.6–13.8 받침 '2026 · YASIRO GAME AWARDS' 각인 띠 매크로 drift
//   13.8–15.2 뒤 고리(92편)에서 첫 판 두 장이 밝아지며 빠져나와 각인 띠 앞(카드 자리)으로 온다. 초점 띠 → 카드. 15.2에 DOM 카드
// 빛은 결과만 보인다(화면 안 광원·흰 섬광·2D 효과 없음).
import * as THREE from 'three';
import { CameraPath, EASE, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, layoutCylinder, layoutRing } from './index';
import type { StatuePlacement } from './index';

type V = [number, number, number];

/** 화면 사각형(px, 캔버스 기준)과 캔버스 크기 */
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
  /** 이음 준비가 끝났나(대진 도착 + 카드 자리 잼). 아니면 마지막 drift를 늘려 기다린다 */
  ready: boolean;
}

/** 비트 시각(오프닝 시계, 초) */
const T = {
  down: 0.5,
  close1: 2.0,
  close2: 2.95,
  close3: 3.9,
  wide2: 4.85,
  push: 7.6,
  head: 8.6,
  headEnd: 9.5,
  column: 10.6,
  engrave: 11.6,
  handoff0: 13.8,
  handoff: 15.2,
};

export const O4_04 = {
  id: 'O4-04',
  /** DOM 카드가 겹쳐 나타나는 시각(오프닝 시계) */
  handoffAt: T.handoff,
  /** 대진을 기다리기 시작하는 시각(각인 drift 안) */
  holdAt: 13.0,
  length: T.handoff,
};

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 가로 배치(손질): 트로피(꼭대기 7.76m)가 가장 높게, 석상은 높이·거리를 달리해 진열장 일렬을 깬다.
 *  단상(바닥 계단 x ±9, z −5.9..5.1) 밖에 선다. 앞 전경은 일라오이(왼쪽) 하나만 크게, 스펠렁키는 오른쪽 앞 낮게 */
const RING_LOW: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-7.0, 0, 6.5], scale: 0.9, plinth: 0.45, base: 'pedestal' },
  spelunky: { pos: [10.5, 0, 1.6], scale: 0.95, plinth: 0.85, base: 'pedestal' },
  steve: { pos: [-10.4, 0, -5.6], scale: 0.86, plinth: 1.35, base: 'pedestal' },
  marine: { pos: [10.0, 0, -6.6], scale: 1.02, plinth: 0.6, base: 'pedestal' },
  magnus: { pos: [-4.9, 0, -9.4], scale: 1.08, plinth: 0.35, base: 'pedestal' },
  eve: { pos: [3.9, 0, -11.4], scale: 1.22, plinth: 1.75, base: 'pedestal' },
};

/** 세로 배치: 실루엣 와이드에서 트로피 양옆 단 위 둘(일라오이·스펠렁키), 뒤 넷. 근접 컷이 주라 와이드 크기는 덜 중요하다 */
const TALL: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-3.25, 1.6, 0.5], scale: 0.72, plinth: 0.3, base: 'pedestal' },
  spelunky: { pos: [3.3, 1.6, 0.3], scale: 0.76, plinth: 0.3, base: 'pedestal' },
  steve: { pos: [-5.6, 0, -7.0], scale: 0.85, plinth: 1.2, base: 'pedestal' },
  magnus: { pos: [-2.5, 0, -8.8], scale: 1.0, plinth: 0.4, base: 'pedestal' },
  eve: { pos: [2.7, 0, -9.4], scale: 1.12, plinth: 1.35, base: 'pedestal' },
  marine: { pos: [5.6, 0, -7.2], scale: 1.0, plinth: 0.8, base: 'pedestal' },
};

export function placementFor(portrait: boolean): Record<StatueId, StatuePlacement> {
  return portrait ? TALL : RING_LOW;
}

/** 석상마다 림 색 하나(+ 따뜻한 키 하나, WCS 문법). 일라오이 청록은 네온으로 읽혀 낮은 비취색으로 */
const RIM_COLOR: Partial<Record<StatueId, number>> = { illaoi: 0x9aa890 };
const RIM_TRIM: Partial<Record<StatueId, number>> = { illaoi: 0.45 };

/** 근접 셋: 석상, 구도('part' | 'face'), 보는 점(석상 로컬, 배율 전, 받침 윗면 원점) */
const CLOSE: { id: StatueId; at: number; end: number; cam: V; look: V; key: number }[] = [
  // 일라오이: 높이 든 금 신상과 주먹을 아래 옆에서(얼굴은 화면 밖)
  { id: 'illaoi', at: T.close1, end: T.close2, cam: [0.55, 3.95, 1.75], look: [-1.0, 4.85, 0.15], key: 0.42 },
  // 해병: 금 바이저 + 부푼 어깨 갑옷 끝단(3/4 옆에서)
  { id: 'marine', at: T.close2, end: T.close3, cam: [1.75, 3.05, 1.95], look: [0.3, 3.38, 0.25], key: 0.6 },
  // 스티브: 곡괭이 금 머리
  { id: 'steve', at: T.close3, end: T.wide2, cam: [1.95, 4.1, 2.1], look: [0.75, 5.0, 0.3], key: 0.7 },
];

/** 키가 들어오는 순서(근접 셋은 제 컷에서, 나머지는 그 사이 화면 밖에서) */
const KEY_AT: Record<StatueId, number> = { illaoi: T.close1, marine: T.close2, steve: T.close3, spelunky: 2.4, magnus: 3.3, eve: 4.2 };
/** 키 세기(손질: 0.55 → 0.85. 돌 결·AO가 보이게) */
const KEY = 0.85;

/** 92편 원통: 가로 = 석상 머리 위 띠(R17, 5줄), 세로 = 트로피 뒤 높은 띠(12줄 × 8)를 틸트로 훑는다 */
export function posterLayout(n: number, portrait: boolean): Slot[] {
  if (portrait) return layoutCylinder(n, { radius: 12, rows: 12, arc: 0.78, size: 1.1, center: new THREE.Vector3(0, 0, 4), y0: 8.8, eye: 8, lean: 0.25, depth: 0.25, tilt: 0.04 });
  return layoutCylinder(n, { radius: 17, rows: 5, arc: 2.5, size: 2.05, center: new THREE.Vector3(0, 0, -3), y0: 11.8, eye: 2, lean: 0.35, depth: 0.35, tilt: 0.04 });
}

/** 매크로 뒤 고리: 92편이 트로피 둘레(반경 9.5)로 내려와 안쪽(트로피)을 본다. 매크로 화면 뒤 흐린 빛 */
function ringLayout(n: number): Slot[] {
  return layoutRing(n, { radius: 13, rows: 3, y0: 2.2, rowGap: 2.1, size: 1.4, inward: true, phase: 0.08 });
}

// 카메라 키(가로)
const WIDE: CamKey & { pos: V; look: V } = { t: T.down, pos: [0, 2.0, 15], look: [0, 4.4, 0], fov: 52, focus: 15, aperture: 0 };
const WIDE2: CamKey & { pos: V; look: V } = { t: T.wide2, pos: [0, 2.1, 14.4], look: [0, 4.6, 0], fov: 52, focus: 15, aperture: 0 };
const WIDE2_END: V = [0, 2.25, 13.2];
/** 받침 '2026' 띠를 비스듬히(공통 가드: 띠 오른쪽으로 0.15rad 돌린 구도, aperture 0.0012) */
const MACRO1: CamKey & { pos: V; look: V } = { t: 0, pos: [1.62, 1.9, 1.55], look: [0.62, 1.75, 0.98], fov: 30, focus: 1.12, aperture: 0.0012 };
const lerpV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const orbitY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// 카메라 키(세로): 화각을 키에 굽는다(portraitFov 1)
const WIDE_T: CamKey & { pos: V; look: V } = { t: T.down, pos: [0, 1.7, 12.8], look: [0, 4.9, 0], fov: 64, focus: 13, aperture: 0 };
/** 세로 92편 훑기: 아래 줄에서 위 줄로 */
// 트로피 머리 위로 띠를 올리고(y 8.8~28) 카메라가 올라가며 고개를 든다: 처음엔 아래 줄이 트로피 머리 뒤, 끝에는 모두 보인다
const SWEEP_T0: CamKey & { pos: V; look: V } = { t: T.wide2, pos: [0, 5.2, 11.5], look: [0, 12.5, -8], fov: 64, focus: 20, aperture: 0 };
const SWEEP_T1: V = [0, 9.5, 11];
const SWEEP_LOOK1: V = [0, 18.8, -8];

/** 뒤 하늘 열림 세기(키트 backdrop.level)·수평선 띠 좁기 */
const SKY = 0.6;
const SKY_SHARP = 9;
/** 매크로 동안 무대 트로피 조명(0.03이면 띠 앞면이 거의 검었다) */
const MACRO_LIGHTS = 0.16;

/** 카드 평면 거리(m): 각인 띠(약 1.1m)보다 앞. 초점이 띠 → 카드로 넘어가 띠가 흐려진다 */
const CARD_D = 0.72;

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  path: CameraPath;
  layout: Slot[];
  ring: Slot[];
  /** 고리 자리를 첫 판 두 편에 맞춰 바꿨나(이음 때 두 장이 화면 안 고리에서 빠져나오게) */
  ringPair: string;
  cardsKey: string;
  cards: [Slot | null, Slot | null] | null;
  /** 이음 끝 카메라 자리 */
  handCam: THREE.Vector3 | null;
  keyHome: Map<StatueId, THREE.Vector3>;
  rimHome: Map<StatueId, [THREE.Color, THREE.Color]>;
  /** 트로피 꼭대기·바닥 y(월드) */
  top: number;
  base: number;
}
let cache: Cache | null = null;

function buildPath(kit: OpeningKit, portrait: boolean, top: number, base: number): CameraPath {
  const H = T.handoff;
  const dy = base - 1.6;
  const m1: CamKey & { pos: V; look: V } = { ...MACRO1, pos: [MACRO1.pos[0], MACRO1.pos[1] + dy, MACRO1.pos[2]], look: [MACRO1.look[0], MACRO1.look[1] + dy, MACRO1.look[2]] };
  // 각인 drift 끝: 트로피 축을 따라 0.3rad 더 돈다
  const engEnd = orbitY(m1.pos, -0.3);
  const engEndLook = orbitY(m1.look, -0.3);
  const macroFov = portrait ? 50 : 30;
  // 트로피 머리(꿀붕이): 꼭대기에서 0.75m 아래를 옆 앞에서 2m. 머리 → 기둥 → 받침으로 내려온다
  const headY = top - 0.78;
  const headA: V = orbitY([0.0, headY + 0.1, 3.0], 0.34);
  const headB: V = orbitY([0.0, headY - 0.1, 2.8], 0.16);
  // 기둥: 카메라보다 1m 아래를 내려다봐 비틀린 결이 원근으로 흐른다(정면으로 보면 평평한 금 판이었다)
  const midY = (headY + base) / 2;
  const colPos: V = orbitY([0.0, midY + 0.7, 3.6], 0.32);
  const colLook: V = [0, midY - 0.1, 0];
  const keys: CamKey[] = [];
  const W = portrait ? WIDE_T : WIDE;
  keys.push({ ...W, t: T.down, cut: true });
  keys.push({ ...W, t: T.close1 - 0.01, pos: lerpV(W.pos, [0, W.pos[1] + 0.05, W.pos[2] - 0.5], 1), ease: EASE.linear });
  // 근접 셋: 컷마다 0.95초, 보는 점으로 6% 밀고 들어간다
  for (const c of CLOSE) {
    const s = kit.statues[c.id];
    if (!s) continue;
    const p0 = s.focus(c.cam).toArray() as V;
    const lk = s.focus(c.look).toArray() as V;
    const fov = portrait ? 50 : 34;
    const focus = Math.hypot(p0[0] - lk[0], p0[1] - lk[1], p0[2] - lk[2]);
    keys.push({ t: c.at, pos: p0, look: lk, fov, focus, aperture: 0.0009, cut: true });
    keys.push({ t: c.end - 0.01, pos: lerpV(p0, lk, 0.08), look: lk, fov, focus: focus * 0.92, aperture: 0.0009, ease: EASE.linear });
  }
  if (portrait) {
    // 92편 높은 띠를 아래에서 위로 훑는다(석상 와이드 대신)
    keys.push({ ...SWEEP_T0, cut: true });
    keys.push({ ...SWEEP_T0, t: 6.4, pos: lerpV(SWEEP_T0.pos, SWEEP_T1, 0.55), look: lerpV(SWEEP_T0.look, SWEEP_LOOK1, 0.6), ease: EASE.linear });
    keys.push({ ...SWEEP_T0, t: T.push, pos: SWEEP_T1, look: SWEEP_LOOK1, ease: EASE.linear });
  } else {
    keys.push({ ...WIDE2, cut: true });
    // 92편이 켜질 때 고개를 든다(석상 머리 위 띠가 화면 위에서 잘리지 않게)
    keys.push({ ...WIDE2, t: 5.6, pos: lerpV(WIDE2.pos, WIDE2_END, 0.25), ease: EASE.linear });
    keys.push({ ...WIDE2, t: 6.7, pos: lerpV(WIDE2.pos, WIDE2_END, 0.65), look: [0, 7.3, 0], ease: EASE.inOut });
    keys.push({ ...WIDE2, t: T.push, pos: WIDE2_END, look: [0, 7.4, 0], ease: EASE.linear });
  }
  // 트로피 머리로 밀고 들어가 감속 도착 → 머리 앞 느린 drift
  keys.push({ t: T.head, pos: headA, look: [0, headY, 0], fov: macroFov, focus: 3.0, aperture: 0.0026, ease: EASE.out });
  keys.push({ t: T.headEnd, pos: headB, look: [0, headY - 0.12, 0], fov: macroFov, focus: 2.8, aperture: 0.0026, ease: EASE.linear });
  // 비틀린 기둥을 타고 내려온다(가속 → 감속, 받침 각인에 내려앉는다)
  keys.push({ t: T.column, pos: colPos, look: colLook, fov: macroFov, focus: 3.6, aperture: 0.0024, ease: EASE.in });
  keys.push({ ...m1, t: T.engrave, fov: macroFov, ease: EASE.out });
  keys.push({ ...m1, t: T.handoff0, pos: engEnd, look: engEndLook, fov: macroFov, ease: EASE.drift });
  // 이음: 거의 서고 초점이 카드 평면으로 넘어간다. 대진을 기다리면 rate가 이 구간을 늘린다
  keys.push({ ...m1, t: H, pos: orbitY(engEnd, -0.05), look: orbitY(engEndLook, -0.05), fov: macroFov, focus: CARD_D, aperture: 0.0012, ease: EASE.out });
  keys.push({ ...m1, t: H + 3, pos: orbitY(engEnd, -0.08), look: orbitY(engEndLook, -0.08), fov: macroFov, focus: CARD_D, aperture: 0.0012, ease: EASE.linear });
  return new CameraPath(keys);
}

/** DOM 카드 사각형 → 이음 시각 카메라 앞 D m 평면의 판 자리. 그림 면(판 폭 0.94배)이 카드 그림 상자와 같게 */
function cardSlots(kit: OpeningKit, path: CameraPath, rects: NonNullable<OpeningRun['rects']>): [Slot, Slot] {
  const D = CARD_D;
  const cam = cameraAt(kit, path, T.handoff, rects.vw / rects.vh);
  const fwd = new THREE.Vector3();
  cam.getWorldDirection(fwd);
  const worldH = 2 * D * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const one = (r: CardRect): Slot => {
    const nx = ((r.x + r.w / 2) / rects.vw) * 2 - 1;
    const ny = 1 - ((r.y + r.h / 2) / rects.vh) * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = cam.position.clone().addScaledVector(dir, D / dir.dot(fwd));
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

/** 고리에서 이음 카메라에 보이는(트로피에 가리지 않는) 자리 중 카드 두 장 쪽에 가장 가까운 둘을 첫 판 두 편에 준다 */
function assignRingPair(c: Cache, kit: OpeningKit, pair: [number, number], rects: OpeningRun['rects']) {
  const aspect = rects ? rects.vw / rects.vh : kit.ctx.camera.aspect;
  const cam = cameraAt(kit, c.path, T.handoff0, aspect);
  const targets = rects
    ? [rects.a, rects.b].map((r) => new THREE.Vector2(((r.x + r.w / 2) / rects.vw) * 2 - 1, 1 - ((r.y + r.h / 2) / rects.vh) * 2))
    : [new THREE.Vector2(-0.35, 0.1), new THREE.Vector2(0.35, 0.1)];
  const used = new Set<number>();
  const ray = new THREE.Raycaster();
  pair.forEach((idx, j) => {
    if (idx < 0) return;
    let best = -1;
    let bestD = 1e9;
    c.ring.forEach((sl, i) => {
      if (used.has(i)) return;
      const n = sl.p.clone().project(cam);
      if (n.z > 1 || Math.abs(n.x) > 0.9 || Math.abs(n.y) > 0.9) return;
      // 트로피(받침·기둥)에 가린 자리는 빼다(빠져나오는 순간이 보이지 않았다)
      const d0 = sl.p.clone().sub(cam.position);
      ray.set(cam.position, d0.clone().normalize());
      ray.far = d0.length() - 0.5;
      if (ray.intersectObject(kit.ctx.trophy, true).length) return;
      // 트로피 기둥(화면 가운데 세로 띠)에 가리지 않게, 카드 쪽 위로 조금 띄운다
      const d = Math.hypot(n.x - targets[j].x * 1.15, n.y - (targets[j].y + 0.25));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0 || best === idx) return;
    used.add(best);
    const tmp = c.ring[idx];
    c.ring[idx] = c.ring[best];
    c.ring[best] = tmp;
  });
}

/** 매 프레임. run은 앱이 채운다 */
export function choreographO404(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = kit.portrait;
  if (!cache || cache.kit !== kit || cache.portrait !== portrait) {
    const box = new THREE.Box3().setFromObject(kit.ctx.trophy);
    const top = Number.isFinite(box.max.y) && box.max.y > 3 ? box.max.y : 7.76;
    const base = Number.isFinite(box.min.y) && box.max.y > 3 ? box.min.y : 1.6;
    const keyHome = new Map<StatueId, THREE.Vector3>();
    const rimHome = new Map<StatueId, [THREE.Color, THREE.Color]>();
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      keyHome.set(id, s.key.position.clone());
      const rc = RIM_COLOR[id];
      if (rc !== undefined) {
        s.rim.color.set(rc).lerp(new THREE.Color(0xffffff), 0.18);
        if (s.glow.material instanceof THREE.ShaderMaterial) s.glow.material.uniforms.color.value.set(rc);
      }
      rimHome.set(id, [s.rim.color.clone(), new THREE.Color(rc ?? s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4)]);
    }
    const n = kit.posters?.count ?? 0;
    cache = {
      kit,
      portrait,
      path: buildPath(kit, portrait, top, base),
      layout: n ? posterLayout(n, portrait) : [],
      ring: n ? ringLayout(n) : [],
      ringPair: '',
      cardsKey: '',
      cards: null,
      handCam: null,
      keyHome,
      rimHome,
      top,
      base,
    };
  }
  const c = cache;
  const g = kit.ctx.gains;

  // ── 무대(입장 재료): 0.5초 동안 내려간다 ──
  const down = smooth(0, T.down, t);
  const macro = smooth(T.push + 0.2, T.head - 0.1, t);
  g.wall = 1 - down;
  g.beams = 1 - down;
  g.dust = 1 - down;
  g.halo = 1 - down;
  g.haze = mix(1, 0.25, down) * (1 - macro);
  // 트로피 조명: 실루엣 0.05 → 와이드에서 금이 읽히게 0.24 → 매크로 0.16
  const trophyLift = smooth(T.wide2 - 0.1, T.wide2 + 0.6, t);
  // 머리·기둥 매크로는 무대 조명을 거의 끈다(둥근 머리에 무대 스포트가 흰 얼룩 여럿으로 맺혔다). 각인 띠에서 0.16
  const onBand = smooth(T.engrave - 0.35, T.engrave + 0.4, t);
  g.lights = mix(mix(1, 0.05, down), mix(0.05, 0.24, trophyLift), down) * (1 - macro) + mix(0, MACRO_LIGHTS, onBand) * macro;
  kit.stairEdge = mix(1, 0, down) + 0.25 * trophyLift * (1 - macro);
  // 바닥 반사판이 열린 하늘을 비춰 밝은 얼룩 → 와이드 동안 반사 없음
  kit.floorReflect = mix(1, 0, down);
  kit.bloomThreshold = 1.2;
  // 석상 비트 −0.5EV, 매크로는 키트가 따로 −30%
  kit.exposure = mix(mix(1, 0.72, down) + 0.1 * smooth(T.wide2, T.wide2 + 0.4, t), 1, macro);
  kit.macro = macro;
  // 머리·기둥 매크로는 긴 라이트 카드 반사로 금을 읽힌다(무대 조명은 위 g.lights에서 0)
  kit.envLevel = mix(1, mix(0.12, 0.5, trophyLift), down) * mix(1, 1.5, smooth(T.push, T.head, t) * (1 - smooth(T.column, T.engrave, t)));
  kit.marbleEnv = mix(mix(1, 0.35, down), 0.05, macro);
  kit.camera.portraitFov = 1;
  kit.macroKeyGain = mix(0.2, 0.14, onBand);
  // 기둥 근접에서 주조 결이 얼룩진 판으로 보였다 → 머리·기둥은 약하게, 각인 띠에서 제 세기
  kit.castLevel = mix(0.35, 1, onBand);
  // 매크로 뒤 92편은 크게 흐린 빛으로(최대 흐림 0.012에서는 글자가 읽혀 매크로를 어지럽혔다)
  kit.maxBlur = mix(0.012, 0.03, macro);
  kit.macroKey.angle = 0.16;
  kit.macroKey.penumbra = 0.6;
  kit.ctx.halo.visible = t < T.down;
  if (kit.engraving) kit.engraving.visible = t > T.wide2;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.fill.intensity = 0;

  // ── 카메라 ──
  kit.camera.path = t < T.down ? null : c.path;
  if (t < T.down) kit.camera.last = null;

  // ── 역광 한 방: 트로피 뒤 낮은 곳에서 카메라 쪽 위로 좁게(화면 밖 스포트 하나) ──
  const burstUp = smooth(T.down, 1.4, t);
  const burstDown = smooth(1.6, T.close1 + 0.3, t);
  kit.burst.position.set(0, 9, -21);
  kit.burst.target.position.set(0, 10, 8);
  kit.burst.target.updateMatrixWorld();
  kit.burst.angle = 0.22;
  kit.burst.penumbra = 1;
  // 와이드 둘째에서는 실루엣 가장자리만 다시 조금(석상이 뒤 어둠과 떨어지게)
  const wide2On = portrait ? 0 : smooth(T.wide2, T.wide2 + 0.3, t) * (1 - smooth(T.push, T.push + 0.6, t));
  kit.burst.intensity = (portrait ? 480 : 560) * burstUp * (1 - 0.55 * burstDown) * (t < T.close1 ? 1 : 0) + 220 * wide2On;
  // 뒤 하늘: 수평선 쪽만 좁게 열린다(손질: 화면 위 절반이 평평한 보라로 덮였다 → 띠를 좁히고 세기를 낮춤)
  kit.backdrop.low.setRGB(0.46, 0.32, 0.66);
  kit.backdrop.high.setRGB(0.01, 0.015, 0.03);
  kit.backdrop.sharp = SKY_SHARP;
  const skyWide = t < T.close1 ? SKY * burstUp * (1 - 0.3 * burstDown) : t < T.wide2 ? SKY * 0.55 : SKY * 0.5 * (1 - smooth(T.push - 0.2, T.push + 0.6, t));
  kit.backdrop.level = skyWide;

  // ── 석상: 실루엣으로 동시에 → 근접 컷마다 그 석상에 낮은 옆 키 → 와이드에서 모두 ──
  const statuesOn = t >= T.down && macro < 0.6 && !(portrait && t >= T.wide2);
  const close = CLOSE.find((cl) => t >= cl.at && t < cl.end);
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    kit.showStatue(id, statuesOn);
    const at = KEY_AT[id];
    const k = smooth(at, at + 0.35, t);
    const home = c.keyHome.get(id)!;
    if (close && close.id === id) {
      // 낮은 옆 키: 카메라에서 보는 점을 축으로 75° 돈 자리, 보는 점보다 조금 낮게(금 모서리에 스펙큘러가 맺힌다)
      const look = s.focus(close.look);
      const cam = s.focus(close.cam);
      const dir = cam.clone().sub(look);
      dir.y = 0;
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), s.def.rimSide * -1.3);
      const kp = look.clone().addScaledVector(dir, 4.2);
      kp.y = look.y + 0.25;
      s.group.worldToLocal(kp);
      s.key.position.copy(kp);
      const kt = s.group.worldToLocal(look.clone());
      s.key.target.position.copy(kt);
      s.key.angle = 0.42;
    } else {
      s.key.position.copy(home);
      s.key.target.position.set(0, s.plinthTop + s.def.height * 0.6 * (s.mesh?.scale.x ?? 1), 0);
      s.key.angle = 0.34;
    }
    s.key.target.updateMatrixWorld();
    // 와이드 둘째는 키를 조금 더(작게 보여 돌 결이 묻혔다)
    s.keyLevel = (statuesOn ? 1 : 0) * KEY * k * (close && close.id === id ? close.key : 1 + 0.25 * smooth(T.wide2, T.wide2 + 0.3, t));
    // 금 거칠기 낮춤: 거친 금은 옆 키를 넓게 받아 면 전체가 하얗게 탔다(바이저·곡괭이) → 매끈하면 모서리에만 맺힌다
    const u = (s.mesh?.material as THREE.MeshStandardMaterial | undefined)?.userData.uniforms as { uGoldRough: { value: number } } | undefined;
    if (u) u.uGoldRough.value = 0.17;
    // 밀고 들어갈 때 림을 먼저 끈다(대리석에 비친 색 점광이 화면 안 광원처럼 보였다)
    const rimK = t < T.close1 ? mix(0.15, 0.6, burstUp) : mix(0.6, 0.9, k);
    s.rimLevel = statuesOn ? rimK * (1 - smooth(T.push, T.push + 0.5, t)) * (RIM_TRIM[id] ?? 1) : 0;
    s.glowLevel = 0.04 * (s.def.glowGain ?? 1) * k;
    const rh = c.rimHome.get(id)!;
    s.rim.color.copy(rh[0]);
    s.rim2.color.copy(rh[1]);
  }

  // 매크로 키: 카메라 왼쪽 앞 위에서 보는 점 쪽으로(카메라가 머리 → 기둥 → 띠로 내려와도 같은 빛 방향)
  if (macro > 0 && kit.camera.last) {
    const cp = kit.camera.last.pos;
    const lk = kit.camera.last.look;
    const a = Math.atan2(cp.x, cp.z) - 1.2;
    kit.macroKey.position.set(Math.sin(a) * 3.1, lk.y + 1.15, Math.cos(a) * 3.1);
    kit.macroKey.target.position.copy(lk);
    kit.macroKey.target.updateMatrixWorld();
  }

  // ── 92편 ──
  const f = kit.posters;
  if (f && c.layout.length === f.count) {
    // 대진이 일찍 오면 고리 자리를 바꿔 둔다(띠가 내려오기 전에만: 바꾸는 순간이 보이지 않게)
    if (run.pair && t < T.push + 0.05) {
      const key = run.pair.join(',');
      if (c.ringPair !== key) {
        c.ring = ringLayout(f.count);
        assignRingPair(c, kit, run.pair, run.rects);
        c.ringPair = key;
      }
    }
    const t0 = portrait ? T.wide2 + 0.1 : T.wide2 + 0.35;
    f.group.visible = t >= t0;
    // 띠 → 트로피 둘레 고리(밀고 들어가는 동안, 판마다 조금씩 늦게)
    const descend = smooth(T.push + 0.1, T.headEnd, t);
    f.blend(c.layout, c.ring, descend, 0.35);
    f.uniforms.sat.value = mix(0.88, 0.55, descend);
    f.uniforms.keyMix.value = 0.6 * (1 - descend);
    f.uniforms.keyPos.value.set(0, portrait ? 12 : 12, portrait ? 8 : 6);
    f.uniforms.keyRange.value = portrait ? 20 : 22;
    // 매크로 동안은 뒤에서 흐린 색 빛으로만(초점 밖)
    f.uniforms.level.value = smooth(t0, t0 + 0.5, t) * mix(1.3, kit.ctx.compact ? 0.07 : 0.12, smooth(T.push, T.head, t));
    for (let i = 0; i < f.count; i++) f.frame[i] = 1;
    if (descend < 1) {
      posterWave(f, t, {
        t0: t0 + 0.35,
        origin: portrait ? new THREE.Vector3(0, 6, -8) : new THREE.Vector3(0, 0, -18),
        speed: portrait ? 11 : 28,
        base: 0.05,
        peak: 0.35,
        slots: c.layout,
      });
    } else f.lit.fill(1);
    handoff(t, kit, run, c, f);
  }
}

function handoff(t: number, kit: OpeningKit, run: OpeningRun, c: Cache, f: NonNullable<OpeningKit['posters']>) {
  if (!run.rects || !run.pair) return;
  const key = `${run.rects.vw}x${run.rects.vh}:${run.rects.a.x},${run.rects.a.y},${run.rects.a.h}:${run.rects.b.x},${run.rects.b.y}`;
  if (c.cardsKey !== key) {
    c.cardsKey = key;
    c.cards = cardSlots(kit, c.path, run.rects);
  }
  const t0 = T.handoff0;
  const H = T.handoff;
  if (t < t0 - 0.6) return;
  // 고른 두 장이 고리에서 먼저 밝아진다(0.6초), 다른 판은 어두워진다
  const pick = smooth(t0 - 0.6, t0, t);
  for (let i = 0; i < f.count; i++) f.lit[i] = mix(1, 0.45, pick);
  run.pair.forEach((idx, j) => {
    const to = c.cards?.[j];
    if (idx < 0 || !to) return;
    const from = c.ring[idx];
    f.lit[idx] = mix(1, 2.6, pick);
    // 판마다 0.12초 늦춤. 처음 0.35초는 고리에서 앞으로 빠져나오고(트로피 쪽으로 0.8m) 그다음 카드 자리로
    const k0 = Math.min(Math.max((t - t0 - j * 0.12) / (H - t0 - 0.12), 0), 1);
    if (k0 <= 0) return;
    const k = 1 - Math.pow(1 - k0, 2.6);
    const inward = new THREE.Vector3(0, 0, 1).applyQuaternion(from.q);
    const out = from.p.clone().addScaledVector(inward, 1.4).add(new THREE.Vector3(0, 0.5, 0));
    const a = from.p, b = to.p;
    const u = 1 - k;
    // 3차 베지어: 고리 → 앞으로 빠짐 → 카드 위 조금 → 카드
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(to.q);
    const pre = to.p.clone().addScaledVector(camUp, 0.12).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(to.q), 0.6);
    const p = new THREE.Vector3()
      .copy(a)
      .multiplyScalar(u * u * u)
      .addScaledVector(out, 3 * u * u * k)
      .addScaledVector(pre, 3 * u * k * k)
      .addScaledVector(b, k * k * k);
    f.slots[idx].p.copy(p);
    f.slots[idx].q.slerpQuaternions(from.q, to.q, smooth(0.1, 0.85, k));
    // 크기는 화면에서 보이는 크기(거리 대비)로 섞는다: 가까워지며 커지기만 한다(길 중간에 카드보다 커 보였다)
    const camPos = c.handCam ?? (c.handCam = c.path.sample(H).pos.clone());
    const angFrom = from.s / Math.max(0.1, from.p.distanceTo(camPos));
    const angTo = to.s / Math.max(0.1, to.p.distanceTo(camPos));
    f.slots[idx].s = mix(angFrom, angTo, smooth(0, 1, k)) * Math.max(0.1, p.distanceTo(camPos));
    f.lit[idx] = mix(mix(1, 2.6, pick), 1.0, smooth(0.5, 1, k));
    // 다가오며 돌 판 테가 그림 뒤로 숨는다(카드가 된다). 마지막에 DOM 카드와 같은 그림 상자
    f.frame[idx] = mix(1, 0.89, smooth(0.6, 1, k));
  });
  // 이음 끝에는 판 밝기·채도를 DOM 카드와 같게(level 1, 채도 1)
  f.uniforms.level.value = mix(f.uniforms.level.value, 1, smooth(t0, H, t));
  f.uniforms.sat.value = mix(f.uniforms.sat.value, 1, smooth(t0, H, t));
  // 다른 판은 이음 끝으로 갈수록 더 어둡게(카드 두 장만 남는다)
  const dim = smooth(t0 + 0.4, H, t);
  for (let i = 0; i < f.count; i++) if (i !== run.pair[0] && i !== run.pair[1]) f.lit[i] = mix(0.45, 0.12, dim);
}

/** 실험·녹화용: 1568×764·390×844 대결 화면에서 잰 카드 그림 상자(px). 앱은 실제로 잰 값을 쓴다 */
export const LAB_RECTS = {
  desktop: { a: { x: 436, y: 186, w: 306, h: 408 }, b: { x: 826, y: 186, w: 306, h: 408 }, vw: 1568, vh: 764 },
  mobile: { a: { x: 16, y: 262, w: 166, h: 221 }, b: { x: 208, y: 262, w: 166, h: 221 }, vw: 390, vh: 844 },
};

export { STATUE_ORDER };
