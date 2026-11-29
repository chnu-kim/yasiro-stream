// 석상 지오메트리 도우미: 가늘어지는 관(땋은 머리·채찍·포니테일), 받침, 복셀 메시, 합치기.
// 모든 결과는 position·normal·gold 속성 + 인덱스(합칠 수 있게 uv는 버린다. 복셀만 kUv를 쓴다).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type V = readonly [number, number, number];

/** 곡선을 따라 굵기가 바뀌는 관. radius(t)·gold(t, 각) */
export function taperedTube(
  points: readonly V[],
  radius: (t: number) => number,
  opts: { seg?: number; radial?: number; gold?: (t: number, a: number) => number; twist?: number; flat?: number } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const seg = opts.seg ?? 48;
  const radial = opts.radial ?? 12;
  const frames = curve.computeFrenetFrames(seg, false);
  const pos: number[] = [];
  const nor: number[] = [];
  const gold: number[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, p);
    // 끝은 둥글게 닫는다(반지름 0으로)
    const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2 + (opts.twist ?? 0) * t;
      const ca = Math.cos(a), sa = Math.sin(a) * (opts.flat ?? 1);
      n.copy(frames.normals[i]).multiplyScalar(ca).addScaledVector(frames.binormals[i], sa).normalize();
      const ox = frames.normals[i].x * ca * r + frames.binormals[i].x * sa * r;
      const oy = frames.normals[i].y * ca * r + frames.binormals[i].y * sa * r;
      const oz = frames.normals[i].z * ca * r + frames.binormals[i].z * sa * r;
      pos.push(p.x + ox, p.y + oy, p.z + oz);
      nor.push(n.x, n.y, n.z);
      gold.push(opts.gold ? opts.gold(t, a) : 0);
    }
  }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('gold', new THREE.Float32BufferAttribute(gold, 1));
  geo.setIndex(index);
  return geo;
}

/** 끝이 둥근 반지름 곡선: 시작 r0 → 끝 r1, 양 끝 cap 길이에서 0으로 둥글게 */
export const roundedTaper = (r0: number, r1: number, capStart = 0.03, capEnd = 0.05) => (t: number) => {
  const r = r0 + (r1 - r0) * t;
  const s = t < capStart ? Math.sqrt(1 - Math.pow(1 - t / capStart, 2)) : 1;
  const e = t > 1 - capEnd ? Math.sqrt(Math.max(0, 1 - Math.pow((t - (1 - capEnd)) / capEnd, 2))) : 1;
  return Math.max(r * Math.min(s, e), 1e-4);
};

/** 세 가닥을 꼬아 땋은 머리. 가닥마다 taperedTube, 마디마다 금 고리 */
export function braid(
  points: readonly V[],
  r: number,
  opts: { turns?: number; rings?: readonly number[]; tipGold?: number; seg?: number; radial?: number } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const seg = opts.seg ?? 40;
  const frames = curve.computeFrenetFrames(seg, false);
  const turns = opts.turns ?? 5;
  const parts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 3; s++) {
    const pts: V[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const c = curve.getPointAt(t);
      const a = t * turns * Math.PI * 2 + (s * Math.PI * 2) / 3;
      const rr = r * 0.55 * (1 - 0.35 * t);
      const o = frames.normals[i].clone().multiplyScalar(Math.cos(a) * rr).addScaledVector(frames.binormals[i], Math.sin(a) * rr);
      pts.push([c.x + o.x, c.y + o.y, c.z + o.z]);
    }
    const tipGold = opts.tipGold ?? 0.9;
    parts.push(taperedTube(pts, roundedTaper(r * 0.62, r * 0.4, 0.02, 0.04), { seg: seg * 2, radial: opts.radial ?? 8, gold: (t) => (t > tipGold ? 1 : 0) }));
  }
  for (const at of opts.rings ?? []) {
    const c = curve.getPointAt(at);
    const tan = curve.getTangentAt(at);
    const ring = new THREE.TorusGeometry(r * (1.05 - 0.3 * at), r * 0.22, 6, 16);
    ring.deleteAttribute('uv');
    ring.lookAt(tan);
    ring.translate(c.x, c.y, c.z);
    parts.push(withGold(ring, 1));
  }
  return mergeKit(parts);
}

/** gold 속성 채우기 + uv 버리기 + 인덱스 보장 */
export function withGold(geo: THREE.BufferGeometry, g: number | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => number)): THREE.BufferGeometry {
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const arr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) arr[i] = typeof g === 'number' ? g : g(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i));
  geo.setAttribute('gold', new THREE.BufferAttribute(arr, 1));
  return ensureIndexed(geo);
}

export function ensureIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  return geo;
}

/** position·normal·gold(+kUv·kTone가 모두에게 있으면 그것도)만 남기고 합친다 */
export function mergeKit(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const keepVox = geos.every((g) => g.attributes.kUv);
  const clean = geos.map((g) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position);
    out.setAttribute('normal', g.attributes.normal);
    out.setAttribute('gold', g.attributes.gold ?? new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    out.setAttribute('ao', g.attributes.ao ?? new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
    if (keepVox) {
      out.setAttribute('kUv', g.attributes.kUv);
      out.setAttribute('kTone', g.attributes.kTone);
    }
    out.setIndex(ensureIndexed(g).index);
    return out;
  });
  const m = mergeGeometries(clean, false);
  if (!m) throw new Error('mergeKit');
  return m;
}

/** 받침: 둥근 북 모양 돌, 위아래 금 띠(금상 받침). 원점 = 바닥 가운데. 반환 높이는 top */
export function pedestal(r: number, h: number): THREE.BufferGeometry {
  // (반지름, 높이, 금)
  const prof: [number, number, number][] = [
    [0, 0, 0],
    [r * 1.1, 0, 0],
    [r * 1.1, 0.12, 0],
    [r * 1.06, 0.15, 0],
    [r * 1.04, 0.16, 1],
    [r * 1.04, 0.22, 1],
    [r * 1.0, 0.235, 1],
    [r * 0.97, 0.245, 0],
    [r * 0.94, 0.26, 0],
    [r * 0.94, h - 0.26, 0],
    [r * 0.97, h - 0.24, 0],
    [r * 1.0, h - 0.225, 1],
    [r * 1.03, h - 0.2, 1],
    [r * 1.03, h - 0.08, 1],
    [r * 1.0, h - 0.06, 1],
    [r * 0.99, h - 0.05, 0],
    [r * 1.0, h, 0],
    [0, h + 0.001, 0],
  ];
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 64);
  lathe.deleteAttribute('uv');
  const g = new Float32Array(lathe.attributes.position.count);
  for (let i = 0; i < g.length; i++) g[i] = prof[i % prof.length][2];
  lathe.setAttribute('gold', new THREE.BufferAttribute(g, 1));
  lathe.computeVertexNormals();
  return lathe;
}

/** 복셀 격자(정수 좌표 집합)를 바깥 면만 있는 메시로. px = 한 칸 크기(m). tone(x,y,z) = 칸 색조(-1~1), gold(x,y,z) */
export function voxelMesh(
  cells: readonly (readonly [number, number, number])[],
  px: number,
  opts: { tone?: (x: number, y: number, z: number) => number; gold?: (x: number, y: number, z: number) => number; origin?: V } = {},
): THREE.BufferGeometry {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const set = new Set(cells.map((c) => key(c[0], c[1], c[2])));
  const o = opts.origin ?? [0, 0, 0];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const tone: number[] = [];
  const gold: number[] = [];
  const index: number[] = [];
  // 면: 노멀, 네 꼭짓점(칸 원점 기준 0/1)
  const faces: [V, V[]][] = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
    [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
    [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
  ];
  const quv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [x, y, z] of cells) {
    // 칸마다 조금씩 다른 돌(마인크래프트 그림 결처럼)
    const jit = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    const tn = (opts.tone ? opts.tone(x, y, z) : 0) + (jit - Math.floor(jit) - 0.5) * 0.45;
    const gd = opts.gold ? opts.gold(x, y, z) : 0;
    for (const [n, vs] of faces) {
      if (set.has(key(x + n[0], y + n[1], z + n[2]))) continue;
      const base = pos.length / 3;
      vs.forEach((v, i) => {
        pos.push(o[0] + (x + v[0]) * px, o[1] + (y + v[1]) * px, o[2] + (z + v[2]) * px);
        nor.push(n[0], n[1], n[2]);
        uv.push(quv[i][0], quv[i][1]);
        tone.push(tn);
        gold.push(gd);
      });
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('kUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('kTone', new THREE.Float32BufferAttribute(tone, 1));
  geo.setAttribute('gold', new THREE.Float32BufferAttribute(gold, 1));
  geo.setIndex(index);
  return geo;
}
