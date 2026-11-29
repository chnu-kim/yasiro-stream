// 오프닝 4차 O4-04 "역광 한 방에서 시작: 실루엣 → 돌 → 금" (약 13초, 시작하기 → 첫 판).
// 근거: research4/synthesis.md O4-04 절(비트·구현 계획), §1 공통 가드, §2 공통 이음 O4-00.
//   0.0–0.5  위촉장이 닫히는 동안 무대 조명·벽·헤일로가 내려간다(입장 카메라 그대로)
//   0.5–1.6  어둠 속 컷 → 낮은 와이드. 트로피 뒤 위 역광(burst) + 뒤 하늘 안개가 열려 트로피와 석상 여섯이 실루엣으로 선다
//   1.6–5.0  역광이 줄어드는 동안 석상마다 옆 앞 키가 0.55초 간격으로 들어와 돌과 금 끝이 드러난다(림 색도 함께)
//   4.6–7.3  석상 머리 위 원통 띠 92편(R17, 5줄): 판 옆면 금 윤곽 → 앞면이 아래 줄부터 위로 켜진다(6.1에 모두).
//            카메라가 고개를 조금 든다. 석상이 판을 가리지 않게 띠를 석상 머리 위로 올렸다(설계의 '석상 뒤 R15'에서 바꿈)
//   7.3–8.5  카메라가 트로피 받침으로 길게 밀고 들어가 감속 도착
//   8.5–11.7 받침 '2026 · YASIRO GAME AWARDS' 띠 매크로, 느린 drift(트로피 축을 따라 0.45rad)
//   11.7–13.1 첫 판 두 장이 화면 위에서 띠 앞으로 내려온다(초점 띠 → 카드). 13.1에 DOM 카드로 넘긴다
// 빛은 결과만 보인다(화면 안 광원·흰 섬광·2D 효과 없음). 역광 정점 t10은 약 0.24(설계 상한 0.155보다 높음, README 알려진 문제).
import * as THREE from 'three';
import { CameraPath, EASE, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, layoutCylinder } from './index';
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

export const O4_04 = {
  id: 'O4-04',
  /** DOM 카드가 겹쳐 나타나는 시각(오프닝 시계) */
  handoffAt: 13.1,
  /** 대진을 기다리기 시작하는 시각(handoffAt − 2 언저리, drift 안) */
  holdAt: 11.0,
  length: 13.1,
};

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 가로 배치: STATUE_RING을 바닥에 내리고(밑선 한 줄) 반경 0.85배, 금 띠 북 받침 1.6m */
const RING_LOW: Record<StatueId, StatuePlacement> = {
  // 트로피 뒤 반원(반경 10.5, 가운데 z −1): 여섯이 모두 트로피보다 뒤라 와이드에서 크기가 고르고, 단 앞이 비어 트로피가 주인공이다.
  // 키 높이(받침 포함)를 약 7m로 맞춰 머리 위로 92편 띠가 걸린다(석상이 판을 가리지 않게)
  // 야시로 주력 일라오이 하나만 왼쪽 앞 전경으로 크게(r3 심사 7: 반원 + 전경 하나)
  illaoi: { pos: [-10.4, 0, 0.2], scale: 1.12, plinth: 1.6, base: 'pedestal' },
  steve: { pos: [-8.2, 0, -7.6], scale: 1.0, plinth: 1.6, base: 'pedestal' },
  magnus: { pos: [-3.7, 0, -10.9], scale: 1.4, plinth: 1.6, base: 'pedestal' },
  eve: { pos: [3.7, 0, -10.9], scale: 1.55, plinth: 1.6, base: 'pedestal' },
  marine: { pos: [8.0, 0, -7.75], scale: 1.4, plinth: 1.6, base: 'pedestal' },
  spelunky: { pos: [10.3, 0, -2.8], scale: 1.22, plinth: 1.6, base: 'pedestal' },
};

/** 세로 배치: 넷은 와이드(트로피 양옆·뒤), 스티브·스펠렁키는 앞 아래 전경 실루엣 */
const TALL: Record<StatueId, StatuePlacement> = {
  // 앞 줄: 단 윗면 양옆(일라오이·스펠렁키), 뒤 줄: 단 뒤 바닥에 넷. 화면 아래 1/3에 석상, 가운데 트로피, 위 절반에 92편 띠
  illaoi: { pos: [-3.25, 1.6, 0.5], scale: 0.82, plinth: 0.35, base: 'pedestal' },
  spelunky: { pos: [3.35, 1.6, 0.3], scale: 0.92, plinth: 0.35, base: 'pedestal' },
  steve: { pos: [-5.3, 0, -7.0], scale: 0.95, plinth: 1.6, base: 'pedestal' },
  magnus: { pos: [-2.6, 0, -8.6], scale: 1.25, plinth: 1.6, base: 'pedestal' },
  eve: { pos: [2.6, 0, -8.6], scale: 1.4, plinth: 1.6, base: 'pedestal' },
  marine: { pos: [5.4, 0, -7.0], scale: 1.25, plinth: 1.6, base: 'pedestal' },
};

export function placementFor(portrait: boolean): Record<StatueId, StatuePlacement> {
  return portrait ? TALL : RING_LOW;
}

/** 키가 들어오는 순서: 앞 전경 → 양옆 → 뒤(화면에서 왼쪽·오른쪽을 번갈아) */
/** 석상별 림 배율: 일라오이는 전경이라 땋은 머리가 초록 네온 띠로 보였다 */
const RIM_TRIM: Partial<Record<StatueId, number>> = { illaoi: 0.5 };

const KEY_ORDER: StatueId[] = ['illaoi', 'spelunky', 'magnus', 'eve', 'steve', 'marine'];

/** 92편 원통: 가로 = 석상 뒤 R15(4줄 × 23), 세로 = 석상 위 높은 띠 */
export function posterLayout(n: number, portrait: boolean): Slot[] {
  if (portrait) return layoutCylinder(n, { radius: 13, rows: 8, arc: 1.3, size: 1.3, center: new THREE.Vector3(0, 0, -6), y0: 9.2, eye: 3, lean: 0.3, depth: 0.3, tilt: 0.04 });
  return layoutCylinder(n, { radius: 17, rows: 5, arc: 2.5, size: 2.05, center: new THREE.Vector3(0, 0, -3), y0: 10.2, eye: 2, lean: 0.35, depth: 0.35, tilt: 0.04 });
}

// 카메라 키(가로)
const WIDE: CamKey & { pos: V; look: V } = { t: 0.5, pos: [0, 2.0, 15], look: [0, 4.6, 0], fov: 52, focus: 15, aperture: 0 };
const WIDE_END: V = [0, 2.2, 13];
/** 받침 '2026' 띠를 비스듬히. 공통 가드: 띠 오른쪽으로 0.15rad 돌린 구도, aperture 0.0012 */
const MACRO1: CamKey & { pos: V; look: V } = { t: 0, pos: [1.62, 1.9, 1.55], look: [0.62, 1.75, 0.98], fov: 30, focus: 1.12, aperture: 0.0012 };
/** drift 끝: 트로피 축을 따라 0.45rad 더 돈다(3.3초 drift에 맞춤) */
const lerpV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const orbitY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// 카메라 키(세로): 화각을 키에 굽는다(portraitFov 1)
const WIDE_T: CamKey & { pos: V; look: V } = { t: 0.5, pos: [0, 2.4, 19.5], look: [0, 8.2, 0], fov: 66, focus: 20, aperture: 0 };
const WIDE_T_END: V = [0, 2.6, 18];

/** 뒤 하늘 열림 세기(키트 backdrop.level) */
const SKY = 0.68;
/** 매크로 동안 무대 트로피 조명(0.03이면 띠 앞면이 거의 검었다) */
const MACRO_LIGHTS = 0.16;

/** 카드 평면 거리(m): 각인 띠(약 1.1m)보다 앞. 초점이 띠 → 카드로 넘어가 띠가 흐려진다 */
const CARD_D = 0.72;

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  path: CameraPath;
  layout: Slot[];
  cardsKey: string;
  cards: [Slot | null, Slot | null] | null;
  from: [Slot, Slot] | null;
}
let cache: Cache | null = null;

function buildPath(portrait: boolean): CameraPath {
  const H = O4_04.handoffAt;
  const m1 = MACRO1;
  const endPos = orbitY(m1.pos, -0.45);
  const endLook = orbitY(m1.look, -0.45);
  const macroFov = portrait ? 52 : 30;
  const W = portrait ? WIDE_T : WIDE;
  const WE = portrait ? WIDE_T_END : WIDE_END;
  const keys: CamKey[] = [
    { ...W, t: 0.5, cut: true },
    // 92편이 켜질 때 고개를 든다(석상 머리 위 띠가 화면 위에서 잘리지 않게)
    { ...W, t: 4.9, pos: lerpV(W.pos, WE, (4.9 - 0.5) / 6.8), ease: EASE.linear },
    { ...W, t: 6.3, pos: lerpV(W.pos, WE, (6.3 - 0.5) / 6.8), look: [W.look[0], W.look[1] + (portrait ? 1.2 : 1.5), W.look[2]], ease: EASE.inOut },
    { ...W, t: 7.3, pos: WE, look: [W.look[0], W.look[1] + (portrait ? 1.2 : 1.5), W.look[2]], ease: EASE.linear },
    { ...m1, t: 8.5, fov: macroFov, ease: EASE.out },
    { ...m1, t: 11.7, pos: endPos, look: endLook, fov: macroFov, ease: EASE.drift },
    // 이음: 거의 서고 초점이 카드 평면으로 넘어간다. 대진을 기다리면 rate가 이 구간을 늘린다
    { ...m1, t: H, pos: orbitY(endPos, -0.04), look: orbitY(endLook, -0.04), fov: macroFov, focus: CARD_D, aperture: 0.0012, ease: EASE.out },
    { ...m1, t: H + 3, pos: orbitY(endPos, -0.07), look: orbitY(endLook, -0.07), fov: macroFov, focus: CARD_D, aperture: 0.0012, ease: EASE.linear },
  ];
  return new CameraPath(keys);
}

/** DOM 카드 사각형 → 이음 시각 카메라 앞 D m 평면의 판 자리 */
function cardSlots(kit: OpeningKit, path: CameraPath, rects: NonNullable<OpeningRun['rects']>): [Slot, Slot] {
  const D = CARD_D;
  const smp = path.sample(O4_04.handoffAt);
  const cam = new THREE.PerspectiveCamera(smp.fov * (kit.portrait ? kit.camera.portraitFov : 1), rects.vw / rects.vh, 0.1, 100);
  cam.position.copy(smp.pos);
  cam.lookAt(smp.look);
  cam.updateMatrixWorld();
  const fwd = new THREE.Vector3();
  cam.getWorldDirection(fwd);
  const worldH = 2 * D * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const one = (r: CardRect): Slot => {
    const nx = ((r.x + r.w / 2) / rects.vw) * 2 - 1;
    const ny = 1 - ((r.y + r.h / 2) / rects.vh) * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = cam.position.clone().addScaledVector(dir, D / dir.dot(fwd));
    // 판 그림 면은 판 폭의 0.94배, 그림 높이 = 폭 × 4/3
    const hWorld = (r.h / rects.vh) * worldH;
    // 돌 판 바깥(폭 1.06배)을 카드 그림 상자에 맞춘다: 겹쳐 나타날 때 판 테두리가 카드 밖으로 삐져나오지 않게
    return { p, q: cam.quaternion.clone(), s: (hWorld * 0.75) / 1.06 };
  };
  return [one(rects.a), one(rects.b)];
}

/** 매 프레임. run은 앱이 채운다 */
export function choreographO404(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = kit.portrait;
  if (!cache || cache.kit !== kit || cache.portrait !== portrait) {
    cache = { kit, portrait, path: buildPath(portrait), layout: kit.posters ? posterLayout(kit.posters.count, portrait) : [], cardsKey: '', cards: null, from: null };
  }
  const c = cache;
  const g = kit.ctx.gains;
  const H = O4_04.handoffAt;

  // ── 무대(입장 재료): 0.5초 동안 내려간다 ──
  const down = smooth(0, 0.5, t);
  const macro = smooth(7.7, 8.6, t);
  g.wall = 1 - down;
  g.beams = 1 - down;
  g.dust = 1 - down;
  g.halo = 1 - down;
  g.haze = mix(1, 0.25, down) * (1 - macro);
  // 트로피 조명: 실루엣 0.05 → 키가 다 들어온 뒤 금이 조금 읽히게 0.22 → 매크로 0.03
  const trophyLift = smooth(4.2, 5.6, t);
  g.lights = mix(mix(1, 0.05, down), mix(0.05, 0.22, trophyLift), down) * (1 - macro) + MACRO_LIGHTS * macro;
  kit.stairEdge = mix(1, 0, down) + 0.25 * trophyLift * (1 - macro);
  // 바닥 반사판이 열린 하늘을 비춰 화면 아래 가운데에 밝은 얼룩이 생겼다 → 와이드 동안 반사 없음
  kit.floorReflect = mix(1, 0, down);
  kit.bloomThreshold = 1.05;
  // 석상 비트 −0.5EV, 매크로는 키트가 따로 −30%
  kit.exposure = mix(mix(1, 0.72, down), 1, macro);
  kit.macro = macro;
  // 실루엣 동안 트로피가 무대 반사 환경을 비춰 기둥에 흰 줄이 섰다 → 환경을 낮췄다가 금이 드러날 때 돌린다. 매크로 땐 대리석 반사를 끈다
  kit.envLevel = mix(1, mix(0.12, 0.5, trophyLift), down);
  // 대리석: 실루엣 동안 역광이 계단 윗면에 비친 흰 줄이 '빛 막대'가 됐다 → 반사를 낮추고, 매크로에서는 거의 끈다
  kit.marbleEnv = mix(mix(1, 0.35, down), 0.05, macro);
  kit.camera.portraitFov = 1;
  kit.macroKeyGain = 0.14;
  kit.macroKey.angle = 0.14;
  kit.macroKey.penumbra = 0.6;
  // 링(헤일로)은 하늘 앞에 검은 선으로 남았다 → 오프닝 동안 숨긴다
  kit.ctx.halo.visible = t < 0.5;
  if (kit.engraving) kit.engraving.visible = t > 6.5;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.fill.intensity = 0;

  // ── 카메라: 0.5초까지는 입장 카메라(path 없음), 어둠 속에서 와이드로 컷 ──
  kit.camera.path = t < 0.5 ? null : c.path;
  if (t < 0.5) kit.camera.last = null;

  // ── 역광 한 방: 트로피 뒤 위, 화면 밖 스포트 하나가 뒤 하늘과 실루엣 가장자리를 밝힌다 ──
  const burstUp = smooth(0.5, 1.6, t);
  const burstDown = smooth(1.6, 5.0, t);
  // 뒤 낮은 곳에서 카메라 쪽으로 좁게: 바닥을 덜 쓸고 실루엣 가장자리만(위에서 내려 비추면 기둥·바닥이 하얗게 탔다)
  kit.burst.position.set(0, 9, -21);
  kit.burst.target.position.set(0, 10, 8);
  kit.burst.target.updateMatrixWorld();
  kit.burst.angle = 0.22;
  kit.burst.penumbra = 1;
  kit.burst.intensity = (portrait ? 520 : 600) * burstUp * (1 - 0.5 * burstDown) * (1 - smooth(7.4, 8.2, t));
  // 뒤 하늘: 수평선 쪽이 열려 석상 아래 몸·트로피 윤곽이 그 앞에 검게 선다(키트 기본 색은 너무 어두워 열린 하늘로 읽히지 않았다)
  kit.backdrop.low.setRGB(0.5, 0.34, 0.7);
  kit.backdrop.high.setRGB(0.015, 0.025, 0.045);
  kit.backdrop.level = (SKY * burstUp - SKY * 0.38 * burstDown) * (1 - smooth(7.2, 8.0, t));

  // ── 석상: 실루엣으로 동시에 → 키가 차례로 ──
  const statuesOn = t >= 0.5 && macro < 0.6;
  KEY_ORDER.forEach((id, i) => {
    const s = kit.statues[id];
    if (!s) return;
    kit.showStatue(id, statuesOn);
    const k = smooth(1.6 + 0.55 * i, 2.1 + 0.55 * i, t);
    // 사람형 석상 정면 전신 노출을 줄이려 92편이 켜질 때 키를 낮춘다(공통 가드)
    s.keyLevel = 0.55 * k * (1 - 0.4 * smooth(5.4, 6.6, t));
    // 밀고 들어갈 때 림을 먼저 끈다(대리석에 비친 색 점광이 화면 안 광원처럼 보였다)
    s.rimLevel = statuesOn ? mix(0.15, 0.85, k) * burstUp * (1 - smooth(7.0, 7.6, t)) * (RIM_TRIM[id] ?? 1) : 0;
    s.glowLevel = 0.05 * (s.def.glowGain ?? 1) * k;
    // 공통 가드: 둘째 림은 제 림 색과 따뜻한 흰색의 0.4 섞음(석상마다 색 하나)
    s.rim2.color.set(s.def.rim).lerp(new THREE.Color(0xfff0dc), 0.4);
  });

  // 매크로 키: 카메라 왼쪽 앞 위에서 보는 띠 쪽으로(카메라가 띠를 따라 돌아도 같은 빛 방향)
  if (macro > 0 && kit.camera.last) {
    const cp = kit.camera.last.pos;
    const a = Math.atan2(cp.x, cp.z) - 1.2;
    // 낮게(띠 높이 바로 위): 단 윗면은 스치듯 받아 밝은 판이 되지 않는다
    kit.macroKey.position.set(Math.sin(a) * 3.1, 2.9, Math.cos(a) * 3.1);
    kit.macroKey.target.position.copy(kit.camera.last.look);
    kit.macroKey.target.updateMatrixWorld();
  }

  // ── 92편: 판 옆면 금 윤곽 → 앞면이 아래 줄부터 ──
  const f = kit.posters;
  if (f && c.layout.length === f.count) {
    f.group.visible = t >= 4.6;
    f.blend(c.layout, c.layout, 1);
    f.uniforms.sat.value = 0.88;
    // 트로피 앞 점광: 띠 위쪽 줄까지 닿게 높이·거리를 키우고 고르게 섞는다(1차: 윗줄이 꺼져 보였다)
    f.uniforms.keyMix.value = 0.6 * (1 - smooth(11.7, 12.6, t));
    f.uniforms.keyPos.value.set(0, portrait ? 14 : 12, portrait ? 4 : 6);
    f.uniforms.keyRange.value = portrait ? 20 : 22;
    // 매크로 동안은 뒤에서 흐린 색 점으로만(초점 밖)
    f.uniforms.level.value = smooth(4.6, 5.2, t) * mix(1.3, 0.3, macro);
    posterWave(f, t, { t0: 5.0, origin: new THREE.Vector3(0, portrait ? 3 : 0, portrait ? -20 : -18), speed: portrait ? 30 : 28, base: 0.05, peak: 0.35 });
    // 이음: 두 판이 위에서 띠 앞으로 내려온다
    handoff(t, kit, run, c, f);
  }
  void H;
}

function handoff(t: number, kit: OpeningKit, run: OpeningRun, c: Cache, f: NonNullable<OpeningKit['posters']>) {
  if (!run.rects || !run.pair) return;
  const key = `${run.rects.vw}x${run.rects.vh}:${run.rects.a.x},${run.rects.a.y},${run.rects.a.h}:${run.rects.b.x},${run.rects.b.y}`;
  if (c.cardsKey !== key) {
    c.cardsKey = key;
    c.cards = cardSlots(kit, c.path, run.rects);
  }
  const H = O4_04.handoffAt;
  const t0 = H - 1.4;
  const smp = c.path.sample(H);
  const up = new THREE.Vector3(0, 1, 0);
  void up;
  run.pair.forEach((idx, j) => {
    const to = c.cards?.[j];
    if (idx < 0 || !to) return;
    const from = c.layout[idx];
    // 판마다 0.12초 늦춤
    const k0 = Math.min(Math.max((t - t0 - j * 0.12) / (1.4 - 0.12), 0), 1);
    const k = 1 - Math.pow(1 - k0, 3);
    if (k0 <= 0) return;
    // 카메라 앞 위(화면 위 밖)를 지나 내려온다: 시작 → 카드 위 3m(조금 뒤) → 카드
    const camUp = up.clone().applyQuaternion(to.q);
    const mid = to.p.clone().addScaledVector(camUp, 0.9).addScaledVector(new THREE.Vector3().subVectors(to.p, smp.pos).normalize(), 0.5);
    const a = from.p, b = to.p;
    const u = 1 - k;
    const p = new THREE.Vector3().copy(a).multiplyScalar(u * u).addScaledVector(mid, 2 * u * k).addScaledVector(b, k * k);
    f.slots[idx].p.copy(p);
    f.slots[idx].q.slerpQuaternions(from.q, to.q, Math.min(1, k * 1.15));
    f.slots[idx].s = from.s + (to.s - from.s) * k;
    f.lit[idx] = mix(1, 1.3, k);
  });
  if (t > t0) f.uniforms.sat.value = mix(0.88, 1, smooth(t0, H, t));
}

/** 실험·녹화용: 1568×764·390×844 대결 화면에서 잰 카드 그림 상자(px). 앱은 실제로 잰 값을 쓴다 */
export const LAB_RECTS = {
  desktop: { a: { x: 436, y: 186, w: 306, h: 408 }, b: { x: 826, y: 186, w: 306, h: 408 }, vw: 1568, vh: 764 },
  mobile: { a: { x: 16, y: 262, w: 166, h: 221 }, b: { x: 208, y: 262, w: 166, h: 221 }, vw: 390, vh: 844 },
};

export { STATUE_ORDER };
