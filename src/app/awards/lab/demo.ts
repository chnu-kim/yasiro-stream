// 실험 페이지 전용 데모: 키트가 하는 일을 한 줄로 보여 주는 오프닝 예시(후보 안무가 아니다)와 확인용 고정 구도.
// 데모 순서: 트로피 매크로 두 컷(0~6) → 석상 여섯 근접(6~13.2, 1.2초씩) → 모두 모인 와이드(13.2~16) → 92편 판이 켜짐(16~19).
import { CameraPath, EASE, macroOrbit, STATUE_ORDER, type CamKey, type OpeningKit, type StatueId } from '../stage/opening';

type V = [number, number, number];
const TROPHY_HEAD: V = [0, 7.05, 0];
const TROPHY_MID: V = [0, 4.4, 0];

/** 석상 앞 근접: 초점(face/prop) 앞쪽으로 dist, 옆으로 side 각(rad)만큼 돌아서 */
function statueKey(kit: OpeningKit, id: StatueId, name: 'face' | 'prop' | 'base', dist: number, side: number, lift: number, t: number, fov = 28): CamKey {
  const s = kit.statues[id]!;
  const f = s.focus(name);
  const yaw = s.group.rotation.y + side + (s.def.view ?? 0);
  const pos: V = [f.x + Math.sin(yaw) * dist, f.y + lift, f.z + Math.cos(yaw) * dist];
  return { t, pos, look: [f.x, f.y, f.z], fov };
}

let cached: { kit: OpeningKit; path: CameraPath } | null = null;

function demoPath(kit: OpeningKit): CameraPath {
  if (cached?.kit === kit) return cached.path;
  const keys: CamKey[] = [
    // 매크로 1: 기둥 아래에서 비틀린 금 기둥을 따라 천천히 올라감
    ...macroOrbit(TROPHY_MID, { t0: 0, t1: 3.2, from: -38, to: -12, r0: 2.6, r1: 2.3, y0: 3.4, y1: 4.6, fov: 30, aperture: 0.00018 }),
    // 매크로 2: 꿀붕이 머리, 아래에서 올려다보며 반대쪽으로
    ...macroOrbit(TROPHY_HEAD, { t0: 3.2, t1: 6.0, from: 26, to: 8, r0: 3.0, r1: 2.6, y0: 6.2, y1: 6.7, fov: 30, aperture: 0.00015 }).map((k, i) => (i === 0 ? { ...k, cut: true } : k)),
  ];
  STATUE_ORDER.forEach((id, i) => {
    const t = 6 + i * 1.2;
    const a = statueKey(kit, id, 'face', 3.4, 0.35, -0.3, t);
    const b = statueKey(kit, id, 'face', 2.9, 0.15, -0.5, t + 1.2);
    keys.push({ ...a, cut: true }, { ...b, ease: EASE.linear });
  });
  // 와이드: 모두 모인 장면, 아주 느린 밀기
  keys.push({ t: 13.2, pos: [0, 6.2, 30], look: [0, 4.4, -4], fov: 40, cut: true }, { t: 16, pos: [0, 5.8, 26.5], look: [0, 4.6, -4], fov: 40, ease: EASE.drift });
  keys.push({ t: 19, pos: [0, 6.0, 24.5], look: [0, 5.4, -4], fov: 42, ease: EASE.drift });
  const path = new CameraPath(keys);
  cached = { kit, path };
  return path;
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};

export function demoChoreography(t: number, kit: OpeningKit) {
  kit.camera.path = demoPath(kit);
  const g = kit.ctx.gains;
  // 오프닝 동안 입장 무대의 빛줄기·안개·금가루는 낮추고 벽은 끈다(92편은 키트 판이 맡는다)
  g.beams = 0.25;
  g.haze = 0.6;
  g.dust = 0.5;
  g.wall = 0;
  // 석상 림: 근접 차례인 석상은 세게, 와이드에서는 모두
  STATUE_ORDER.forEach((id, i) => {
    const s = kit.statues[id];
    if (!s) return;
    const at = 6 + i * 1.2;
    const own = smooth(at - 0.4, at, t) * (1 - 0.4 * smooth(at + 1.2, at + 1.6, t));
    s.rimLevel = Math.max(own, smooth(12.8, 13.6, t) * 0.85);
  });
  // 역광 한 번: 와이드로 넘어가는 순간 트로피 뒤
  kit.burst.position.set(0, 10, -10);
  kit.burst.target.position.set(0, 5, 0);
  kit.burst.intensity = 900 * smooth(13.0, 13.5, t) * (1 - 0.6 * smooth(14, 15.5, t));
  // 92편: 처음부터 호 벽 자리, 16초부터 가운데부터 켜짐
  const f = kit.posters;
  if (f) {
    f.blend(kit.layouts.arcWall, kit.layouts.arcWall, 1);
    const n = f.count;
    for (let i = 0; i < n; i++) {
      const order = Math.abs((i % Math.ceil(n / 5)) - Math.ceil(n / 5) / 2) / (n / 10);
      f.lit[i] = smooth(16 + order * 0.35, 16.6 + order * 0.35, t);
    }
    f.uniforms.level.value = 0.9;
    f.uniforms.sat.value = 0.85;
  }
}

/** 확인용 고정 구도 */
export function shotChoreography(name: string) {
  return (_t: number, kit: OpeningKit) => {
    const g = kit.ctx.gains;
    g.beams = 0.25;
    g.haze = 0.6;
    g.dust = 0.5;
    g.wall = 0;
    for (const id of STATUE_ORDER) if (kit.statues[id]) kit.statues[id]!.rimLevel = 0.85;
    kit.burst.intensity = 0;
    const f = kit.posters;
    if (f) {
      f.lit.fill(1);
      f.uniforms.level.value = 0.9;
      f.uniforms.sat.value = 0.85;
      f.blend(kit.layouts.arcWall, kit.layouts.arcWall, 1);
    }
    let key: CamKey;
    if (name.startsWith('statue-') || name.startsWith('part-')) {
      const part = name.startsWith('part-');
      const id = name.slice(part ? 5 : 7) as StatueId;
      for (const o of STATUE_ORDER) if (kit.statues[o]) kit.statues[o]!.rimLevel = o === id ? 1.1 : 0.2;
      const sh = kit.statues[id]!.shot(part ? 'part' : 'face');
      key = { t: 0, pos: sh.pos.toArray() as V, look: sh.look.toArray() as V, fov: 34, aperture: 0.0009 };
      if (f) f.uniforms.level.value = 0.03;
    } else if (name === 'macro1') {
      g.beams = 0; // 빛줄기(더하기 원뿔)가 기둥 앞에서 하얗게 번졌다
      key = { t: 0, pos: [0.75, 3.3, 1.55], look: [0, 6.3, 0], fov: 36, aperture: 0.0016 };
    } else if (name === 'macro2') {
      g.beams = 0;
      key = { t: 0, pos: [1.55, 7.35, 2.05], look: [0, 7.0, 0], fov: 32, aperture: 0.0016 };
    } else if (name === 'posters') {
      key = { t: 0, pos: [0, 7.5, 30], look: [0, 6.8, -6], fov: 42 };
    } else if (name === 'posters-floating' || name === 'posters-amphitheater' || name === 'posters-helix' || name === 'posters-ring') {
      const lay = name.slice(8) as 'floating' | 'amphitheater' | 'helix' | 'ring';
      if (f) f.blend(kit.layouts[lay], kit.layouts[lay], 1);
      key = { t: 0, pos: [0, 7.5, 27], look: [0, 5.2, -3], fov: 42 };
    } else {
      // wide
      key = { t: 0, pos: [0, 4.2, 19], look: [0, 6.6, -6], fov: 52 };
      if (f) f.uniforms.level.value = 0.1;
    }
    kit.camera.path = new CameraPath([key, { ...key, t: 1 }]);
  };
}

