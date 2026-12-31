// 오프닝 5차 컷1 둘째 비교(실험 페이지 전용, ?opening=O5&cam=A2|T1|T2|T3). 룩은 O5(a24f385) 그대로.
// A2: 고친 A(고정 카메라, 빛만 지나감). '2026 · YASIRO'가 '2'부터 한 화면에 들어오게 물러나 정면으로, 시작 프레임에서도 글자 형태가 읽히게.
// T1~T3: A2(0~3초) 뒤에 92편 와이드로. 와이드는 셋 모두 같은 구도·배치.
//   T1 하드 컷 → 고정 와이드, 92편이 트로피에서 바깥으로 차례로 켜진다
//   T2 띠가 어둠에 잠김 → 검은 동안만 카메라를 와이드 자리로 → 트로피·92편이 어둠에서 떠오른다(카메라 움직임은 보이지 않는다)
//   T3 A2 구도에서 천천히 물러나며 92편이 드러난다(비교 기준)
// 와이드: 92편을 트로피 뒤 반원 객석(계단 단 위 4줄, 세로 화면은 6줄)에 세우고 트로피 바로 뒤는 통로로 비운다(트로피가 판을 가리지 않게).
// 단은 입장 무대 단상과 같은 검은 대리석 + 앞 모서리 금선.
import * as THREE from 'three';
import { HermitePath, type HKey } from './hermite';
import type { OpeningKit, Slot } from './index';
import { O5, BAND_Y, around, phraseGlyphSpans, type OpeningRun } from './O5';

export type WideVariant = 'A2' | 'T1' | 'T2' | 'T3' | 'A3' | 'A4';
export const WIDE_LEN: Record<WideVariant, number> = { A2: 3.6, T1: 6.6, T2: 6.8, T3: 7.0, A3: 4.8, A4: 4.6 };

type V = [number, number, number];
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const onBand = (a: number, dy = 0.012): V => around(a, 1.2, BAND_Y + dy);
const POSTER_H = 4 / 3;

// ── 근접(A2) ──
/** 문구 '2026 · YASIRO'는 방위 −36°~+22°. 가운데 −7°를 정면으로 보고 화면 폭에 다 들어오게 물러난다 */
const CLOSE_A = -7;
function closeShot(portrait: boolean): { pos: V; look: V; fov: number } {
  if (portrait) {
    // 세로: 문구 폭(약 1.2m)이 화면 폭에 들어오게 더 물러나고, 띠를 화면 아래 1/3에 두어 위로 받침·기둥이 선다
    return { pos: around(CLOSE_A, 3.55, 1.7), look: onBand(CLOSE_A, 0.3), fov: 50 };
  }
  return { pos: around(CLOSE_A, 2.75, 1.76), look: onBand(CLOSE_A, 0.02), fov: 20 };
}

// ── 와이드 ──
interface WideShot {
  pos: V;
  look: V;
  fov: number;
}
function wideShot(portrait: boolean): WideShot {
  return portrait ? { pos: [0, 3.4, 12.0], look: [0, 7.8, -5], fov: 64 } : { pos: [0, 3.0, 13.2], look: [0, 5.2, -4], fov: 44 };
}

interface Auditorium {
  slots: Slot[];
  tiers: THREE.Group;
  /** 단 앞 모서리 금선(빛을 받지 않는 재질): 떠오름에 맞춰 밝기를 곱한다 */
  edge: THREE.MeshBasicMaterial;
  edgeColor: THREE.Color;
  /** 단 대리석(빛·반사를 받는다). audHouse가 끝 장면에서 객석을 끌 때 쓴다 */
  marble: THREE.MeshPhysicalMaterial;
  marbleColor: THREE.Color;
}
const CENTER = new THREE.Vector3(0, 0, -1.5);

/** 반원 객석: 줄마다 단(검은 대리석 + 앞 모서리 금선) 위에 판을 세운다. 트로피 바로 뒤(±AISLE)는 통로 */
function auditorium(n: number, portrait: boolean): Auditorium {
  const o = portrait
    ? // 세로: 좁고 높은 객석(10줄, 호 52°). 화면 폭에 다 들어오고 트로피 뒤 위로 쌓인다
      { rows: 10, r0: 9, gap: 0.8, rise: 1.36, y0: 1.5, arc: THREE.MathUtils.degToRad(58), size: 0.95, aisle: THREE.MathUtils.degToRad(6.5) }
    : { rows: 5, r0: 10, gap: 1.3, rise: 1.95, y0: 1.6, arc: THREE.MathUtils.degToRad(148), size: 1.2, aisle: THREE.MathUtils.degToRad(6.5) };
  const half = o.arc / 2;
  const lens = Array.from({ length: o.rows }, (_, r) => (o.r0 + r * o.gap) * (o.arc - 2 * o.aisle));
  const total = lens.reduce((a, b) => a + b, 0);
  const counts = lens.map((l) => Math.floor((n * l) / total));
  let left = n - counts.reduce((a, b) => a + b, 0);
  for (let r = o.rows - 1; left > 0; r = (r - 1 + o.rows) % o.rows, left--) counts[r]++;
  const slots: Slot[] = [];
  const tiers = new THREE.Group();
  tiers.name = 'o5-auditorium';
  // 카메라가 객석 원 밖에서 오목한 안쪽을 보므로 양면
  const marble = new THREE.MeshPhysicalMaterial({ color: 0x0b0907, metalness: 0.2, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
  const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc9a24e).multiplyScalar(0.3), fog: true, side: THREE.DoubleSide });
  const m4 = new THREE.Matrix4();
  counts.forEach((cnt, r) => {
    const R = o.r0 + r * o.gap;
    const y = o.y0 + r * o.rise;
    // 양쪽 날개에 반씩(가운데 통로)
    const sides = [Math.ceil(cnt / 2), Math.floor(cnt / 2)];
    sides.forEach((c, side) => {
      const a0 = side === 0 ? -half : o.aisle;
      const a1 = side === 0 ? -o.aisle : half;
      for (let i = 0; i < c; i++) {
        const a = a0 + ((a1 - a0) * (i + 0.5)) / c;
        const p = new THREE.Vector3(CENTER.x + Math.sin(a) * R, y + (o.size * POSTER_H) / 2 + 0.06, CENTER.z - Math.cos(a) * R);
        // 판은 트로피 쪽(가운데)을 보고, 위 줄은 조금 아래를 본다
        const to = new THREE.Vector3(CENTER.x, y + 0.6 - r * 0.35, CENTER.z);
        m4.lookAt(to, p, new THREE.Vector3(0, 1, 0));
        slots.push({ p, q: new THREE.Quaternion().setFromRotationMatrix(m4), s: o.size });
      }
      // 단: 윗면(고리 조각) + 앞면(원통 조각) + 앞 모서리 금선
      // RingGeometry 각 θ(+x에서 반시계, x축 −90° 회전 뒤 (cos θ, 0, −sin θ)) ↔ 방위 a(x = sin a, z = −cos a): θ = π/2 − a
      const len = a1 - a0;
      const top = new THREE.Mesh(new THREE.RingGeometry(R - 0.55, R + 0.75, 48, 1, Math.PI / 2 - a1, len), marble);
      top.rotation.x = -Math.PI / 2;
      top.position.set(CENTER.x, y, CENTER.z);
      const front = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.55, R - 0.55, y, 48, 1, true, Math.PI - a1, len), marble);
      front.position.set(CENTER.x, y / 2, CENTER.z);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.54, R - 0.54, 0.02, 48, 1, true, Math.PI - a1, len), edge);
      lip.position.set(CENTER.x, y - 0.01, CENTER.z);
      tiers.add(top, front, lip);
    });
  });
  tiers.userData.dispose = () => {
    tiers.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
    marble.dispose();
    edge.dispose();
  };
  return { slots, tiers, edge, edgeColor: edge.color.clone(), marble, marbleColor: marble.color.clone() };
}

/** 객석 단(대리석 반사·앞 모서리 금선)을 k(1 → 0)만큼 남긴다. 객석이 아직 없으면 아무것도 하지 않는다.
 *  1은 처음 만든 상태 그대로다. 끝 장면에서 벽 포스터와 같은 곡선으로 끄고, 오프닝 첫머리에서 1로 되돌린다.
 *  벽 포스터만 끄면 단 윗면의 조명 반사(T자 띠)가 판이 내려올 때까지 남았다(녹화 it3-d 11.47초, 휘도 20~28, 바탕 7).
 *  clearcoat는 0이 되면 셰이더를 다시 컴파일하므로(three WebGLPrograms HAS_CLEARCOAT) 아주 작은 값에서 멈춘다 */
export function audHouse(kit: OpeningKit, k: number) {
  if (aud?.kit !== kit) return;
  // 1로 되돌리기는 끈 적이 있을 때만(금선은 moveLook이 떠오름에 맞춰 칠하므로 매 프레임 덮지 않는다)
  if (k >= 1 && !audHoused) return;
  audHoused = k < 1;
  const a = aud.a;
  a.edge.color.copy(a.edgeColor).multiplyScalar(k);
  a.marble.color.copy(a.marbleColor).multiplyScalar(k);
  a.marble.specularIntensity = k;
  a.marble.envMapIntensity = k;
  a.marble.clearcoat = Math.max(0.6 * k, 1e-4);
}

let aud: { kit: OpeningKit; portrait: boolean; a: Auditorium } | null = null;
let audHoused = false;
function getAud(kit: OpeningKit): Auditorium {
  if (aud?.kit === kit && aud.portrait === kit.portrait) return aud.a;
  if (aud) {
    aud.kit.ctx.scene.remove(aud.a.tiers);
    (aud.a.tiers.userData.dispose as () => void)();
  }
  const a = auditorium(kit.posters?.count ?? 92, kit.portrait);
  kit.ctx.scene.add(a.tiers);
  aud = { kit, portrait: kit.portrait, a };
  return a;
}

const pathOf = (pos: V, look: V, fov: number, focus?: number, aperture = 0): HermitePath =>
  new HermitePath([
    { t: -10, pos, look, fov, focus, aperture },
    { t: 99, pos, look, fov, focus, aperture },
  ]);

let paths: { kit: OpeningKit; v: WideVariant; portrait: boolean; close: HermitePath; wide: HermitePath; pull: HermitePath } | null = null;
function getPaths(kit: OpeningKit, v: WideVariant) {
  if (paths?.kit === kit && paths.v === v && paths.portrait === kit.portrait) return paths;
  const portrait = kit.portrait;
  const c = closeShot(portrait);
  const w = wideShot(portrait);
  const cf = new THREE.Vector3(...c.pos).distanceTo(new THREE.Vector3(...c.look));
  const close = pathOf(c.pos, c.look, c.fov, cf, 0.0011);
  const wide = pathOf(w.pos, w.look, w.fov, 14, 0);
  // T3: 3.0초부터 3.4초 동안 천천히 물러나며 고개를 든다(처음·끝 속도 0)
  const mid: HKey = {
    t: 4.9,
    pos: [lerp(c.pos[0], w.pos[0], 0.45), lerp(c.pos[1], w.pos[1], 0.35), lerp(c.pos[2], w.pos[2], 0.42)],
    look: [lerp(c.look[0], w.look[0], 0.5), lerp(c.look[1], w.look[1], 0.4), lerp(c.look[2], w.look[2], 0.5)],
    fov: lerp(c.fov, w.fov, 0.55),
    focus: 6,
    aperture: 0.0003,
  };
  const pull = new HermitePath([
    { t: -10, pos: c.pos, look: c.look, fov: c.fov, focus: cf, aperture: 0.0011 },
    { t: 3.0, pos: c.pos, look: c.look, fov: c.fov, focus: cf, aperture: 0.0011 },
    mid,
    { t: 6.4, pos: w.pos, look: w.look, fov: w.fov, focus: 14, aperture: 0 },
    { t: 99, pos: w.pos, look: w.look, fov: w.fov, focus: 14, aperture: 0 },
  ]);
  paths = { kit, v, portrait, close, wide, pull };
  return paths;
}

/** 근접 상태: O5 미끄러짐 한가운데(3.0초)의 룩 + 빛 경계가 문구를 지나간다. 시작 프레임에서도 글자 형태가 읽힌다 */
function closeLook(kit: OpeningKit, run: OpeningRun, t: number) {
  O5.choreograph(3.0, kit, run);
  const p = sm(0.3, 2.6, t);
  const wake = lerp(-50, 34, clamp01((t - 0.3) / 2.3));
  const rk = kit.burst;
  rk.position.set(...around(wake - 58, 2.6, BAND_Y + 0.22));
  rk.target.position.set(...around(wake - 8, 1.2, BAND_Y + 0.017));
  rk.target.updateMatrixWorld();
  rk.intensity = 20;
  // 기다리는 상태도 글자가 형태로 읽히게(지난 A는 0.17·0.025라 '2'가 어둠에 잠겼다): 위 키가 글자 윗면을, 반사 환경이 테를 잡는다
  kit.macroKeyLevel = 0.09 + 0.13 * p;
  kit.macroEnvLevel = lerp(0.24, 0.44, p);
  // 위 앞 키를 문구 가운데로(O5는 미끄러짐 각을 따라갔다)
  const mk = kit.macroKey;
  mk.position.set(...around(CLOSE_A + 8, 3.4, BAND_Y + 2.6));
  mk.target.position.set(...around(CLOSE_A, 1.2, BAND_Y));
  mk.target.updateMatrixWorld();
  mk.angle = 0.6;
}

/** 와이드 상태: O5 와이드(7.6초) 룩에 객석 배치·트로피 주인공 조명을 얹는다. rise 0~1 = 어둠에서 떠오르는 정도, wave0 = 92편 물결 시작 */
function wideLook(kit: OpeningKit, run: OpeningRun, t: number, rise: number, wave0: number, o5t = 7.6) {
  O5.choreograph(o5t, kit, { pair: null, cards: null });
  void run;
  const g = kit.ctx.gains;
  const a = getAud(kit);
  a.tiers.visible = true;
  const portrait = kit.portrait;
  // 트로피가 주인공: 무대 조명을 0.3 → 0.8(위 키·옆 림·뒤 역광), 링(헤일로)은 0.45
  g.lights = 0.8 * rise;
  g.halo = 0.45 * rise;
  kit.stairEdge = 0.5 * rise;
  kit.backdrop.level = 0.25 * rise;
  kit.floorReflect = 0.2;
  floorDim(kit, 0.2);
  const f = kit.posters;
  if (!f) return;
  f.group.visible = true;
  f.blend(a.slots, a.slots, 1);
  f.flat.fill(0);
  f.pop.fill(0);
  const origin = new THREE.Vector3(0, 6.5, -1.5);
  const speed = portrait ? 9 : 10;
  for (let i = 0; i < f.count; i++) {
    const ti = wave0 + f.slots[i].p.distanceTo(origin) / speed;
    const k = clamp01((t - ti) / 0.4);
    const on = k * k * (3 - 2 * k);
    const d = (t - ti - 0.4) / 0.45;
    f.lit[i] = rise * (0.08 + 0.92 * on) + 0.15 * Math.exp(-d * d) * on;
  }
  // 벽이 어둡다는 지적: 밝기 0.9 → 1.25, 채도 0.9. 점광은 트로피 앞 위에서 객석을 고르게
  f.uniforms.level.value = 1.25;
  f.uniforms.sat.value = 0.9;
  f.uniforms.keyMix.value = 0.55;
  f.uniforms.keyPos.value.set(0, 7, 4);
  f.uniforms.keyRange.value = 30;
}

export function hideWide(kit: OpeningKit) {
  if (aud?.kit === kit) aud.a.tiers.visible = false;
  floorDim(kit, 1);
}

/** 바닥 막 색(세로 화면은 반사판이 없어 바닥이 위 조명을 받아 밝은 베이지 띠가 됐다). k = 원래 색 배율 */
let floorRec: { kit: OpeningKit; m: THREE.MeshStandardMaterial; c: THREE.Color } | null = null;
function floorDim(kit: OpeningKit, k: number) {
  if (floorRec?.kit !== kit) {
    floorRec = null;
    for (const o of kit.ctx.scene.children) {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (m.isMesh && m.geometry?.type === 'CircleGeometry' && !(o as unknown as { isReflector?: boolean }).isReflector && mat?.isMeshStandardMaterial) {
        floorRec = { kit, m: mat, c: mat.color.clone() };
        break;
      }
    }
    if (!floorRec) return;
  }
  floorRec.m.color.copy(floorRec.c).multiplyScalar(k);
}

export function wideClip(v: WideVariant, t: number, kit: OpeningKit, run: OpeningRun) {
  if (v === 'A3') return turntable(t, kit, run);
  if (v === 'A4') return turntable4(t, kit, run);
  const P = getPaths(kit, v);
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  kit.exposure = 1;
  if (v === 'A2' || t < 3.0) {
    closeLook(kit, run, t);
    hideWide(kit);
    kit.camera.path = v === 'T3' ? P.pull : P.close;
    // T2: 빛이 다 지나간 뒤 띠가 어둠에 잠긴다(빛이 꺼진다)
    if (v === 'T2') darken(kit, 1 - sm(2.75, 3.0, t));
    return;
  }
  if (v === 'T1') {
    // 하드 컷 → 고정 와이드. 트로피는 컷 순간부터 서 있고 92편이 트로피에서 바깥으로
    wideLook(kit, run, t, 1, 3.25);
    kit.camera.path = P.wide;
    return;
  }
  if (v === 'T2') {
    // 3.0–3.45 완전한 어둠(이때만 카메라가 와이드 자리로) → 트로피가 역광·위 키로 떠오르고(3.45–4.6), 92편이 4.1부터 물결로
    if (t < 3.45) {
      closeLook(kit, run, 2.9);
      hideWide(kit);
      darken(kit, 0);
      kit.camera.path = P.close;
      return;
    }
    wideLook(kit, run, t, sm(3.45, 4.6, t), 4.1);
    kit.camera.path = P.wide;
    return;
  }
  // T3: 물러나는 동안 O5의 근접 → 와이드 룩 변화를 같은 비율로 따라간다
  const k = clamp01((t - 3.0) / 3.4);
  if (k < 0.55) {
    O5.choreograph(lerp(4.6, 6.0, k / 0.55), kit, { pair: null, cards: null });
    const a = getAud(kit);
    a.tiers.visible = true;
    // O5 원통 대신 객석으로(같은 와이드 배치)
    wideLookPosters(kit, t, 4.0, sm(3.4, 4.8, t));
    floorDim(kit, lerp(1, 0.2, k / 0.55));
  } else {
    wideLook(kit, run, t, 1, 4.0, lerp(6.0, 7.6, (k - 0.55) / 0.45));
    const g = kit.ctx.gains;
    g.lights = lerp(0.3, 0.8, sm(0.55, 1, k));
  }
  kit.camera.path = P.pull;
}

function wideLookPosters(kit: OpeningKit, t: number, wave0: number, vis: number) {
  const a = getAud(kit);
  const f = kit.posters;
  if (!f) return;
  f.group.visible = vis > 0.01;
  f.blend(a.slots, a.slots, 1);
  f.flat.fill(0);
  f.pop.fill(0);
  const origin = new THREE.Vector3(0, 6.5, -1.5);
  for (let i = 0; i < f.count; i++) {
    const ti = wave0 + f.slots[i].p.distanceTo(origin) / 10;
    const k = clamp01((t - ti) / 0.4);
    f.lit[i] = vis * (0.08 + 0.92 * k * k * (3 - 2 * k));
  }
  f.uniforms.level.value = 1.25;
  f.uniforms.sat.value = 0.9;
  f.uniforms.keyMix.value = 0.55;
  f.uniforms.keyPos.value.set(0, 7, 4);
  f.uniforms.keyRange.value = 30;
}

/** 띠에 닿는 빛을 k(1 → 0)만큼 남긴다. 0이면 화면이 검다 */
export function darken(kit: OpeningKit, k: number) {
  kit.burst.intensity *= k;
  kit.macroKeyLevel *= k;
  kit.macroEnvLevel *= k;
  kit.backdrop.level *= k;
  kit.ctx.gains.lights *= k;
  // 테·반사가 완전히 꺼지도록 노출도 함께(0이면 검정)
  kit.exposure = Math.max(k, 0.0001);
}

// ── A3: 첫 A 구도(띠를 비스듬히 가까이) 고정 + 트로피 턴테이블 ──
// 트로피(받침 띠 포함)가 수직축으로 아주 느리게 돌아 문구가 화면 오른쪽(띠 지평선)에서 흘러 들어온다.
// 시작은 '· AWARDS ·'가 보이고 '2026'은 아직 지평선 너머 → '2'부터 차례로 들어와 끝 1.5초는 '2026 · YASIRO'가 한 화면에 머문다.
// 스치는 빛은 월드에 고정: 도는 글자가 빛 경계를 넘으며 차례로 깨어난다(빛은 움직이지 않는다)
const A3_LEN = 4.8;
/** 문구 첫 글자 '2'의 가운데(트로피 회전 0일 때 방위, 도) */
const GLYPH2 = -33.8;
/** '2'의 월드 방위 시작값(지평선 너머) */
const A3_FROM = 24;
function a3Shot(portrait: boolean): { pos: V; look: V; fov: number; to: number } {
  if (portrait) {
    // 세로: A 자리로는 화면 폭에 '6 · Y'만 들어왔다 → 문구 가운데(방위 −8°)를 4.5m에서 정면으로, 띠를 화면 가운데 높이에
    return { pos: around(-8, 4.5, 1.76), look: onBand(-8, 0), fov: 44, to: -35 };
  }
  // 데스크톱: 첫 A와 같은 자리·화각(방위 −28°, 1.75m, 높이 1.70, 화각 28)
  // 첫 A와 같은 방위·높이·화각·바라보는 점. 다만 1.75m에서는 띠 지평선이 +18.7°라 'YASIRO' 끝(+22°)이 넘어가 0.2m 물렀다(지평선 +24°)
  return { pos: around(-28, 1.95, 1.7), look: onBand(-16, 0.012), fov: 28, to: -32 };
}
let a3Path: { kit: OpeningKit; portrait: boolean; path: HermitePath; shot: ReturnType<typeof a3Shot> } | null = null;
/** 사다리꼴 속도(가속·감속은 사인 곡선 1.1초, 가운데는 일정)의 진행 0~1 */
function turnProgress(t: number) {
  const T = A3_LEN;
  const r = 1.1;
  const vmax = 1 / (T - r);
  const tt = Math.min(Math.max(t, 0), T);
  const ramp = (u: number) => (vmax * (u - (r / Math.PI) * Math.sin((Math.PI * u) / r))) / 2;
  if (tt < r) return ramp(tt);
  if (tt > T - r) return 1 - ramp(T - tt);
  return vmax * (r / 2) + vmax * (tt - r);
}
function turntable(t: number, kit: OpeningKit, run: OpeningRun) {
  O5.choreograph(3.0, kit, run);
  hideWide(kit);
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  kit.exposure = 1;
  const portrait = kit.portrait;
  if (a3Path?.kit !== kit || a3Path.portrait !== portrait) {
    const s0 = a3Shot(portrait);
    const f = new THREE.Vector3(...s0.pos).distanceTo(new THREE.Vector3(...s0.look));
    a3Path = { kit, portrait, path: pathOf(s0.pos, s0.look, s0.fov, f, portrait ? 0 : 0.0016), shot: s0 };
  }
  const sh = a3Path.shot;
  const path = a3Path.path;
  // 숨 쉬기 ±3mm
  const k0 = path as unknown as { P: THREE.Vector3[]; L: THREE.Vector3[] };
  const off = new THREE.Vector3(Math.sin(t * 1.1) * 0.003, Math.sin(t * 0.8 + 1) * 0.002, 0);
  for (let j = 0; j < k0.P.length; j++) {
    k0.P[j].set(...sh.pos).add(off);
    k0.L[j].set(...sh.look).add(off);
  }
  kit.camera.path = path;
  // 턴테이블: '2'가 A3_FROM → sh.to(도)로. 트로피 그룹 전체(받침 띠·기둥·머리)가 같이 돈다
  const at2 = lerp(A3_FROM, sh.to, turnProgress(t));
  kit.ctx.trophy.rotation.y = THREE.MathUtils.degToRad(at2 - GLYPH2);
  // 빛: 월드 고정. 경계(띠가 빛을 등지는 선)를 화면 오른쪽에 둔다 → 들어온 글자가 경계를 넘으며 옆면·그림자를 얻는다
  const wake = portrait ? 4 : 2;
  const rk = kit.burst;
  rk.position.set(...around(wake - 58, 2.6, BAND_Y + 0.22));
  rk.target.position.set(...around(wake - 8, 1.2, BAND_Y + 0.017));
  rk.target.updateMatrixWorld();
  rk.intensity = 20;
  // 첫 프레임부터 글자 형태가 읽히는 바탕(A2의 기다림·깨어남 값 사이, 고정)
  kit.macroKeyLevel = 0.14;
  kit.macroEnvLevel = 0.32;
  const mk = kit.macroKey;
  mk.position.set(...around(-14, 3.4, BAND_Y + 2.6));
  mk.target.position.set(...around(-20, 1.2, BAND_Y));
  mk.target.updateMatrixWorld();
  mk.angle = 0.6;
}

// ── A4: A3을 매우 느리게, 작은 범위로 ──
// 시작부터 '2026'이 화면 안. 트로피가 약 3°/초로 일정하게 돌다가 끝 1.4초에 부드럽게 멈춘다(총 약 12°).
// 끝 구도: '2026 · YASIRO'(트로피 회전 0에서 방위 −36°~+22°, 가운데 A4_MID)의 가운데가 화면 가운데에, 문구가 화면에 딱 맞게.
// 카메라는 1차 A처럼 비스듬한 근접이되 A보다 문구 가운데 정면 쪽·조금 뒤(지평선 쪽 'IRO'가 눌리지 않게).
// 빛: 스치는 빛 경계가 아주 느리게 문구를 왼쪽에서 오른쪽으로 지나가고, 바탕은 A3보다 낮다(첫 프레임에도 글자 형태는 읽힌다)
const A4_LEN = 4.6;
/** 문구 '2026 · YASIRO' 가운데 방위(회전 0) */
let A4_MID = -9;
/** 처음 회전(도): 문구가 오른쪽으로 치우친 자리에서 시작해 0에서 멈춘다 */
const A4_SPEED = 3; // 도/초
const A4_EASE = 1.4; // 끝 감속 시간
const A4_TOTAL = A4_SPEED * (A4_LEN - A4_EASE / 2);
/** 끝 구도: '2026 · YASIRO'가 화면 폭을 거의 채우게(오른쪽 'GAME'과 사이가 좁아 회전만으로는 'GA'를 피할 수 없다) */
let A4_FOV_D = 18.2;
let A4_FOV_M = 37;
let A4_END_D = 3.15;
let A4_END_M = 0;
export function setA4(o: { fovD?: number; fovM?: number; endD?: number; endM?: number }) {
  A4_FOV_D = o.fovD ?? A4_FOV_D;
  A4_FOV_M = o.fovM ?? A4_FOV_M;
  A4_END_D = o.endD ?? A4_END_D;
  A4_END_M = o.endM ?? A4_END_M;
  a4Path = null;
}
function a4Base(portrait: boolean): { pos: V; look: V; fov: number } {
  if (portrait) return { pos: around(A4_MID - 3, 4.6, 1.76), look: onBand(A4_MID, 0), fov: A4_FOV_M };
  return { pos: around(A4_MID - 6, 2.7, 1.74), look: onBand(A4_MID, 0.012), fov: A4_FOV_D };
}
/** 지난 회전량(도): 일정 속도 → 끝 A4_EASE초 동안 반코사인으로 0 */
function a4Turned(t: number) {
  const T = A4_LEN;
  const r = A4_EASE;
  const tt = Math.min(Math.max(t, 0), T);
  if (tt <= T - r) return A4_SPEED * tt;
  const u = tt - (T - r);
  return A4_SPEED * (T - r) + A4_SPEED * (u / 2 + (r / (2 * Math.PI)) * Math.sin((Math.PI * u) / r));
}
/** 구도를 맞춘 실험 화면 비율(데스크톱 1568×764, 세로 390×844). 다른 비율은 가로 화각을 이 값으로 지킨다 */
const REF_ASPECT_D = 1568 / 764;
const REF_ASPECT_M = 390 / 844;
/** 기준 비율의 세로 화각 vfov와 같은 가로 화각이 되는 aspect 비율의 세로 화각(도) */
function sameHFov(vfov: number, refAspect: number, aspect: number): number {
  const t = Math.tan(THREE.MathUtils.degToRad(vfov / 2)) * refAspect;
  return THREE.MathUtils.radToDeg(2 * Math.atan(t / aspect));
}
/** 띠 반지름(R_TOP) */
const BAND_R = 1.199;

/** A4 카메라를 실제 화면 비율에 맞춘다. 끝 구도(트로피 회전 = 끝 값)에서 '2'의 왼쪽 끝과 'YASIRO'의 'O' 오른쪽 끝이
 *  같은 여백으로 화면 양쪽에 오고, 화면 오른쪽 끝이 'O'와 'G' 사이 틈 가운데에 오게 화각과 좌우 시선(고정)을 푼다.
 *  카메라 자리·높이·바라보는 높이는 승인된 A4 그대로. 띠를 아직 안 만들었으면(글자 자리를 모르면) 가로 화각만 지킨다 */
function a4Shot(kit: OpeningKit, portrait: boolean, aspect: number): { pos: V; look: V; fov: number } {
  const b = a4Base(portrait);
  const sp = phraseGlyphSpans(kit);
  const refFov = sameHFov(b.fov, portrait ? REF_ASPECT_M : REF_ASPECT_D, aspect);
  if (!sp || sp.length < 12) return { ...b, fov: refFov };
  const th = portrait ? A4_END_M : A4_END_D;
  const pt = (az: number) => new THREE.Vector3(...around(az + th, BAND_R, BAND_Y));
  const P2 = pt(sp[0][0]);
  const PO = pt(sp[10][1]);
  const PG = pt(sp[11][0]);
  const pos = new THREE.Vector3(...b.pos);
  const look0 = new THREE.Vector3(...b.look);
  const cam = new THREE.PerspectiveCamera(refFov, aspect, 0.05, 100);
  cam.position.copy(pos);
  const ndcX = (p: THREE.Vector3) => p.clone().project(cam).x;
  let yaw = 0;
  let fov = refFov;
  const aim = (y: number) => {
    const d = look0.clone().sub(pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), y);
    cam.lookAt(pos.clone().add(d));
    cam.updateMatrixWorld();
  };
  for (let it = 0; it < 7; it++) {
    // 좌우: '2' 왼쪽과 'O' 오른쪽이 화면 가운데에 대칭이 되게(이분법)
    let lo = THREE.MathUtils.degToRad(-15);
    let hi = THREE.MathUtils.degToRad(15);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      aim(mid);
      // yaw가 늘면(왼쪽으로 돌면) 점들의 NDC x가 커진다
      if (ndcX(P2) + ndcX(PO) > 0) hi = mid;
      else lo = mid;
    }
    yaw = (lo + hi) / 2;
    aim(yaw);
    if (it === 6) break;
    // 화각: 'O'와 'G' 사이 가운데가 화면 오른쪽 끝(NDC 1)에
    const edge = (ndcX(PO) + ndcX(PG)) / 2;
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * edge;
    fov = THREE.MathUtils.radToDeg(2 * Math.atan(t));
  }
  aim(yaw);
  const d = look0.clone().sub(pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const look = pos.clone().add(d);
  return { pos: b.pos, look: [look.x, look.y, look.z], fov };
}
let a4Path: { kit: OpeningKit; portrait: boolean; aspect: number; ready: boolean; path: HermitePath; shot: ReturnType<typeof a4Shot> } | null = null;
export function setA4Mid(deg: number) {
  A4_MID = deg;
  a4Path = null;
}
function turntable4(t: number, kit: OpeningKit, run: OpeningRun) {
  O5.choreograph(3.0, kit, run);
  hideWide(kit);
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  kit.exposure = 1;
  const portrait = kit.portrait;
  const aspect = kit.ctx.camera.aspect;
  const ready = phraseGlyphSpans(kit) !== null;
  if (a4Path?.kit !== kit || a4Path.portrait !== portrait || Math.abs(a4Path.aspect - aspect) > 1e-4 || a4Path.ready !== ready) {
    const s0 = a4Shot(kit, portrait, aspect);
    const f = new THREE.Vector3(...s0.pos).distanceTo(new THREE.Vector3(...s0.look));
    a4Path = { kit, portrait, aspect, ready, path: pathOf(s0.pos, s0.look, s0.fov, f, portrait ? 0 : 0.0012), shot: s0 };
  }
  const sh = a4Path.shot;
  const path = a4Path.path;
  const k0 = path as unknown as { P: THREE.Vector3[]; L: THREE.Vector3[] };
  const off = new THREE.Vector3(Math.sin(t * 1.1) * 0.003, Math.sin(t * 0.8 + 1) * 0.002, 0);
  for (let j = 0; j < k0.P.length; j++) {
    k0.P[j].set(...sh.pos).add(off);
    k0.L[j].set(...sh.look).add(off);
  }
  kit.camera.path = path;
  // 회전: +A4_TOTAL° → 0(문구가 왼쪽으로 아주 느리게 흘러 가운데에 멈춘다)
  // 끝 +1.2°: 끝 구도에서 문구가 화면 가운데보다 조금 왼쪽이었다
  kit.ctx.trophy.rotation.y = THREE.MathUtils.degToRad(A4_TOTAL - a4Turned(t) + (portrait ? A4_END_M : A4_END_D));
  // 빛 경계: 문구 왼쪽 끝 앞(−44°) → 문구 오른쪽 끝 너머(+30°)로 아주 느리게(약 16°/초). 지나간 글자는 옆면·그림자를 얻는다
  const p = sm(0.2, A4_LEN - 0.3, t);
  const wake = lerp(-44, 30, clamp01((t - 0.2) / (A4_LEN - 0.5)));
  const rk = kit.burst;
  rk.position.set(...around(wake - 58, 2.6, BAND_Y + 0.22));
  rk.target.position.set(...around(wake - 8, 1.2, BAND_Y + 0.017));
  rk.target.updateMatrixWorld();
  rk.intensity = 22;
  // 바탕: A3(0.14·0.32 고정)보다 낮게 시작 → 빛이 지나간 만큼 오른다
  kit.macroKeyLevel = 0.08 + 0.12 * p;
  kit.macroEnvLevel = 0.22 + 0.18 * p;
  const mk = kit.macroKey;
  mk.position.set(...around(A4_MID - 6, 3.4, BAND_Y + 2.6));
  mk.target.position.set(...around(A4_MID, 1.2, BAND_Y));
  mk.target.updateMatrixWorld();
  mk.angle = 0.6;
}

// ── A4 뒤 92편 전환 셋(P1·P2·T2b) ──
// T3 진단(cut1-move/notes.md): ① 4.9초 중간 키에서 재가속(3.2 → 5.5m/s), 시작 전·도착 뒤 미세 표류 ② 화각 20→44·틸트 +8°·팬 8°가
// 앞쪽에 몰려 동시에 ③ 매크로 해제·무대 조명이 경로 중간에 계단처럼 오름 ④ 3.0초 근접 빛이 한 번에 꺼짐.
// A4는 띠를 20° 비스듬히 보므로 예전 정면 와이드로 가면 팬이 20°가 된다 → 와이드(카메라·객석 함께)를 트로피 축 둘레로 돌려
// A4의 시선 방향 위에 둔다(구도는 예전 와이드와 같고 방향만 돈다). 그러면 물러나는 길이 A4 광축과 거의 같은 직선이 된다.
const PULL0 = 4.9;
const PULL_LEN = 3.6;
const MOVE_END = 9.2;

/** 와이드(돌리기 전): 데스크톱은 화각을 44 → 32로 줄이고 그만큼 물렀다(같은 트로피 크기, 줌 양을 줄이고 양 끝 판이 화면 안에) */
function wideBase(portrait: boolean): WideShot {
  return portrait ? { pos: [0, 3.4, 13.5], look: [0, 7.9, -5], fov: 60 } : { pos: [0, 3.0, 18.6], look: [0, 5.9, -4], fov: 32 };
}
/** A4 끝 시선의 수평 방향에 맞춰 와이드를 트로피 축 둘레로 돌리는 각(rad) */
function wideYaw(portrait: boolean): number {
  const s = a4Base(portrait);
  const dx = s.look[0] - s.pos[0];
  const dz = s.look[2] - s.pos[2];
  const l = Math.hypot(dx, dz);
  // R(α)(0, −1) = (−sin α, −cos α) = (dx, dz)/l
  return Math.atan2(-dx / l, -dz / l);
}
const rotY = (v: V, a: number): V => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
/** aspect: 실제 화면 비율. 가로 화각을 구도를 맞춘 실험 화면 값으로 지킨다(양 끝 판이 화면 밖으로 나가지 않게) */
function wideRot(portrait: boolean, aspect: number): WideShot {
  const w = wideBase(portrait);
  const a = wideYaw(portrait);
  return { pos: rotY(w.pos, a), look: rotY(w.look, a), fov: sameHFov(w.fov, portrait ? REF_ASPECT_M : REF_ASPECT_D, aspect) };
}
/** T2b 와이드 카메라(고정). 앱 오프닝의 이음 카메라(카드 자리 역투영)와 같다 */
export function wideCamera(portrait: boolean, aspect: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
  const w = wideRot(portrait, aspect);
  return { pos: new THREE.Vector3(...w.pos), look: new THREE.Vector3(...w.look), fov: w.fov };
}

/** 객석을 와이드와 같은 각으로 돌린다(트로피 축 둘레). 판 자리도 같이 */
let audYawRec: { kit: OpeningKit; yaw: number; slots: Slot[] } | null = null;
export function audRotated(kit: OpeningKit): Slot[] {
  const a = getAud(kit);
  const yaw = wideYaw(kit.portrait);
  if (audYawRec?.kit === kit && audYawRec.yaw === yaw && audYawRec.slots.length === a.slots.length) {
    a.tiers.rotation.y = yaw;
    return audYawRec.slots;
  }
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const slots = a.slots.map((s) => ({ p: s.p.clone().applyQuaternion(q), q: q.clone().multiply(s.q), s: s.s }));
  a.tiers.rotation.y = yaw;
  audYawRec = { kit, yaw, slots };
  return slots;
}

/** 사다리꼴 속도(사인 가속 ra·감속 rd, 가운데 일정)의 진행 0~1. u = 0~1 */
function trap(u: number, ra = 0.3, rd = 0.34) {
  const x = clamp01(u);
  const v = 1 / (1 - ra / 2 - rd / 2);
  if (x < ra) return v * (x - (ra / Math.PI) * Math.sin((Math.PI * x) / ra)) / 2;
  if (x > 1 - rd) {
    const y = 1 - x;
    return 1 - (v * (y - (rd / Math.PI) * Math.sin((Math.PI * y) / rd))) / 2;
  }
  return v * (ra / 2) + v * (x - ra);
}

/** 매 프레임 계산값을 그대로 내주는 경로(키 보간 없음: 중간 키 재가속·표류가 생기지 않게) */
export class FnPath extends HermitePath {
  fn: (t: number) => { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number };
  constructor(fn: FnPath['fn']) {
    super([
      { t: 0, pos: [0, 0, 0], look: [0, 0, -1], fov: 30 },
      { t: 1, pos: [0, 0, 0], look: [0, 0, -1], fov: 30 },
    ]);
    this.fn = fn;
  }
  override sample(t: number, out?: CamSampleLike): CamSampleLike {
    const r = this.fn(t);
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, focus: 10, aperture: 0 };
    o.pos.copy(r.pos);
    o.look.copy(r.look);
    o.fov = r.fov;
    o.focus = r.focus;
    o.aperture = r.aperture;
    return o;
  }
}
type CamSampleLike = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; aperture: number };

export type MoveVariant = 'P1' | 'P2' | 'T2b';
export const MOVE_LEN: Record<MoveVariant, number> = { P1: MOVE_END, P2: MOVE_END, T2b: 9.0 };

const yawPitch = (from: THREE.Vector3, to: THREE.Vector3) => {
  const d = to.clone().sub(from);
  return { yaw: Math.atan2(d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), dist: d.length() };
};
const dirOf = (yaw: number, pitch: number) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const lerpAng = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
};

let movePath: { kit: OpeningKit; v: MoveVariant; portrait: boolean; aspect: number; path: FnPath } | null = null;
function getMovePath(kit: OpeningKit, v: MoveVariant): FnPath {
  const portrait = kit.portrait;
  const aspect = kit.ctx.camera.aspect;
  if (movePath?.kit === kit && movePath.v === v && movePath.portrait === portrait && Math.abs(movePath.aspect - aspect) < 1e-4) return movePath.path;
  const c = a4Shot(kit, portrait, aspect);
  const w = wideRot(portrait, aspect);
  const P0 = new THREE.Vector3(...c.pos);
  const L0 = new THREE.Vector3(...c.look);
  const P1 = new THREE.Vector3(...w.pos);
  const L1 = new THREE.Vector3(...w.look);
  const o0 = yawPitch(P0, L0);
  const o1 = yawPitch(P1, L1);
  const f0 = o0.dist;
  const ap0 = portrait ? 0 : 0.0012;
  const trophyAt = new THREE.Vector3(0, 4.5, 0);
  const fn = (t: number) => {
    if (v === 'T2b') {
      // 근접 → (검정 동안) 와이드. 움직임 없음
      const on = t >= 5.4;
      return on
        ? { pos: P1.clone(), look: L1.clone(), fov: w.fov, focus: 20, aperture: 0 }
        : { pos: P0.clone(), look: L0.clone(), fov: c.fov, focus: f0, aperture: ap0 };
    }
    const s = trap((t - PULL0) / PULL_LEN);
    if (v === 'P1') {
      // 한 가지 움직임: 두 점을 잇는 직선 돌리. 방향(좌우·상하)과 화각은 같은 진행 s로 함께(앞쪽에 몰리지 않게)
      const pos = P0.clone().lerp(P1, s);
      const yaw = lerpAng(o0.yaw, o1.yaw, s);
      const pitch = lerp(o0.pitch, o1.pitch, s);
      const look = pos.clone().add(dirOf(yaw, pitch).multiplyScalar(lerp(o0.dist, o1.dist, s)));
      const fov = lerp(c.fov, w.fov, s);
      // 초점: 띠 → 트로피(같은 진행)
      const focus = lerp(f0, pos.distanceTo(trophyAt), s);
      return { pos, look, fov, focus, aperture: lerp(ap0, 0, s) };
    }
    // P2 크레인: 물러나며 먼저 올라섰다 와이드 높이로 가라앉는 2차 베지어(위로 1.3m 볼록). 바라보는 점은 띠 → 트로피 머리 → 와이드 시선점
    const up = new THREE.Vector3(0, 2.6, 0);
    const C = P0.clone().lerp(P1, 0.4).add(up);
    const pos = P0.clone().multiplyScalar((1 - s) * (1 - s)).add(C.clone().multiplyScalar(2 * s * (1 - s))).add(P1.clone().multiplyScalar(s * s));
    const head = new THREE.Vector3(0, 6.6, 0);
    const LC = L0.clone().lerp(L1, 0.45).lerp(head, 0.6);
    const look = L0.clone().multiplyScalar((1 - s) * (1 - s)).add(LC.clone().multiplyScalar(2 * s * (1 - s))).add(L1.clone().multiplyScalar(s * s));
    const fov = lerp(c.fov, w.fov, s);
    // 초점은 시선점(띠 → 트로피 → 벽 쪽)을 따라간다
    return { pos, look, fov, focus: pos.distanceTo(look), aperture: lerp(ap0, 0, s) };
  };
  const path = new FnPath(fn);
  movePath = { kit, v, portrait, aspect, path };
  return path;
}

/** 근접 → 와이드 빛 상태(하나의 진행 q): 매크로·무대 조명·노출·대기·바닥·객석이 같은 곡선으로 */
function moveLook(kit: OpeningKit, q: number, t: number, wave0: number, rise = 1) {
  O5.choreograph(lerp(4.65, 7.6, q), kit, { pair: null, cards: null });
  const g = kit.ctx.gains;
  kit.macro = 1 - q;
  kit.exposure = 1;
  g.lights = lerp(0.015, 0.8, q) * rise;
  g.halo = 0.45 * q * rise;
  // 빛을 받지 않는 것들(대기 먼지·안개, 단 금선)도 떠오름을 따른다(검정 뒤 첫 프레임에 먼저 보였다)
  g.dust *= rise;
  g.haze *= rise;
  // 트로피·판 금 테의 반사 환경(빛 세기와 따로 논다)
  kit.envLevel = rise;
  kit.stairEdge = 0.5 * q * rise;
  kit.backdrop.level = lerp(1.1, 0.25, q) * (q > 0.999 ? rise : 1);
  // 바닥 반사·단 반사 환경도 떠오름(rise)을 따른다(검정 → 떠오름 첫 프레임에 바닥만 먼저 켜져 밝기가 한 계단 올랐다)
  kit.floorReflect = 0.2 * q * rise;
  kit.daisEnv = (1 - 0.97 * (1 - q)) * rise;
  floorDim(kit, lerp(1, 0.2, q));
  // 근접 빛(A4 끝 값)은 같은 진행으로 물러난다
  const portrait = kit.portrait;
  const rk = kit.burst;
  rk.position.set(...around(30 - 58, 2.6, BAND_Y + 0.22));
  rk.target.position.set(...around(30 - 8, 1.2, BAND_Y + 0.017));
  rk.target.updateMatrixWorld();
  rk.intensity = 22 * (1 - q);
  kit.macroKeyLevel = 0.2 * (1 - q);
  kit.macroEnvLevel = 0.4;
  // 위 앞 키는 A4 자리 그대로(O5 미끄러짐 각으로 옮기면 5.0초에 띠 왼쪽이 꺼졌다)
  const mk = kit.macroKey;
  mk.position.set(...around(A4_MID - 6, 3.4, BAND_Y + 2.6));
  mk.target.position.set(...around(A4_MID, 1.2, BAND_Y));
  mk.target.updateMatrixWorld();
  mk.angle = 0.6;
  kit.ctx.trophy.rotation.y = THREE.MathUtils.degToRad(portrait ? A4_END_M : A4_END_D);
  const a = getAud(kit);
  a.tiers.visible = q > 0.001;
  a.edge.color.copy(a.edgeColor).multiplyScalar(rise);
  const slots = audRotated(kit);
  const f = kit.posters;
  if (!f) return;
  f.group.visible = q > 0.001;
  f.blend(slots, slots, 1);
  f.flat.fill(0);
  f.pop.fill(0);
  const origin = new THREE.Vector3(0, 6.5, 0);
  const speed = portrait ? 9 : 10;
  for (let i = 0; i < f.count; i++) {
    const ti = wave0 + f.slots[i].p.distanceTo(origin) / speed;
    const k = clamp01((t - ti) / 0.4);
    const on = k * k * (3 - 2 * k);
    const d = (t - ti - 0.4) / 0.45;
    f.lit[i] = rise * q * (0.08 + 0.92 * on) + 0.15 * Math.exp(-d * d) * on * rise;
  }
  f.uniforms.level.value = 1.25;
  f.uniforms.sat.value = 0.9;
  f.uniforms.keyMix.value = 0.55;
  f.uniforms.keyPos.value.copy(new THREE.Vector3(...rotY([0, 7, 4], wideYaw(portrait))));
  f.uniforms.keyRange.value = 30;
}

/** T2b 와이드(트로피·92편)를 떠오름 rise(0~1)로 그린다. 앱 오프닝은 켜지는 길이를 스스로 정하고 카메라도 따로 쓴다 */
export function wideRise(kit: OpeningKit, t: number, rise: number) {
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  moveLook(kit, 1, t, 6.0, rise);
}

export function moveClip(v: MoveVariant, t: number, kit: OpeningKit, run: OpeningRun) {
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = false;
  if (t < PULL0 || (v === 'T2b' && t < 4.9)) {
    // A4 그대로(4.6초에 멈춘 뒤 0.3초 머문다)
    turntable4(Math.min(t, A4_LEN), kit, run);
    return;
  }
  const path = getMovePath(kit, v);
  if (v === 'T2b') {
    if (t < 5.4) {
      // 빛이 다 지나간 띠가 어둠에 잠긴다(4.9–5.2) → 완전한 검정(5.2–5.4)
      turntable4(A4_LEN, kit, run);
      darken(kit, 1 - sm(4.9, 5.2, t));
      return;
    }
    // 5.4부터 와이드 자리(검정 동안 옮겼다). 트로피가 5.4–6.6에 떠오르고 92편은 6.0부터
    moveLook(kit, 1, t, 6.0, sm(5.4, 6.6, t));
    kit.camera.path = path;
    return;
  }
  // P1·P2: 빛·노출·매크로 해제가 카메라 진행과 같은 곡선(조금 늦게 시작해 도착 전에 끝)
  const s = trap((t - PULL0) / PULL_LEN);
  const qL = sm(0.05, 0.9, s);
  moveLook(kit, qL, t, PULL0 + 1.2);
  kit.camera.path = path;
}

/** 검사용: 지금 카메라로 본 문구 글자 끝의 화면 좌표(NDC). 트로피 회전 포함. '·'은 앞 벌 끝 점, 'G'는 YASIRO 다음 글자 */
export function a4Edges(kit: OpeningKit) {
  const sp = phraseGlyphSpans(kit);
  if (!sp) return null;
  const cam = kit.ctx.camera;
  cam.updateMatrixWorld();
  const th = THREE.MathUtils.radToDeg(kit.ctx.trophy.rotation.y);
  const ndc = (az: number) => new THREE.Vector3(...around(az + th, 1.199, BAND_Y)).project(cam);
  const p = (az: number) => {
    const v = ndc(az);
    return [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000];
  };
  return { dotPrevRight: p(sp[sp.length - 1][1] - 360 / Math.round((2 * Math.PI * 1.199) / 2.4)), twoLeft: p(sp[0][0]), oRight: p(sp[10][1]), gLeft: p(sp[11][0]), fov: cam.fov, aspect: cam.aspect };
}
