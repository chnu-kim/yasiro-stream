// 오프닝 카메라 도구: 키프레임 경로(위치·바라볼 점·화각·초점 거리), 구간마다 이징, 위치는 centripetal Catmull-Rom으로 이어
// 꺾임 없이 지나간다. 트로피 매크로·느린 이동 키프레임을 만드는 도우미(macroOrbit, dolly)와 피사계 심도(BokehPass) 손잡이.
import * as THREE from 'three';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';

type V = THREE.Vector3 | readonly [number, number, number];
const v3 = (v: V) => (v instanceof THREE.Vector3 ? v.clone() : new THREE.Vector3(v[0], v[1], v[2]));

export type Ease = (x: number) => number;
export const EASE = {
  linear: (x: number) => x,
  /** 양 끝 속도 0 */
  inOut: (x: number) => x * x * x * (x * (x * 6 - 15) + 10),
  /** 들어올 때만 감속(빠르게 와서 천천히 멈춤) */
  out: (x: number) => 1 - Math.pow(1 - x, 3),
  in: (x: number) => x * x * x,
  /** 아주 느린 표류(거의 일정 속도, 끝만 부드럽게) */
  drift: (x: number) => (x < 0.15 ? (x * x) / 0.3 : x > 0.85 ? 0.85 - ((1 - x) * (1 - x)) / 0.3 : x - 0.075) / 0.85,
} satisfies Record<string, Ease>;

export interface CamKey {
  /** 시각(초, 오프닝 시계) */
  t: number;
  pos: V;
  look: V;
  /** 세로 화각(도). 없으면 앞 키 값 */
  fov?: number;
  /** 초점 거리(m, 피사계 심도). 없으면 look까지 거리 */
  focus?: number;
  /** 조리개(BokehPass aperture). 0 = 심도 끔 */
  aperture?: number;
  /** 이 키까지 오는 구간의 이징 */
  ease?: Ease;
  /** 이 키에서 끊는다(컷): 앞 구간과 이어지지 않는다 */
  cut?: boolean;
}

export interface CamSample {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  focus: number;
  aperture: number;
}

/** 키프레임 경로. 컷으로 나뉜 구간마다 따로 곡선을 만든다 */
export class CameraPath {
  readonly keys: CamKey[];
  private spans: { from: number; to: number; pos: THREE.CatmullRomCurve3; look: THREE.CatmullRomCurve3 }[] = [];

  constructor(keys: CamKey[]) {
    this.keys = [...keys].sort((a, b) => a.t - b.t);
    let start = 0;
    for (let i = 1; i <= this.keys.length; i++) {
      if (i === this.keys.length || this.keys[i].cut) {
        const ks = this.keys.slice(start, i);
        const pts = ks.map((k) => v3(k.pos));
        const lks = ks.map((k) => v3(k.look));
        if (pts.length === 1) {
          pts.push(pts[0].clone());
          lks.push(lks[0].clone());
        }
        const pos = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const look = new THREE.CatmullRomCurve3(lks, false, 'centripetal');
        this.spans.push({ from: start, to: i - 1, pos, look });
        start = i;
      }
    }
  }

  get duration(): number {
    return this.keys[this.keys.length - 1]?.t ?? 0;
  }

  sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    const ks = this.keys;
    let span = this.spans[0];
    for (const s of this.spans) if (t >= ks[s.from].t) span = s;
    const a = Math.max(span.from, Math.min(span.to, lastKeyBefore(ks, t, span.from, span.to)));
    const b = Math.min(span.to, a + 1);
    const ka = ks[a];
    const kb = ks[b];
    const raw = b === a ? 0 : Math.min(Math.max((t - ka.t) / (kb.t - ka.t), 0), 1);
    const e = (kb.ease ?? EASE.inOut)(raw);
    const la = a - span.from;
    const lb = b - span.from;
    // 키 j는 곡선 매개 j/(n-1)을 지난다(centripetal Catmull-Rom). 구간 안은 이징한 비율로
    const n1 = Math.max(1, span.to - span.from);
    const lu = t >= ks[span.to].t ? 1 : t <= ks[span.from].t ? 0 : (la + e * (lb - la)) / n1;
    span.pos.getPoint(lu, o.pos);
    span.look.getPoint(lu, o.look);
    const fa = keyVal(ks, a, 'fov', 34);
    const fb = keyVal(ks, b, 'fov', fa);
    o.fov = fa + (fb - fa) * e;
    const da = ka.focus ?? o.pos.distanceTo(o.look);
    const db = kb.focus ?? da;
    o.focus = ka.focus !== undefined || kb.focus !== undefined ? da + (db - da) * e : o.pos.distanceTo(o.look);
    const aa = keyVal(ks, a, 'aperture', 0);
    const ab = keyVal(ks, b, 'aperture', aa);
    o.aperture = aa + (ab - aa) * e;
    return o;
  }
}

function lastKeyBefore(ks: CamKey[], t: number, from: number, to: number): number {
  let a = from;
  for (let i = from; i <= to; i++) if (ks[i].t <= t) a = i;
  return a;
}

function keyVal(ks: CamKey[], i: number, k: 'fov' | 'aperture', d: number): number {
  for (let j = i; j >= 0; j--) {
    const v = ks[j][k];
    if (v !== undefined) return v;
    if (ks[j].cut) break;
  }
  return d;
}

/** 대상 둘레 호를 따라 아주 느리게 도는 매크로 키(from° → to°, 높이 y0 → y1, 거리 r0 → r1). 시간 t0 → t1 */
export function macroOrbit(
  target: V,
  o: { t0: number; t1: number; from: number; to: number; r0: number; r1?: number; y0: number; y1?: number; fov?: number; steps?: number; ease?: Ease; aperture?: number },
): CamKey[] {
  const c = v3(target);
  const steps = o.steps ?? 8;
  const ease = o.ease ?? EASE.inOut;
  const out: CamKey[] = [];
  // 시간은 고르게, 자리는 이징한 비율로(구간 안은 직선 보간이라 전체 속도가 이징을 따른다)
  for (let i = 0; i <= steps; i++) {
    const f = ease(i / steps);
    const a = THREE.MathUtils.degToRad(o.from + (o.to - o.from) * f);
    const r = o.r0 + ((o.r1 ?? o.r0) - o.r0) * f;
    const y = o.y0 + ((o.y1 ?? o.y0) - o.y0) * f;
    out.push({
      t: o.t0 + ((o.t1 - o.t0) * i) / steps,
      pos: [c.x + Math.sin(a) * r, y, c.z + Math.cos(a) * r],
      look: [c.x, c.y, c.z],
      fov: o.fov,
      aperture: o.aperture,
      ease: EASE.linear,
    });
  }
  return out;
}

/** 곧게 밀거나 당기는 두 키 */
export function dolly(from: V, to: V, look: V, t0: number, t1: number, o: { fov?: number; ease?: Ease; aperture?: number } = {}): CamKey[] {
  return [
    { t: t0, pos: from, look, fov: o.fov, aperture: o.aperture },
    { t: t1, pos: to, look, fov: o.fov, aperture: o.aperture, ease: o.ease ?? EASE.drift },
  ];
}

/** 피사계 심도. 매 프레임 setFocus로 초점·조리개를 맞춘다(조리개 0이면 패스를 끈다) */
export function createDof(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const pass = new BokehPass(scene, camera, { focus: 10, aperture: 0.0002, maxblur: 0.012 });
  pass.enabled = false;
  const u = pass.uniforms as unknown as { focus: { value: number }; aperture: { value: number }; maxblur: { value: number } };
  return {
    pass,
    set(focus: number, aperture: number, maxblur = 0.012) {
      pass.enabled = aperture > 1e-7;
      u.focus.value = focus;
      u.aperture.value = aperture;
      u.maxblur.value = maxblur;
    },
  };
}
