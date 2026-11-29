// 시간으로 매개한 3차 Hermite 카메라 경로. CameraPath(키마다 이징이 끝나 속도 0으로 멈춘다)와 달리
// 키를 지날 때 속도가 이어진다(C1). 팬·크레인처럼 멈추지 않고 흘러가야 하는 구간에 쓴다.
// 키 속도를 주지 않으면 앞뒤 키로 정하고(Catmull-Rom), 처음·끝 키는 0이다. 화각·초점·조리개는 구간마다 smoothstep.
import * as THREE from 'three';
import { CameraPath, type CamSample } from './camera';

type V = readonly [number, number, number];

export interface HKey {
  t: number;
  pos: V;
  look: V;
  fov: number;
  /** 초점 거리(m). 없으면 look까지 거리 */
  focus?: number;
  aperture?: number;
  /** 위치 속도(m/s). 없으면 앞뒤 키로 */
  v?: V;
  /** 바라볼 점 속도 */
  lv?: V;
}

const vec = (v: V) => new THREE.Vector3(v[0], v[1], v[2]);

function velocities(keys: readonly HKey[], pick: (k: HKey) => V, given: (k: HKey) => V | undefined): THREE.Vector3[] {
  return keys.map((k, i) => {
    const g = given(k);
    if (g) return vec(g);
    if (i === 0 || i === keys.length - 1) return new THREE.Vector3();
    const a = keys[i - 1];
    const b = keys[i + 1];
    return vec(pick(b)).sub(vec(pick(a))).divideScalar(b.t - a.t);
  });
}

function hermite(out: THREE.Vector3, p0: THREE.Vector3, v0: THREE.Vector3, p1: THREE.Vector3, v1: THREE.Vector3, s: number, dt: number) {
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  out.set(0, 0, 0).addScaledVector(p0, h00).addScaledVector(v0, h10 * dt).addScaledVector(p1, h01).addScaledVector(v1, h11 * dt);
  return out;
}

export class HermitePath extends CameraPath {
  private hk: HKey[];
  private P: THREE.Vector3[];
  private L: THREE.Vector3[];
  private VP: THREE.Vector3[];
  private VL: THREE.Vector3[];

  constructor(keys: readonly HKey[]) {
    const ks = [...keys].sort((a, b) => a.t - b.t);
    super(ks.map((k) => ({ t: k.t, pos: k.pos, look: k.look, fov: k.fov })));
    this.hk = ks;
    this.P = ks.map((k) => vec(k.pos));
    this.L = ks.map((k) => vec(k.look));
    this.VP = velocities(ks, (k) => k.pos, (k) => k.v);
    this.VL = velocities(ks, (k) => k.look, (k) => k.lv);
  }

  override get duration(): number {
    return this.hk[this.hk.length - 1]?.t ?? 0;
  }

  override sample(t: number, out?: CamSample): CamSample {
    const o = out ?? { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34, focus: 10, aperture: 0 };
    const ks = this.hk;
    let i = 0;
    while (i < ks.length - 2 && t >= ks[i + 1].t) i++;
    const a = ks[i];
    const b = ks[Math.min(i + 1, ks.length - 1)];
    const dt = Math.max(b.t - a.t, 1e-6);
    const s = Math.min(Math.max((t - a.t) / dt, 0), 1);
    const j = Math.min(i + 1, ks.length - 1);
    hermite(o.pos, this.P[i], this.VP[i], this.P[j], this.VP[j], s, dt);
    hermite(o.look, this.L[i], this.VL[i], this.L[j], this.VL[j], s, dt);
    const e = s * s * (3 - 2 * s);
    o.fov = a.fov + (b.fov - a.fov) * e;
    const fa = a.focus ?? this.P[i].distanceTo(this.L[i]);
    const fb = b.focus ?? this.P[j].distanceTo(this.L[j]);
    o.focus = a.focus === undefined && b.focus === undefined ? o.pos.distanceTo(o.look) : fa + (fb - fa) * e;
    const aa = a.aperture ?? 0;
    const ab = b.aperture ?? aa;
    o.aperture = aa + (ab - aa) * e;
    return o;
  }
}
