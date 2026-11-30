// 오프닝 5차 컷1 카메라 비교 클립(실험 페이지 전용, ?opening=O5&cam=A|B|C). 룩·띠·빛·배경은 O5(a24f385) 그대로,
// 카메라 문법과 스치는 빛의 지나감만 다르다. 92편 공개는 넣지 않는다. 길이 CLIP_LEN초.
// A: 컷으로 바로 근접, 카메라 고정(숨 쉬기 4mm), 빛만 글자를 따라 지나가며 깨운다
// B: 카메라 고정, 띠를 비스듬히 보며 초점이 앞 '2026'에서 뒤 '· YASIRO' 쪽으로(빛도 같은 방향으로 함께 지나간다)
// C: 고정 컷 셋(각 1.2초) 하드 컷: '2026' 극근접 → 'YASIRO'(반대쪽에서 비스듬히) → 띠 반쯤. 컷마다 빛만 지나간다
import * as THREE from 'three';
import { HermitePath, type HKey } from './hermite';
import type { OpeningKit } from './index';
import { O5, BAND_Y, around, type OpeningRun } from './O5';

export type CamVariant = 'A' | 'B' | 'C';
export const CLIP_LEN = 3.6;

type V = [number, number, number];
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** 띠 글자 면 위 점(방위각 도) */
const onBand = (a: number, dy = 0.012): V => around(a, 1.2, BAND_Y + dy);

interface Shot {
  t0: number;
  t1: number;
  pos: V;
  look: V;
  fov: number;
  /** 세로 화면 화각 */
  fovTall: number;
  /** 초점(시작 → 끝, m)·조리개 */
  focus: [number, number];
  aperture: number;
  /** 빛 경계 방위각(시작 → 끝, 도)과 지나가는 시각(컷 안 비율) */
  wake: [number, number];
  sweep: [number, number];
  /** 숨 쉬기(m) */
  breathe?: number;
}

function shots(v: CamVariant, portrait: boolean): Shot[] {
  if (v === 'A') {
    // 착지 장면 없이 '2026 · YAS' 근접(시선-법선 약 35°). 빛 경계가 화면 왼쪽 밖에서 오른쪽 밖까지 2.6초에 지나간다
    const ca = -28;
    const pos = around(ca, portrait ? 1.7 : 1.75, portrait ? 1.73 : 1.7);
    const look = onBand(ca + 12, portrait ? 0.03 : 0.012);
    const f = dist(pos, look);
    return [{ t0: 0, t1: CLIP_LEN, pos, look, fov: 28, fovTall: 46, focus: [f, f], aperture: 0.0016, wake: [ca - 22, ca + 50], sweep: [0.35, 3.0], breathe: 0.004 }];
  }
  if (v === 'B') {
    // 비스듬히: 앞 '2026'(가깝고 크게) → 뒤 '· YASIRO'(지평선 쪽, 멀리). 초점 1.3m → 1.8m
    // 볼록한 띠라 가까이서는 뒤 글자가 지평선 너머로 숨는다 → 2.6m 밖에서 망원으로(지평선 +22°)
    const pos = around(-40, portrait ? 2.9 : 2.6, 1.74);
    const look = onBand(-8);
    const near = dist(pos, onBand(-27));
    const far = dist(pos, onBand(8));
    return [{ t0: 0, t1: CLIP_LEN, pos, look, fov: 15, fovTall: 22, focus: [near, far], aperture: 0.008, wake: [-45, 22], sweep: [0.4, 3.1] }];
  }
  // C: 하드 컷 셋
  const c1pos = around(-33, 1.48, 1.73);
  const c1look = onBand(-25);
  // 둘째 컷은 반대쪽에서 보면 스치는 빛을 마주 봐 테가 하얗게 날았다 → 아래에서 정면으로 올려다본다
  const c2pos = around(8, 1.6, 1.62);
  const c2look = onBand(8, 0.04);
  const c3pos = around(6, portrait ? 3.3 : 2.5, 1.86);
  const c3look = onBand(6, -0.02);
  return [
    { t0: 0, t1: 1.2, pos: c1pos, look: c1look, fov: 26, fovTall: 44, focus: [dist(c1pos, c1look), dist(c1pos, c1look)], aperture: 0.0016, wake: [-42, -12], sweep: [0.1, 1.05] },
    { t0: 1.2, t1: 2.4, pos: c2pos, look: c2look, fov: 28, fovTall: 46, focus: [dist(c2pos, c2look), dist(c2pos, c2look)], aperture: 0.0016, wake: [-8, 26], sweep: [0.05, 1.0] },
    { t0: 2.4, t1: CLIP_LEN, pos: c3pos, look: c3look, fov: 36, fovTall: 44, focus: [dist(c3pos, c3look), dist(c3pos, c3look)], aperture: 0.0006, wake: [-22, 70], sweep: [0.05, 1.05] },
  ];
}

let cache: { kit: OpeningKit; v: CamVariant; portrait: boolean; paths: HermitePath[]; list: Shot[] } | null = null;

function plan(kit: OpeningKit, v: CamVariant) {
  if (cache?.kit === kit && cache.v === v && cache.portrait === kit.portrait) return cache;
  const portrait = kit.portrait;
  const list = shots(v, portrait);
  const paths = list.map((s) => {
    const fov = portrait ? s.fovTall : s.fov;
    const keys: HKey[] = [
      { t: -10, pos: s.pos, look: s.look, fov, focus: s.focus[0], aperture: s.aperture },
      { t: s.t0 + 0.5, pos: s.pos, look: s.look, fov, focus: s.focus[0], aperture: s.aperture },
      { t: s.t1 - 0.6, pos: s.pos, look: s.look, fov, focus: s.focus[1], aperture: s.aperture },
      { t: 99, pos: s.pos, look: s.look, fov, focus: s.focus[1], aperture: s.aperture },
    ];
    return new HermitePath(keys);
  });
  cache = { kit, v, portrait, paths, list };
  return cache;
}

/** 클립 한 프레임. t = 클립 시계(초) */
export function camClip(v: CamVariant, t: number, kit: OpeningKit, run: OpeningRun) {
  // 룩(띠 근접 상태)은 O5의 미끄러짐 한가운데(3.0초) 값을 그대로 쓴다
  O5.choreograph(3.0, kit, run);
  const { paths, list } = plan(kit, v);
  const i = Math.max(0, list.findIndex((s) => t >= s.t0 && t < s.t1));
  const s = list[i];
  const path = paths[i];
  kit.camera.path = path;
  kit.camera.portraitFov = 1;
  kit.dofOnCompact = v === 'B';
  // 숨 쉬기: 경로 위치에 아주 작은 흔들림(경로를 바꾸지 않고 시선 점만 같이 민다)
  if (s.breathe) {
    const b = s.breathe;
    const off = new THREE.Vector3(Math.sin(t * 1.3) * b, Math.sin(t * 0.9 + 1) * b * 0.6, 0);
    const k0 = path as unknown as { P: THREE.Vector3[]; L: THREE.Vector3[] };
    for (let j = 0; j < k0.P.length; j++) {
      k0.P[j].set(...s.pos).add(off);
      k0.L[j].set(...s.look).add(off);
    }
  }
  // 빛: 컷 안에서 경계가 왼쪽 → 오른쪽으로 지나간다. 지나간 만큼 위 키·반사 환경이 올라 깨어난 글자가 남는다
  const local = t - s.t0;
  const p = sm(s.sweep[0], s.sweep[1], local);
  const wake = lerp(s.wake[0], s.wake[1], clamp01((local - s.sweep[0]) / (s.sweep[1] - s.sweep[0])));
  const rk = kit.burst;
  rk.position.set(...around(wake - 58, 2.6, BAND_Y + 0.22));
  rk.target.position.set(...around(wake - 8, 1.2, BAND_Y + 0.017));
  rk.target.updateMatrixWorld();
  rk.intensity = 20 * sm(0, 0.15, local);
  // 기다리는 글자는 확실히 어둡게(지난 판은 너무 은근했다) → 다 깨어나면 O5 근접 끝 수준
  kit.macroKeyLevel = 0.025 + 0.175 * p;
  // 첫 프레임부터 글자가 어둠 속에 희미하게 보여야 컷으로 읽힌다(0.035는 검은 화면으로 시작해 페이드처럼 보였다)
  kit.macroEnvLevel = lerp(0.17, 0.42, p);
}
