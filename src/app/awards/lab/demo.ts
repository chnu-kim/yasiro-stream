// 실험 페이지 전용 데모: 키트가 하는 일을 한 줄로 보여 주는 오프닝 예시(후보 안무가 아니다)와 확인용 고정 구도.
// 데모 순서: 트로피 매크로 두 컷(0~6) → 석상 여섯 근접(6~13.2, 1.2초씩) → 모두 모인 와이드(13.2~16) → 92편 공개(16~20).
// r2(심사 r1): 오프닝 내내 입장 무대의 빛줄기(gains.beams)는 0, 매크로는 무대 조명을 낮추고 kit.macro로 옆 뒤 키 + 반사 환경.
// r3(심사 r2): 매크로는 디테일 있는 부위만(받침 '2026' 돋을새김 띠, 비틀린 기둥), 근접은 부분만, 와이드는 반원 배치 + 전경 석상,
// 92편은 트로피 앞 점광(keyMix)으로 비추고 벽을 따라 미끄러진다. 세로 화면은 전용 배치(STATUE_TOWER)·구도.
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
const WIDE: CamKey & { pos: V } = { t: 0, pos: [0, 4.4, 20.5], look: [0, 6.2, -4], fov: 52, focus: 18, aperture: 0.00005 };
const WIDE_TALL: CamKey & { pos: V } = { t: 0, pos: [0, 6.2, 27], look: [0, 9.6, -4], fov: 62, focus: 24, aperture: 0 };
/** 92편 공개(가로: 오목 원통 정면, 세로: 높은 띠) */
const REVEAL: CamKey & { pos: V } = { t: 0, pos: [0, 5.9, 13.5], look: [0, 4.9, -4], fov: 50 };
const REVEAL_FROM: CamKey & { pos: V } = { t: 0, pos: [-4.2, 4.6, 7.5], look: [-6.5, 5.0, -5.5], fov: 44, focus: 9, aperture: 0.0004 };
const REVEAL_TALL: CamKey & { pos: V } = { t: 0, pos: [0, 9.0, 8.8], look: [0, 9.0, -6], fov: 66 };
/** 매크로 1: 받침 둘레 '2026' 돋을새김 띠를 비스듬히(글자가 심도 속으로 물러난다) */
const MACRO1: CamKey & { pos: V } = { t: 0, pos: [1.42, 1.9, 1.76], look: [0.5, 1.75, 1.08], fov: 30, focus: 1.12, aperture: 0.0016 };
const MACRO1_END: V = [1.66, 1.93, 1.36];
/** 매크로 2: 비틀린 기둥을 아래에서 올려다보며(긴 반사띠가 결을 따라 흐른다) */
const MACRO2: CamKey & { pos: V } = { t: 0, pos: [1.3, 3.05, 1.45], look: [0, 4.9, 0], fov: 38, focus: 1.55, aperture: 0.0014 };

let cached: { kit: OpeningKit; path: CameraPath; portrait: boolean } | null = null;

function demoPath(kit: OpeningKit): CameraPath {
  if (cached?.kit === kit && cached.portrait === kit.portrait) return cached.path;
  const keys: CamKey[] = [
    // 매크로 1: '2026' 띠를 따라 미끄러짐
    { ...MACRO1, t: 0 },
    { ...MACRO1, t: 3.0, pos: MACRO1_END, look: [0.78, 1.75, 0.86], ease: EASE.drift },
    // 매크로 2: 기둥을 아래에서 위로 돌며
    ...macroOrbit([0, 4.3, 0], { t0: 3.0, t1: 6.0, from: 42, to: 18, r0: 1.75, r1: 1.6, y0: 3.2, y1: 3.6, fov: 34, aperture: 0.0016 }).map((k, i) => (i === 0 ? { ...k, cut: true } : k)),
  ];
  void TROPHY_HEAD;
  STATUE_ORDER.forEach((id, i) => {
    const t = 6 + i * 1.2;
    const sh = kit.statues[id]!.shot('part');
    const a: CamKey = { t, pos: sh.pos.toArray() as V, look: sh.look.toArray() as V, fov: 34, aperture: 0.0009, cut: true };
    const b = statueKey(kit, id, 'face', 1, 0, 0, t + 1.2);
    const p = new THREE.Vector3(...(a.pos as V)).lerp(new THREE.Vector3(...(a.look as V)), 0.06);
    keys.push(a, { ...a, t: b.t, pos: p.toArray() as V, ease: EASE.linear, cut: false });
  });
  const portrait = kit.portrait;
  const W = portrait ? WIDE_TALL : WIDE;
  keys.push({ ...W, t: 13.2, cut: true }, { ...W, t: 16, pos: [W.pos[0], W.pos[1] - 0.3, W.pos[2] - 2.0], ease: EASE.drift });
  if (portrait) keys.push({ ...REVEAL_TALL, t: 16, cut: true }, { ...REVEAL_TALL, t: 20, pos: [0, 9.2, 8.0], ease: EASE.drift });
  else keys.push({ ...REVEAL_FROM, t: 16, cut: true }, { ...REVEAL, t: 20, ease: EASE.inOut });
  const path = new CameraPath(keys);
  cached = { kit, path, portrait };
  return path;
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};

/** 오프닝 동안 공통: 빛줄기·벽 끄고, 안개·금가루는 낮게, 뒤 하늘 안개 옅게, 바닥 반사 줄임 */
function baseGains(kit: OpeningKit) {
  const g = kit.ctx.gains;
  g.beams = 0;
  g.haze = 0.4;
  g.dust = 0.3;
  g.wall = 0;
  g.lights = 1;
  kit.macro = 0;
  kit.camera.portraitFov = kit.portrait ? 1 : 1.6;
  kit.backdrop.level = 0.55;
  g.halo = 1;
  kit.floorReflect = 0.3;
  kit.stairEdge = 0.5;
  if (kit.debris) kit.debris.mesh.visible = true;
  if (kit.engraving) kit.engraving.visible = true;
}

/** 92편 공개 비트: 석상을 치우고 포스터에만 빛(트로피 앞 점광) */
function revealBeat(kit: OpeningKit, t: number, t0: number) {
  const f = kit.posters;
  if (!f) return;
  f.group.visible = true;
  const lay = kit.portrait ? kit.layouts.revealTall : kit.layouts.reveal;
  f.blend(lay, lay, 1);
  posterWave(f, t, { t0, origin: new THREE.Vector3(0, 4, -12), speed: 10, base: 0.04 });
  f.uniforms.level.value = 1.25;
  f.uniforms.sat.value = 0.88;
  f.uniforms.keyMix.value = 1;
  f.uniforms.keyPos.value.set(0, kit.portrait ? 9 : 6.2, 2.5);
  f.uniforms.keyRange.value = kit.portrait ? 9 : 10.5;
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (s) s.group.visible = false;
  }
  kit.fill.intensity = 0;
  kit.ctx.gains.lights = 0.45;
  kit.backdrop.level = 0.3;
  kit.debrisNear!.mesh.visible = false;
}

function statuesOn(kit: OpeningKit, rim: (id: StatueId) => number, key: (id: StatueId) => number) {
  for (const id of STATUE_ORDER) {
    const s = kit.statues[id];
    if (!s) continue;
    s.group.visible = true;
    kit.showStatue(id, true);
    s.rimLevel = rim(id);
    s.keyLevel = key(id);
    s.glowLevel = 0.07 * (s.def.glowGain ?? 1);
  }
  kit.fill.intensity = 1.0;
}

/** 매크로 키: 대상 p 쪽으로 from에서 좁게 */
function macroKeyAt(kit: OpeningKit, from: V, to: V) {
  kit.macroKey.position.set(...from);
  kit.macroKey.target.position.set(...to);
  kit.macroKey.target.updateMatrixWorld();
}

export function demoChoreography(t: number, kit: OpeningKit) {
  kit.camera.path = demoPath(kit);
  baseGains(kit);
  const g = kit.ctx.gains;
  const f = kit.posters;
  if (f) f.group.visible = false;
  kit.debrisNear!.mesh.visible = t > 13 && t < 16;
  // 매크로(0~6): 무대 트로피 조명은 거의 끄고 옆 뒤 좁은 키 + 긴 라이트 카드 반사
  const macro = 1 - smooth(5.8, 6.0, t);
  kit.macro = macro;
  g.lights = 1 - 0.97 * macro;
  g.halo = 1 - macro;
  kit.stairEdge = 0.5 * (1 - macro);
  if (kit.portrait && macro > 0.5) kit.camera.portraitFov = 1.9;
  if (kit.debris) kit.debris.mesh.visible = macro < 0.5;
  if (t < 3) macroKeyAt(kit, [-1.53, 3.16, 2.68], [0.5, 1.76, 1.08]);
  else macroKeyAt(kit, [0.6, 9.5, -4.5], [0, 5.4, 0]);
  if (macro > 0) kit.backdrop.level = 0;
  const statueVis = t >= 6;
  statuesOn(
    kit,
    (id) => {
      const at = 6 + STATUE_ORDER.indexOf(id) * 1.2;
      const own = smooth(at - 0.3, at, t) * (1 - smooth(at + 1.2, at + 1.4, t));
      return Math.max(own, smooth(12.9, 13.4, t) * 0.85);
    },
    (id) => {
      const at = 6 + STATUE_ORDER.indexOf(id) * 1.2;
      const own = smooth(at - 0.3, at, t) * (1 - smooth(at + 1.2, at + 1.4, t));
      return Math.max(own * 0.8, smooth(12.9, 13.4, t) * 0.5);
    },
  );
  if (!statueVis) for (const id of STATUE_ORDER) kit.statues[id]!.group.visible = false;
  // 역광 한 번: 와이드로 넘어가는 순간 트로피 뒤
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
    statuesOn(kit, () => 0.85, () => 0.5);
    let key: CamKey;
    if (name.startsWith('statue-') || name.startsWith('part-')) {
      const part = name.startsWith('part-');
      const id = name.slice(part ? 5 : 7) as StatueId;
      statuesOn(kit, (o) => (o === id ? 1 : 0.15), (o) => (o === id ? 0.8 : 0.1));
      const sh = kit.statues[id]!.shot(part ? 'part' : 'face');
      key = { t: 0, pos: sh.pos.toArray() as V, look: sh.look.toArray() as V, fov: 34, aperture: 0.0009, focus: sh.pos.distanceTo(sh.look) };
    } else if (name === 'silhouette') {
      // 완전 역광 한 컷: 일라오이 바로 뒤 위에서 따뜻한 흰빛, 앞 키 0, 뒤 하늘 안개를 조금 올린다
      const s = kit.statues.illaoi!;
      statuesOn(kit, (o) => (o === 'illaoi' ? 0.35 : 0), () => 0);
      kit.fill.intensity = 0;
      g.lights = 0.15;
      kit.backdrop.level = 1.1;
      const head = s.focus('face');
      const back = s.focus([0, 7.5, -5]);
      kit.burst.position.copy(back);
      kit.burst.target.position.copy(head);
      kit.burst.target.updateMatrixWorld();
      kit.burst.intensity = 900;
      const front = s.focus([0.6, 2.2, 7.5]);
      key = { t: 0, pos: front.toArray() as V, look: s.focus([0, 4.3, 0]).toArray() as V, fov: 40, aperture: 0 };
    } else if (name === 'macro1' || name === 'macro2') {
      kit.macro = 1;
      kit.backdrop.level = 0;
      for (const id of STATUE_ORDER) kit.statues[id]!.group.visible = false;
      g.lights = 0.03;
      g.halo = 0;
      kit.stairEdge = 0;
      if (kit.portrait) kit.camera.portraitFov = 1.9;
      if (kit.debris) kit.debris.mesh.visible = false;
      if (name === 'macro1') {
        macroKeyAt(kit, [-1.53, 3.16, 2.68], [0.5, 1.76, 1.08]);
        key = MACRO1;
      } else {
        macroKeyAt(kit, [0.6, 9.5, -4.5], [0, 5.4, 0]);
        key = MACRO2;
      }
    } else if (name === 'posters') {
      revealBeat(kit, 99, 0);
      key = kit.portrait ? REVEAL_TALL : REVEAL;
    } else if (name === 'posters-slide') {
      revealBeat(kit, 99, 0);
      key = REVEAL_FROM;
    } else if (name === 'posters-floating' || name === 'posters-amphitheater' || name === 'posters-helix' || name === 'posters-ring') {
      const lay = name.slice(8) as 'floating' | 'amphitheater' | 'helix' | 'ring';
      revealBeat(kit, 99, 0);
      if (f) f.blend(kit.layouts[lay], kit.layouts[lay], 1);
      key = { t: 0, pos: [0, 7.5, 27], look: [0, 5.2, -3], fov: 42 };
    } else {
      // wide: 모두 모인 장면(전경 큰 파편은 초점 밖). 트로피 뒤 역광을 약하게 깔아 실루엣을 분리
      kit.debrisNear!.mesh.visible = true;
      kit.burst.position.set(0, 10, -10);
      kit.burst.target.position.set(0, 7.5, 0);
      kit.burst.target.updateMatrixWorld();
      kit.burst.intensity = 260;
      kit.backdrop.level = 0.9;
      key = kit.portrait ? WIDE_TALL : WIDE;
    }
    kit.camera.path = new CameraPath([key, { ...key, t: 1 }]);
  };
}
