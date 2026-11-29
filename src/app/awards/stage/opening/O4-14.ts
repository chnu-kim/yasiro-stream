// 오프닝 4차 O4-14 "일라오이의 신상에서 트로피로: 한 명이 먼저" (13초, 시작하기 → 첫 판).
// 근거: research4/synthesis.md O4-14 절, 포켓몬 WCS 2022 석상 구간(부분 → 얼굴 → 모두 모인 와이드, 석상마다 색 하나).
//   0.0–0.6   위촉장이 닫히는 동안 무대 조명·벽·빛줄기·링이 내려간다(카메라는 입장 자리에서 막 움직이기 시작)
//   0.35–1.8  입장 자리에서 왼쪽 앞 일라오이 석상의 든 손(금 신상) 곁으로 날아간다. 일라오이 림(청록)만 켜진다
//   1.8–4.0   금 신상 매크로 drift: 신상 둘레를 천천히 돌며 다가간다. 뒤로 트로피가 초점 밖 금빛
//   4.0–5.0   초점이 신상 → 트로피로 넘어간다(신상은 전경의 흐린 금 덩어리)
//   5.0–6.1   카메라가 신상 곁을 지나 트로피 받침 '2026 · YASIRO GAME AWARDS' 띠로 날아든다
//   6.1–7.3   각인 띠 drift(띠를 따라 돈다)
//   7.3–8.5   비틀린 기둥을 돌며 머리까지 오른다
//   8.5–10.8  머리에서 물러나 와이드. 일라오이 쪽(왼쪽)부터 반대편까지 나머지 다섯의 림이 0.45초 간격으로 켜진다
//   10.6–13.0 석상 뒤 원통에 92편(왼쪽부터 켜지는 물결). 12.0–13.0 첫 판 두 장이 카드 자리로 와 13.0에 DOM 카드
// 빛은 결과만 보인다(화면 안 광원·흰 섬광·2D 효과 없음).
import * as THREE from 'three';
import { CameraPath, EASE, macroOrbit, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type Slot, type StatueId, layoutCylinder } from './index';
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
  /** 이음 준비가 끝났나(대진 도착 + 카드 자리 잼). 아니면 마지막 와이드를 늘려 기다린다 */
  ready: boolean;
}

/** 비트 시각(오프닝 시계, 초) */
const T = {
  down: 0.6,
  go: 0.35,
  idol: 1.8,
  pull: 4.0,
  pullEnd: 5.0,
  band: 6.1,
  bandEnd: 7.3,
  head: 8.3,
  wide: 10.3,
  rims: 8.7,
  posters: 9.7,
  handoff0: 12.0,
  handoff: 13.0,
};

export const O4_14 = {
  id: 'O4-14',
  /** DOM 카드가 겹쳐 나타나는 시각(오프닝 시계) */
  handoffAt: T.handoff,
  /** 대진을 기다리기 시작하는 시각(와이드 안) */
  holdAt: 11.4,
  length: T.handoff,
};

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 가로 배치: 일라오이 하나만 왼쪽 앞 전경에 크게(신상 높이 ≈ 트로피 머리 높이), 나머지 다섯은 트로피 뒤 반원에 같은 바닥·같은 받침 높이.
 *  왼쪽 → 오른쪽 순서 = 림이 켜지는 순서 */
const RING: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-6.6, 0, 7.4], scale: 1.22, plinth: 0.9, base: 'pedestal', face: [2, 0, 22], mirror: true },
  steve: { pos: [-11.2, 0, -2.4], scale: 1.12, plinth: 1.1, base: 'pedestal', face: [0, 0, 20] },
  magnus: { pos: [-6.6, 0, -8.6], scale: 1.18, plinth: 1.1, base: 'pedestal', face: [0, 0, 20] },
  eve: { pos: [0.4, 0, -11.2], scale: 1.42, plinth: 1.1, base: 'pedestal', face: [0, 0, 20] },
  marine: { pos: [7.2, 0, -8.4], scale: 1.32, plinth: 1.1, base: 'pedestal', face: [0, 0, 20] },
  spelunky: { pos: [11.4, 0, -2.0], scale: 1.25, plinth: 1.1, base: 'pedestal', face: [0, 0, 20] },
};

/** 세로 배치: 일라오이 맨 아래 왼쪽 앞 크게, 나머지는 트로피 뒤로 좁게 쌓는다 */
const TOWER: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-3.6, 0, 3.6], scale: 1.15, plinth: 0.9, base: 'pedestal', face: [0, 0, 24], mirror: true },
  steve: { pos: [-5.4, 0, -4.2], scale: 1.0, plinth: 1.0, base: 'pedestal', face: [0, 0, 24] },
  magnus: { pos: [-3.2, 0, -9.0], scale: 1.05, plinth: 1.0, base: 'pedestal', face: [0, 0, 24] },
  eve: { pos: [0.2, 0, -11.6], scale: 1.3, plinth: 1.0, base: 'pedestal', face: [0, 0, 24] },
  marine: { pos: [3.6, 0, -8.8], scale: 1.2, plinth: 1.0, base: 'pedestal', face: [0, 0, 24] },
  spelunky: { pos: [5.6, 0, -3.6], scale: 1.1, plinth: 1.0, base: 'pedestal', face: [0, 0, 24] },
};

export function placementFor(portrait: boolean): Record<StatueId, StatuePlacement> {
  return portrait ? TOWER : RING;
}

/** 나머지 다섯이 켜지는 순서(왼쪽 → 오른쪽) */
const SWEEP: StatueId[] = ['steve', 'magnus', 'eve', 'marine', 'spelunky'];
const SWEEP_TALL: StatueId[] = ['steve', 'magnus', 'eve', 'marine', 'spelunky'];

/** 석상마다 림 색 하나(WCS 문법). 둘째 림은 그 색과 따뜻한 흰빛의 0.4 섞음 */
const RIM_COLOR: Record<StatueId, number> = {
  illaoi: 0x2fb39a,
  steve: 0x6fd860,
  magnus: 0xe0503c,
  eve: 0xd06ad0,
  marine: 0x4a86f0,
  spelunky: 0xf09a40,
};
const RIM_TRIM: Partial<Record<StatueId, number>> = { illaoi: 0.55, steve: 0.9, eve: 0.85 };

/** 92편 원통(석상 머리 위 뒤). 가로 R17·4줄×23. 세로는 높은 띠 */
export function posterLayout(n: number, portrait: boolean): Slot[] {
  if (portrait) return layoutCylinder(n, { radius: 11, rows: 11, arc: 1.74, size: 1.92, center: new THREE.Vector3(0, 0, -1), y0: 8.6, eye: 14, lean: 0.12, depth: 0.25, tilt: 0.04 });
  return layoutCylinder(n, { radius: 17, rows: 4, arc: 2.6, size: 1.74, center: new THREE.Vector3(0, 0, -2), y0: 8.1, eye: 4, lean: 0.3, depth: 0.35, tilt: 0.04 });
}

const lerpV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const orbitY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const toV = (v: THREE.Vector3): V => [v.x, v.y, v.z];

// 와이드(가로·세로)
const WIDE: CamKey & { pos: V; look: V } = { t: T.wide, pos: [0, 4.2, 22.5], look: [0, 6.6, 0], fov: 40, focus: 20, aperture: 0 };
const WIDE_END: V = [0, 4.25, 21.6];
const WIDE_T: CamKey & { pos: V; look: V } = { t: T.wide, pos: [0, 8.6, 18.5], look: [0, 13.2, -12], fov: 76, focus: 24, aperture: 0 };
const WIDE_T_END: V = [0, 8.65, 18.0];
/** 받침 '2026' 띠를 비스듬히(왼쪽: 신상에서 날아오는 방향). 띠를 따라 0.32rad 돈다 */
const BAND: CamKey & { pos: V; look: V } = { t: 0, pos: [-1.66, 1.92, 1.5], look: [-0.64, 1.76, 0.98], fov: 30, focus: 1.14, aperture: 0.0012 };

/** 카드 평면 거리(m) */
const CARD_D = 3;

interface Cache {
  kit: OpeningKit;
  portrait: boolean;
  path: CameraPath;
  layout: Slot[];
  /** 고른 두 편 자리를 바꿨나(대진 키) */
  pairKey: string;
  cardsKey: string;
  cards: [Slot | null, Slot | null] | null;
  handCam: THREE.Vector3 | null;
  rimHome: Map<StatueId, [THREE.Color, THREE.Color]>;
  keyHome: Map<StatueId, THREE.Vector3>;
  /** 신상 중심(월드) */
  idol: THREE.Vector3;
  /** 출발 시 무대 카메라 */
  from: { pos: V; look: V; fov: number };
  lastT: number;
}
let cache: Cache | null = null;

/** 신상 근접 카메라: 신상을 사이에 두고 트로피 반대편, 바깥으로 phi(rad)만큼 비껴(트로피가 신상 옆에 보이게). 거리 d */
function idolCam(idol: THREE.Vector3, trophy: THREE.Vector3, phi: number, d: number, dy: number, side: number) {
  const out = idol.clone().sub(trophy);
  out.y = 0;
  out.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), phi * side);
  const pos = idol.clone().addScaledVector(out, d);
  pos.y += dy;
  return pos;
}

/** 신상·트로피가 화면에 함께 들어오는 바라볼 점: 신상 쪽으로 w만큼 */
function idolLook(cam: THREE.Vector3, idol: THREE.Vector3, trophy: THREE.Vector3, w: number) {
  const a = idol.clone().sub(cam).normalize();
  const b = trophy.clone().sub(cam).normalize();
  return cam.clone().addScaledVector(a.multiplyScalar(w).addScaledVector(b, 1 - w).normalize(), idol.distanceTo(cam));
}

function buildPath(kit: OpeningKit, portrait: boolean, idol: THREE.Vector3, from: Cache['from']): CameraPath {
  const H = T.handoff;
  const keys: CamKey[] = [];
  const trophyHead = new THREE.Vector3(0, 6.2, 0);
  // 신상 근접: 트로피가 화면 오른쪽에 오는 쪽(side)으로 비껴 선다
  const side = -1;
  const dist = portrait ? 3.6 : 2.9;
  const c0 = idolCam(idol, trophyHead, portrait ? 0.62 : 0.95, dist * 1.22, portrait ? 0.1 : -0.3, side);
  const c1 = idolCam(idol, trophyHead, 0.5, dist * 0.88, -0.02, side);
  const c2 = idolCam(idol, trophyHead, 0.3, dist * 0.8, 0.08, side);
  const l0 = idolLook(c0, idol, trophyHead, 0.62);
  const l1 = idolLook(c1, idol, trophyHead, 0.58);
  const l2 = idolLook(c2, idol, trophyHead, 0.42);
  const fovIdol = portrait ? 46 : 30;
  const fIdol0 = c0.distanceTo(idol) - 0.1;
  const fIdol1 = c1.distanceTo(idol) - 0.1;
  const fTrophy = c2.distanceTo(new THREE.Vector3(0, 5.6, 0));
  keys.push({ t: 0, pos: from.pos, look: from.look, fov: from.fov, focus: 18, aperture: 0 });
  keys.push({ t: T.go, pos: from.pos, look: from.look, fov: from.fov, focus: 18, aperture: 0, ease: EASE.linear });
  // 입장 자리 → 신상 곁(가속 → 감속 도착). 중간점은 신상 바깥 아래로 둘러 와 트로피를 가로지르지 않게
  const mid = lerpV(from.pos, toV(c0), 0.55);
  // 세로: 일라오이가 가까워(배치가 앞쪽) 옆으로 돌면 팔·몸을 뚫었다 → 머리 위로 넘어온다
  if (portrait) mid[1] = Math.max(mid[1], idol.y + 1.2);
  else {
    mid[0] -= 2.2;
    mid[1] = Math.max(mid[1], idol.y - 1.0);
  }
  keys.push({ t: (T.go + T.idol) / 2 + 0.1, pos: mid, look: lerpV(from.look, toV(l0), 0.75), fov: mix(from.fov, fovIdol, 0.7), focus: 6, aperture: 0.0004, ease: EASE.in });
  keys.push({ t: T.idol, pos: toV(c0), look: toV(l0), fov: fovIdol, focus: fIdol0, aperture: 0.0011, ease: EASE.out });
  // 신상 둘레 drift(트로피가 신상 쪽으로 미끄러져 온다)
  keys.push({ t: T.pull, pos: toV(c1), look: toV(l1), fov: fovIdol, focus: fIdol1, aperture: 0.0011, ease: EASE.drift });
  // 초점: 신상 → 트로피(카메라는 거의 선다)
  keys.push({ t: T.pullEnd, pos: toV(c2), look: toV(l2), fov: fovIdol, focus: fTrophy, aperture: 0.0012, ease: EASE.inOut });
  // 신상 곁을 지나 받침 띠로(신상 아래로 빠져 트로피 앞 왼쪽으로 내려간다)
  const bandFov = portrait ? 50 : BAND.fov!;
  const pass: V = lerpV(toV(c2), BAND.pos, 0.45);
  pass[1] = mix(c2.y, BAND.pos[1], 0.62);
  pass[2] += 1.2;
  keys.push({ t: (T.pullEnd + T.band) / 2, pos: pass, look: lerpV(toV(l2), BAND.look, 0.6), fov: mix(fovIdol, bandFov, 0.5), focus: 4, aperture: 0.0006, ease: EASE.in });
  keys.push({ ...BAND, t: T.band, fov: bandFov, ease: EASE.out });
  // 각인 띠 drift(띠를 따라 앞쪽으로 0.32rad)
  keys.push({ ...BAND, t: T.bandEnd, pos: orbitY(BAND.pos, 0.32), look: orbitY(BAND.look, 0.32), fov: bandFov, ease: EASE.drift });
  // 비틀린 기둥을 돌며 머리까지 오른다
  const orb = macroOrbit([0, 4.4, 0], { t0: T.bandEnd + 0.25, t1: T.head, from: -22, to: -2, r0: 2.35, r1: 2.7, y0: 2.6, y1: 6.2, fov: portrait ? 52 : 36, aperture: 0.0011, steps: 6 });
  orb.forEach((k, i) => {
    const f = i / (orb.length - 1);
    // 보는 점도 기둥을 따라 오른다(머리 쪽으로)
    k.look = [0, mix(3.0, 6.5, f), 0];
    k.focus = 2.4 + 0.3 * f;
    if (i === 0) k.ease = EASE.inOut;
  });
  keys.push(...orb);
  // 머리에서 물러나 와이드
  const W = portrait ? WIDE_T : WIDE;
  const WE = portrait ? WIDE_T_END : WIDE_END;
  keys.push({ t: (T.head + T.wide) / 2 - 0.25, pos: [-0.4, 6.0, 8.8], look: [0, 6.3, 0], fov: mix(portrait ? 52 : 36, W.fov!, 0.6), focus: 9, aperture: 0.0002, ease: EASE.in });
  keys.push({ ...W, t: T.wide, ease: EASE.out });
  // 와이드 안의 아주 느린 밀기. 대진을 기다리면 rate가 이 구간을 늘린다
  keys.push({ ...W, t: H, pos: WE, ease: EASE.linear });
  keys.push({ ...W, t: H + 4, pos: lerpV(W.pos, WE, 1.6), ease: EASE.linear });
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

/** 원통에서 카드 두 장 쪽에 가장 가까운(석상에 가리지 않는) 자리를 첫 판 두 편에 준다. 포스터가 보이기 전에만 부른다 */
function assignPair(c: Cache, kit: OpeningKit, pair: [number, number], rects: OpeningRun['rects']) {
  const aspect = rects ? rects.vw / rects.vh : kit.ctx.camera.aspect;
  const cam = cameraAt(kit, c.path, T.handoff0, aspect);
  const targets = rects
    ? [rects.a, rects.b].map((r) => new THREE.Vector2(((r.x + r.w / 2) / rects.vw) * 2 - 1, 1 - ((r.y + r.h / 2) / rects.vh) * 2))
    : [new THREE.Vector2(-0.3, 0), new THREE.Vector2(0.3, 0)];
  const used = new Set<number>();
  pair.forEach((idx, j) => {
    if (idx < 0) return;
    let best = -1;
    let bestD = 1e9;
    c.layout.forEach((sl, i) => {
      if (used.has(i) || i === pair[1 - j]) return;
      const n = sl.p.clone().project(cam);
      const d = Math.hypot(n.x - targets[j].x, n.y - targets[j].y * 0.3 - 0.35);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0 || best === idx) return;
    used.add(best);
    const tmp = c.layout[idx];
    c.layout[idx] = c.layout[best];
    c.layout[best] = tmp;
  });
}

/** 매 프레임. run은 앱이 채운다 */
export function choreographO414(t: number, kit: OpeningKit, run: OpeningRun) {
  const portrait = kit.portrait;
  // 시계가 되돌아가면(다시 시작) 출발 자리를 다시 잰다
  if (!cache || cache.kit !== kit || cache.portrait !== portrait || t < cache.lastT - 0.5) {
    const cam = kit.ctx.camera;
    const look = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(20).add(cam.position);
    const from = { pos: toV(cam.position), look: toV(look), fov: cam.fov / (portrait ? kit.camera.portraitFov : 1) };
    const rimHome = new Map<StatueId, [THREE.Color, THREE.Color]>();
    const keyHome = new Map<StatueId, THREE.Vector3>();
    for (const id of STATUE_ORDER) {
      const s = kit.statues[id];
      if (!s) continue;
      const rc = new THREE.Color(RIM_COLOR[id]);
      rimHome.set(id, [rc.clone(), rc.clone().lerp(new THREE.Color(0xfff0dc), 0.4)]);
      keyHome.set(id, s.key.position.clone());
      if (s.glow.material instanceof THREE.ShaderMaterial) s.glow.material.uniforms.color.value.copy(rc);
    }
    const il = kit.statues.illaoi;
    const idol = il ? il.focus([-1.12, 4.95, 0.15]) : new THREE.Vector3(-7, 7, 7);
    const n = kit.posters?.count ?? 0;
    cache = {
      kit,
      portrait,
      path: buildPath(kit, portrait, idol, from),
      layout: n ? posterLayout(n, portrait) : [],
      pairKey: '',
      cardsKey: '',
      cards: null,
      handCam: null,
      rimHome,
      keyHome,
      idol,
      from,
      lastT: t,
    };
  }
  const c = cache;
  c.lastT = t;
  const g = kit.ctx.gains;

  // ── 무대(입장 재료): 0.6초 동안 내려간다 ──
  const down = smooth(0, T.down, t);
  // 매크로 구간(신상·띠·기둥): 매크로 반사·노출. 와이드로 물러나며 풀린다
  const macro = smooth(T.go + 0.4, T.idol - 0.2, t) * (1 - smooth(T.head + 0.2, T.wide - 0.5, t));
  const wide = smooth(T.head + 0.4, T.wide, t);
  g.wall = 1 - down;
  g.beams = 1 - down;
  g.dust = 1 - down;
  g.halo = 1 - down;
  g.haze = mix(1, 0.2, down) * (1 - macro) + 0.25 * wide;
  // 트로피 조명: 신상 근접 0.03(트로피는 뒤 보케) → 띠·기둥 0.1 → 와이드 0.32
  const onTrophy = smooth(T.pullEnd, T.band, t);
  g.lights = mix(1, 0.03, down) * (1 - onTrophy) + 0.14 * onTrophy * (1 - wide) + 0.42 * wide * onTrophy;
  kit.stairEdge = mix(1, 0, down) + 0.22 * wide;
  kit.floorReflect = mix(1, 0, down) + 0.15 * wide;
  kit.bloomThreshold = 1.05;
  // 석상 비트 −0.5EV(매크로는 키트가 따로 −30%)
  kit.exposure = mix(1, 0.72, down) * mix(1, 1.3, macro) + 0.16 * wide;
  kit.macro = macro;
  kit.envLevel = mix(1, 0.4, down) * mix(1, 1.2, onTrophy * (1 - wide));
  kit.marbleEnv = mix(mix(1, 0.35, down), 0.04, macro);
  kit.camera.portraitFov = 1;
  // 매크로 키는 트로피(띠·기둥)에서만. 신상 근접은 일라오이 키가 신상만 좁게 비춘다
  kit.macroKeyGain = onTrophy * mix(0.6, 0.08, smooth(T.bandEnd - 0.2, T.bandEnd + 0.5, t));
  kit.castLevel = mix(0.4, 1, smooth(T.band - 0.3, T.band + 0.3, t)) * (1 - smooth(T.bandEnd, T.bandEnd + 0.6, t) * 0.6);
  kit.maxBlur = mix(0.012, 0.026, macro);
  kit.macroKey.angle = 0.11;
  kit.macroKey.penumbra = 0.8;
  kit.ctx.halo.visible = t < T.down;
  if (kit.engraving) kit.engraving.visible = t > T.go;
  if (kit.debris) kit.debris.mesh.visible = false;
  if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
  kit.fill.intensity = 0;
  kit.burst.intensity = 0;
  // 뒤 하늘: 와이드에서만 수평선 쪽 아주 옅은 청록(일라오이 색이 무대 전체로 번진 결과)
  kit.backdrop.low.setRGB(0.12, 0.3, 0.32);
  kit.backdrop.high.setRGB(0.01, 0.012, 0.025);
  kit.backdrop.sharp = 8;
  kit.backdrop.level = 0.55 * wide;

  // ── 카메라 ──
  kit.camera.path = c.path;

  // 매크로 키: 신상 근접에서는 신상 뒤 위(트로피 쪽)에서 신상 가장자리로(금 윤곽 한 줄), 띠·기둥에서는 카메라 왼쪽 앞 위에서 보는 점 쪽으로
  if (t < T.band) {
    const back = new THREE.Vector3(0, 5.5, 0).sub(c.idol).setY(0).normalize();
    kit.macroKey.position.copy(c.idol).addScaledVector(back, 2.6).add(new THREE.Vector3(0, 1.9, 0));
    kit.macroKey.target.position.copy(c.idol);
    kit.macroKey.target.updateMatrixWorld();
    kit.macroKey.angle = 0.14;
    kit.macroKeyGain = 0.55 * (1 - smooth(T.pullEnd, T.band - 0.2, t));
  } else if (onTrophy > 0 && kit.camera.last) {
    const cp = kit.camera.last.pos;
    const lk = kit.camera.last.look;
    const a = Math.atan2(cp.x, cp.z) - 1.2;
    kit.macroKey.position.set(Math.sin(a) * 3.1, lk.y + 1.15, Math.cos(a) * 3.1);
    kit.macroKey.target.position.copy(lk);
    kit.macroKey.target.updateMatrixWorld();
  }

  // ── 석상 ──
  const sweep = portrait ? SWEEP_TALL : SWEEP;
  const idolPhase = t < T.band;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    const rh = c.rimHome.get(id)!;
    s.rim.color.copy(rh[0]);
    s.rim2.color.copy(rh[1]);
    const home = c.keyHome.get(id)!;
    if (id === 'illaoi') {
      kit.showStatue(id, t > T.go * 0.5);
      // 신상 근접: 키를 신상만 좁게(카메라 옆 70° 위에서 비껴). 와이드: 제자리 키 아주 약하게
      if (idolPhase && kit.camera.last) {
        const cp = kit.camera.last.pos;
        const dir = cp.clone().sub(c.idol);
        dir.y = 0;
        dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.2);
        const kp = c.idol.clone().addScaledVector(dir, 3.2);
        kp.y += 1.6;
        s.key.position.copy(s.group.worldToLocal(kp));
        s.key.target.position.copy(s.group.worldToLocal(c.idol.clone()));
        s.key.angle = 0.1;
      } else {
        s.key.position.copy(home);
        s.key.target.position.set(0, s.plinthTop + s.def.height * 0.6 * (s.mesh?.scale.x ?? 1), 0);
        s.key.angle = 0.34;
      }
      // 신상 근접 동안 금은 긴 라이트 카드 반사(반사띠가 신상 위로 흐른다)
      const mat = s.mesh?.material as THREE.MeshStandardMaterial | undefined;
      if (mat) {
        const env = idolPhase ? kit.macroEnv : kit.env;
        if (mat.envMap !== env) mat.envMap = env;
        const uu = mat.userData.uniforms as { uGoldEnv: { value: number } } | undefined;
        if (uu) uu.uGoldEnv.value = idolPhase ? 1.0 : 0.5;
        mat.envMapIntensity = idolPhase ? 3.2 : 0.9;
      }
      s.key.target.updateMatrixWorld();
      const rimOn = smooth(T.go, T.idol - 0.3, t);
      s.rimLevel = rimOn * (RIM_TRIM.illaoi ?? 1) * mix(1, 0.75, smooth(T.pull, T.pullEnd, t)) * (1 - 0.4 * (1 - wide) * onTrophy);
      s.keyLevel = idolPhase ? 0.32 * smooth(T.go + 0.4, T.idol, t) * (1 - smooth(T.pullEnd, T.band - 0.3, t)) : 0.22 * wide;
      s.glowLevel = 0.03 * wide;
    } else {
      const i = sweep.indexOf(id);
      const at = T.rims + 0.45 * i;
      const on = smooth(at, at + 0.4, t);
      kit.showStatue(id, t > T.head - 0.4);
      s.key.position.copy(home);
      s.key.target.position.set(0, s.plinthTop + s.def.height * 0.6 * (s.mesh?.scale.x ?? 1), 0);
      s.key.angle = 0.34;
      s.key.target.updateMatrixWorld();
      s.rimLevel = on * 1.5 * (RIM_TRIM[id] ?? 1);
      // 사람형은 와이드에서 키 0.25 이하(림·실루엣으로 읽힌다)
      s.keyLevel = on * (id === 'steve' || id === 'spelunky' ? 0.45 : 0.25);
      s.glowLevel = 0.06 * (s.def.glowGain ?? 1) * on;
    }
    const u = (s.mesh?.material as THREE.MeshStandardMaterial | undefined)?.userData.uniforms as { uGoldRough: { value: number } } | undefined;
    if (u) u.uGoldRough.value = id === 'illaoi' ? 0.3 : 0.24;
  }

  // ── 92편 ──
  const f = kit.posters;
  if (f && c.layout.length === f.count) {
    // 대진이 오면 고른 두 편을 카드 쪽 자리로(포스터가 켜지기 전에만: 바꾸는 순간이 보이지 않게)
    if (run.pair && t < T.posters) {
      const key = run.pair.join(',') + (run.rects ? `:${run.rects.vw}` : '');
      if (c.pairKey !== key) {
        c.layout = posterLayout(f.count, portrait);
        assignPair(c, kit, run.pair, run.rects);
        c.pairKey = key;
      }
    }
    f.group.visible = t >= T.posters;
    f.blend(c.layout, c.layout, 1);
    f.uniforms.sat.value = 0.9;
    f.uniforms.keyMix.value = 0.5;
    f.uniforms.keyPos.value.set(0, 10, 8);
    f.uniforms.keyRange.value = 26;
    f.uniforms.level.value = smooth(T.posters, T.posters + 0.5, t) * 1.25;
    for (let i = 0; i < f.count; i++) f.frame[i] = 1;
    posterWave(f, t, {
      t0: T.posters,
      origin: portrait ? new THREE.Vector3(0, 30, -8) : new THREE.Vector3(-32, 10, -2),
      speed: portrait ? 40 : 55,
      base: 0.0,
      peak: 0.3,
      slots: c.layout,
    });
    handoff(t, kit, run, c, f);
  }
}

function handoff(t: number, kit: OpeningKit, run: OpeningRun, c: Cache, f: NonNullable<OpeningKit['posters']>) {
  if (!run.rects || !run.pair) return;
  const key = `${run.rects.vw}x${run.rects.vh}:${run.rects.a.x},${run.rects.a.y},${run.rects.a.h}:${run.rects.b.x},${run.rects.b.y}`;
  if (c.cardsKey !== key) {
    c.cardsKey = key;
    c.cards = cardSlots(kit, c.path, run.rects);
    c.handCam = null;
  }
  const t0 = T.handoff0;
  const H = T.handoff;
  if (t < t0 - 0.5) return;
  // 고른 두 장이 원통에서 먼저 밝아진다(0.5초)
  const pick = smooth(t0 - 0.5, t0, t);
  run.pair.forEach((idx, j) => {
    const to = c.cards?.[j];
    if (idx < 0 || !to) return;
    const from = c.layout[idx];
    f.lit[idx] = Math.max(f.lit[idx], mix(1, 1.45, pick));
    const k0 = Math.min(Math.max((t - t0 - j * 0.12) / (H - t0 - 0.12), 0), 1);
    if (k0 <= 0) return;
    const k = 1 - Math.pow(1 - k0, 2.4);
    const inward = new THREE.Vector3(0, 0, 1).applyQuaternion(from.q);
    const out = from.p.clone().addScaledVector(inward, 3.5).add(new THREE.Vector3(0, 0.8, 0));
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(to.q);
    const pre = to.p.clone().addScaledVector(camUp, 0.25).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(to.q), 2.2);
    const u = 1 - k;
    const p = new THREE.Vector3()
      .copy(from.p)
      .multiplyScalar(u * u * u)
      .addScaledVector(out, 3 * u * u * k)
      .addScaledVector(pre, 3 * u * k * k)
      .addScaledVector(to.p, k * k * k);
    f.slots[idx].p.copy(p);
    f.slots[idx].q.slerpQuaternions(from.q, to.q, smooth(0.1, 0.85, k));
    // 화면에서 보이는 크기로 섞는다(가까워지며 커지기만)
    const camPos = c.handCam ?? (c.handCam = c.path.sample(H).pos.clone());
    const angFrom = from.s / Math.max(0.1, from.p.distanceTo(camPos));
    const angTo = to.s / Math.max(0.1, to.p.distanceTo(camPos));
    f.slots[idx].s = mix(angFrom, angTo, smooth(0, 1, k)) * Math.max(0.1, p.distanceTo(camPos));
    f.lit[idx] = mix(mix(1, 1.45, pick), 1.0, smooth(0.5, 1, k)) / mix(1, 0.6, smooth(T.handoff0 + 0.3, T.handoff, t));
    f.frame[idx] = mix(1, 0.89, smooth(0.6, 1, k));
  });
  f.uniforms.level.value = mix(f.uniforms.level.value, 1, smooth(t0, H, t));
  f.uniforms.sat.value = mix(f.uniforms.sat.value, 1, smooth(t0, H, t));
  // 다른 판·무대는 이음 끝으로 갈수록 어둡게(카드 두 장만 남는다)
  const dim = smooth(t0 + 0.3, H, t);
  for (let i = 0; i < f.count; i++) if (i !== run.pair[0] && i !== run.pair[1]) f.lit[i] *= mix(1, 0.25, dim);
  kit.exposure *= mix(1, 0.6, dim);
}

/** 실험·녹화용: 1568×764·390×844 대결 화면에서 잰 카드 그림 상자(px). 앱은 실제로 잰 값을 쓴다 */
export const LAB_RECTS = {
  desktop: { a: { x: 436, y: 186, w: 306, h: 408 }, b: { x: 826, y: 186, w: 306, h: 408 }, vw: 1568, vh: 764 },
  mobile: { a: { x: 16, y: 262, w: 166, h: 221 }, b: { x: 208, y: 262, w: 166, h: 221 }, vw: 390, vh: 844 },
};

export { STATUE_ORDER };
