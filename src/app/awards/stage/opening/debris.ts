// 떠 있는 돌 파편(WCS 석상 공간의 떠다니는 바위 조각). 찌그러뜨린 이십면체 몇 종을 인스턴스로, 석상과 같은 돌+금 재질(가끔 금 모서리).
import * as THREE from 'three';
import { stoneGoldMaterial } from './stoneGold';

const hash = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export interface Debris {
  mesh: THREE.InstancedMesh;
  /** 시각 t(초)의 자리(천천히 떠오르며 돈다) */
  update(t: number): void;
  dispose(): void;
}

/** n개 파편을 상자 안에 흩는다. 결정적 */
export function createDebris(n: number, box: { min: THREE.Vector3; max: THREE.Vector3 }, o: { size?: number; seed?: number; envMap?: THREE.Texture; sizeSpread?: number } = {}): Debris {
  const seed = o.seed ?? 7;
  const base = new THREE.IcosahedronGeometry(1, 1);
  base.deleteAttribute('uv');
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = 0.7 + 0.5 * hash(Math.round(v.x * 10) + Math.round(v.y * 31) * 7 + Math.round(v.z * 53) * 13, seed);
    v.multiplyScalar(k).multiply(new THREE.Vector3(1, 0.62, 0.85));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const geo = base;
  geo.computeVertexNormals(); // 면 노멀(각진 깨진 돌)
  const g = new Float32Array(geo.attributes.position.count);
  // 면 몇 개만 금(깨진 금박 조각)
  for (let f = 0; f < g.length / 3; f++) if (hash(f, seed + 1) > 0.9) g.fill(1, f * 3, f * 3 + 3);
  geo.setAttribute('gold', new THREE.BufferAttribute(g, 1));
  const mat = stoneGoldMaterial({ grain: 4, cracks: 0.3, envMap: o.envMap, envMapIntensity: 0.8 });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  const size = o.size ?? 0.22;
  const items = Array.from({ length: n }, (_, i) => ({
    p: new THREE.Vector3(
      THREE.MathUtils.lerp(box.min.x, box.max.x, hash(i, seed + 2)),
      THREE.MathUtils.lerp(box.min.y, box.max.y, hash(i, seed + 3)),
      THREE.MathUtils.lerp(box.min.z, box.max.z, hash(i, seed + 4)),
    ),
    s: size * (o.sizeSpread !== undefined ? 1 - o.sizeSpread / 2 + o.sizeSpread * hash(i, seed + 5) : 0.25 + Math.pow(hash(i, seed + 5), 3) * 1.6),
    r: new THREE.Euler(hash(i, seed + 6) * 6, hash(i, seed + 7) * 6, hash(i, seed + 8) * 6),
    w: new THREE.Vector3(hash(i, seed + 9) - 0.5, hash(i, seed + 10) - 0.5, hash(i, seed + 11) - 0.5).multiplyScalar(0.3),
    rise: 0.05 + hash(i, seed + 12) * 0.12,
  }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const update = (t: number) => {
    items.forEach((it, i) => {
      e.set(it.r.x + it.w.x * t, it.r.y + it.w.y * t, it.r.z + it.w.z * t);
      p.copy(it.p);
      p.y += Math.sin(t * it.rise * 3 + i) * 0.15 + it.rise * t * 0.4;
      sc.setScalar(it.s);
      m.compose(p, q.setFromEuler(e), sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return {
    mesh,
    update,
    dispose() {
      geo.dispose();
      base.dispose();
      mat.dispose();
    },
  };
}
