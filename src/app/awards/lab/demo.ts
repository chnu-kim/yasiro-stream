// 실험 페이지 전용 데모: 키트가 하는 일을 한 줄로 보여 주는 오프닝 예시(후보 안무가 아니다)와 확인용 고정 구도.
// 데모 순서: 트로피 매크로 두 컷(0~6) → 석상 여섯 근접(6~13.2, 1.2초씩) → 모두 모인 와이드(13.2~16) → 92편 공개(16~20).
// r2(심사 r1): 오프닝 내내 입장 무대의 빛줄기(gains.beams)는 0, 매크로는 무대 조명을 낮추고 kit.macro로 옆 뒤 키 + 어두운 방 반사.
// 92편 공개는 따로 한 비트: 석상을 치우고 포스터에만 빛(오목 원통 + 밝기 물결). 세로 화면은 높은 띠(revealTall) 전용 구도.
import * as THREE from 'three';
import { CameraPath, EASE, macroOrbit, posterWave, STATUE_ORDER, type CamKey, type OpeningKit, type StatueId } from '../stage/opening';

type V = [number, number, number];
const TROPHY_HEAD: V = [0, 7.05, 0];

/** 석상 앞 근접: 초점(face/prop) 앞쪽으로 dist, 옆으로 side 각(rad)만큼 돌아서 */
function statueKey(kit: OpeningKit, id: StatueId, name: 'face' | 'prop' | 'base', dist: number, side: number, lift: number, t: number, fov = 28): CamKey {
  const s = kit.statues[id]!;
  const f = s.focus(name);
  const yaw = s.group.rotation.y + side + (s.def.view ?? 0);
  const pos: V = [f.x + Math.sin(yaw) * dist, f.y + lift, f.z + Math.cos(yaw) * dist];
  return { t, pos, look: [f.x, f.y, f.z], fov };
}

/** 와이드(가로·세로) */
const WIDE: CamKey & { pos: V } = { t: 0, pos: [0, 5.6, 23], look: [0, 6.6, -6], fov: 50, focus: 23, aperture: 0.00006 };
const WIDE_TALL: CamKey & { pos: V } = { t: 0, pos: [0, 6.5, 33], look: [0, 7.4, -6], fov: 44, focus: 33, aperture: 0 };
/** 92편 공개(가로: 오목 원통 정면, 세로: 높은 띠) */
const REVEAL: CamKey & { pos: V } = { t: 0, pos: [0, 5.9, 13.5], look: [0, 4.9, -4], fov: 50 };
const REVEAL_TALL: CamKey & { pos: V } = { t: 0, pos: [0, 8.2, 13.5], look: [0, 8.0, -3], fov: 86 };

let cached: { kit: OpeningKit; path: CameraPath; portrait: boolean } | null = null;

function demoPath(kit: OpeningKit): CameraPath {
  if (cached?.kit === kit && cached.portrait === kit.portrait) return cached.path;
  const keys: CamKey[] = [
    // 매크로 1: 꿀붕이 머리 옆 뒤에서 앞으로 미끄러짐(기둥 매크로는 뺐다: 빛 막대로 읽혔다, r1 심사 3)
    ...macroOrbit(TROPHY_HEAD, { t0: 0, t1: 3.2, from: 118, to: 72, r0: 2.7, r1: 2.5, y0: 7.6, y1: 7.35, fov: 30, aperture: 0.0016 }),
    // 매크로 2: 아래에서 올려다보며 반대쪽으로
    ...macroOrbit(TROPHY_HEAD, { t0: 3.2, t1: 6.0, from: 28, to: 10, r0: 3.0, r1: 2.6, y0: 6.3, y1: 6.7, fov: 30, aperture: 0.0016 }).map((k, i) => (i === 0 ? { ...k, cut: true } : k)),
  ];
  STATUE_ORDER.forEach((id, i) => {
    const t = 6 + i * 1.2;
    const sh = kit.statues[id]!.shot('face');
    const a: CamKey = { t, pos: sh.pos.toArray() as V, look: sh.look.toArray() as V, fov: 34, aperture: 0.0009, cut: true };
    const b = statueKey(kit, id, 'face', 1, 0, 0, t + 1.2);
    // 아주 조금 밀기(같은 구도 안에서 5%)
    const p = new THREE.Vector3(...(a.pos as V)).lerp(new THREE.Vector3(...(a.look as V)), 0.06);
    keys.push(a, { ...a, t: b.t, pos: p.toArray() as V, ease: EASE.linear, cut: false });
  });
  const portrait = kit.portrait;
  const W = portrait ? WIDE_TALL : WIDE;
  keys.push({ ...W, t: 13.2, cut: true }, { ...W, t: 16, pos: [W.pos[0], W.pos[1] - 0.3, W.pos[2] - 2.5], ease: EASE.drift });
  const R = portrait ? REVEAL_TALL : REVEAL;
  keys.push({ ...R, t: 16, cut: true }, { ...R, t: 20, pos: [R.pos[0], R.pos[1] + 0.3, R.pos[2] - 1.5], ease: EASE.drift });
  const path = new CameraPath(keys);
  cached = { kit, path, portrait };
  return path;
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};

/** 오프닝 동안 공통: 빛줄기·벽 끄고, 안개·금가루는 낮게 */
function baseGains(kit: OpeningKit) {
  const g = kit.ctx.gains;
  g.beams = 0;
  g.haze = 0.5;
  g.dust = 0.35;
  g.wall = 0;
  g.lights = 1;
  kit.macro = 0;
  kit.camera.portraitFov = 1.6;
}

/** 92편 공개 비트: 석상을 치우고 포스터에만 빛 */
function revealBeat(kit: OpeningKit, t: number, t0: number) {
  const f = kit.posters;
  if (!f) return;
  f.group.visible = true;
  const lay = kit.portrait ? kit.layouts.revealTall : kit.layouts.reveal;
  f.blend(lay, lay, 1);
  posterWave(f, t, { t0, origin: new THREE.Vector3(0, 4, -12), speed: 10, base: 0.04 });
  f.uniforms.level.value = 0.95;
  f.uniforms.sat.value = 0.9;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (s) s.group.visible = false;
  }
  kit.fill.intensity = 0;
  kit.ctx.gains.lights = 0.45;
  kit.debrisNear!.mesh.visible = false;
  if (kit.portrait) kit.camera.portraitFov = 1;
}

function statuesOn(kit: OpeningKit, rim: (id: StatueId) => number, key: (id: StatueId) => number) {
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.group.visible = true;
    s.rimLevel = rim(id);
    s.keyLevel = key(id);
    s.glowLevel = 0.07 * (s.def.glowGain ?? 1);
  }
  kit.fill.intensity = 1.4;
}

export function demoChoreography(t: number, kit: OpeningKit) {
  kit.camera.path = demoPath(kit);
  baseGains(kit);
  const g = kit.ctx.gains;
  const f = kit.posters;
  if (f) f.group.visible = false;
  kit.debrisNear!.mesh.visible = t > 13 && t < 16;
  // 매크로(0~6): 무대 트로피 조명은 낮추고 옆 뒤 좁은 키 + 어두운 방 반사
  const macro = 1 - smooth(5.8, 6.0, t);
  kit.macro = macro;
  g.lights = 1 - 0.92 * macro;
  // 매크로 동안 석상은 숨긴다(어둠 속 금속 트로피 하나: 지금 입장의 '와')
  const statueVis = t >= 6;
  // 석상 림·키: 근접 차례인 석상만, 와이드에서는 모두 낮게
  statuesOn(
    kit,
    (id) => {
      const at = 6 + STATUE_ORDER.indexOf(id) * 1.2;
      const own = smooth(at - 0.3, at, t) * (1 - smooth(at + 1.2, at + 1.4, t));
      return Math.max(own, smooth(12.9, 13.4, t) * 0.8);
    },
    (id) => {
      const at = 6 + STATUE_ORDER.indexOf(id) * 1.2;
      const own = smooth(at - 0.3, at, t) * (1 - smooth(at + 1.2, at + 1.4, t));
      return Math.max(own, smooth(12.9, 13.4, t) * 0.55);
    },
  );
  // 역광 한 번: 와이드로 넘어가는 순간 트로피 뒤
  if (!statueVis) for (const id of STATUE_ORDER) kit.statues[id]!.group.visible = false;
  kit.burst.position.set(0, 10, -10);
  kit.burst.target.position.set(0, 5, 0);
  kit.burst.intensity = 700 * smooth(13.0, 13.5, t) * (1 - 0.7 * smooth(14, 15.5, t));
  if (t >= 16) revealBeat(kit, t, 16.2);
}

/** 확인용 고정 구도 */
export function shotChoreography(name: string) {
  return (_t: number, kit: OpeningKit) => {
    baseGains(kit);
    const g = kit.ctx.gains;
    kit.burst.intensity = 0;
    const f = kit.posters;
    if (f) f.group.visible = false;
    kit.debrisNear!.mesh.visible = false;
    statuesOn(kit, () => 0.8, () => 0.55);
    let key: CamKey;
    if (name.startsWith('statue-') || name.startsWith('part-')) {
      const part = name.startsWith('part-');
      const id = name.slice(part ? 5 : 7) as StatueId;
      statuesOn(kit, (o) => (o === id ? 1 : 0.15), (o) => (o === id ? 1 : 0.1));
      const sh = kit.statues[id]!.shot(part ? 'part' : 'face');
      key = { t: 0, pos: sh.pos.toArray() as V, look: sh.look.toArray() as V, fov: 34, aperture: 0.0009 };
    } else if (name === 'macro1' || name === 'macro2') {
      kit.macro = 1;
      for (const id of STATUE_ORDER) kit.statues[id]!.group.visible = false;
      g.lights = 0.08;
      key =
        name === 'macro1'
          ? // 머리 옆 뒤에서(옆 뒤 키가 만든 반사 줄무늬)
            { t: 0, pos: [2.25, 7.55, -1.35], look: [0, 7.05, 0.1], fov: 30, aperture: 0.0016 }
          : { t: 0, pos: [1.35, 6.45, 2.25], look: [0, 7.0, 0], fov: 32, aperture: 0.0016 };
    } else if (name === 'posters') {
      revealBeat(kit, 99, 0);
      key = kit.portrait ? REVEAL_TALL : REVEAL;
    } else if (name === 'posters-floating' || name === 'posters-amphitheater' || name === 'posters-helix' || name === 'posters-ring') {
      const lay = name.slice(8) as 'floating' | 'amphitheater' | 'helix' | 'ring';
      revealBeat(kit, 99, 0);
      if (f) f.blend(kit.layouts[lay], kit.layouts[lay], 1);
      key = { t: 0, pos: [0, 7.5, 27], look: [0, 5.2, -3], fov: 42 };
    } else {
      // wide: 모두 모인 장면(전경 큰 파편은 초점 밖)
      kit.debrisNear!.mesh.visible = true;
      key = kit.portrait ? WIDE_TALL : WIDE;
    }
    kit.camera.path = new CameraPath([key, { ...key, t: 1 }]);
  };
}
