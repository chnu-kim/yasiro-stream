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

/** 바닥에 앉는 네모 돌 대좌(O4-11): 아래 굽(조금 넓게) → 몸 → 위 갓돌. 갓돌 아래 모서리에 가는 금 몰딩 한 줄, 굽 위에 한 줄.
 *  면마다 평평하게(깎은 돌). r = 몸 반 폭(m), h = 높이. 떠 있는 바위·역원뿔은 블록아웃으로 읽혔다(O4-11 비평 2) */
export function plinthBlock(r: number, h: number): THREE.BufferGeometry {
  const k = Math.SQRT2; // 4각 회전체: 반지름 = 반 폭 × √2
  const prof: [number, number, number][] = [
    [0, 0, 0],
    [r * 1.16 * k, 0, 0],
    [r * 1.16 * k, 0.2, 0],
    [r * 1.1 * k, 0.24, 0],
    [r * 1.08 * k, 0.26, 1],
    [r * 1.08 * k, 0.3, 1],
    [r * 1.03 * k, 0.32, 0],
    [r * k, 0.36, 0],
    [r * k, h - 0.34, 0],
    [r * 1.03 * k, h - 0.3, 0],
    [r * 1.06 * k, h - 0.28, 1],
    [r * 1.06 * k, h - 0.22, 1],
    [r * 1.1 * k, h - 0.2, 0],
    [r * 1.12 * k, h - 0.17, 0],
    [r * 1.12 * k, h - 0.015, 0],
    [r * 1.1 * k, h, 0],
    [0, h + 0.001, 0],
  ];
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 4, Math.PI / 4);
  lathe.deleteAttribute('uv');
  const g = new Float32Array(lathe.attributes.position.count);
  for (let i = 0; i < g.length; i++) g[i] = prof[i % prof.length][2];
  lathe.setAttribute('gold', new THREE.BufferAttribute(g, 1));
  // 면마다 평평한 노멀(돌 모서리가 둥글게 번지지 않게)
  const flat = lathe.toNonIndexed();
  lathe.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** 복셀 격자(정수 좌표 집합)를 바깥 면만 있는 메시로. px = 한 칸 크기(m). tone(x,y,z) = 칸 색조(-1~1), gold(x,y,z) */
export function voxelMesh(
  cells: readonly (readonly [number, number, number])[],
  px: number,
  opts: {
    tone?: (x: number, y: number, z: number) => number;
    gold?: (x: number, y: number, z: number) => number;
    origin?: V;
    /** 칸 색조 흔들림 폭(기본 0.45) */
    toneJitter?: number;
    /** 깎은 돌 칸(r2): 면마다 높이를 ±jitter(m) 흔들고 bevel(m)만큼 비스듬히 깎는다. 칸 경계는 V자 홈이 된다.
     *  같은 깊이·같은 색 칸은 '그리드 텍스처 상자'로 읽혔다(r1 심사 4) */
    relief?: { jitter: number; bevel: number };
  } = {},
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
    const tn = (opts.tone ? opts.tone(x, y, z) : 0) + (jit - Math.floor(jit) - 0.5) * (opts.toneJitter ?? 0.45);
    const gd = opts.gold ? opts.gold(x, y, z) : 0;
    for (const [n, vs] of faces) {
      if (set.has(key(x + n[0], y + n[1], z + n[2]))) continue;
      const base = pos.length / 3;
      if (opts.relief) {
        // 면 높이: 칸·면마다 결정적. 금 칸은 조금 솟는다(상감)
        const fh = Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + n[0] * 3.1 + n[1] * 5.3 + n[2] * 7.9) * 9173.13;
        const hj = (fh - Math.floor(fh) - 0.35) * opts.relief.jitter * 1.5 + (gd > 0.5 ? opts.relief.jitter * 0.6 : 0);
        const b = opts.relief.bevel / px;
        // 바닥 네 점(칸 면 모서리) + 위 네 점(안쪽으로 b, 바깥으로 hj)
        const bot = vs.map((v) => [o[0] + (x + v[0]) * px, o[1] + (y + v[1]) * px, o[2] + (z + v[2]) * px]);
        const top = vs.map((v) => {
          const c = [0.5, 0.5, 0.5].map((h, k) => (n[k] !== 0 ? v[k] : h + (v[k] - h) * (1 - 2 * b)));
          return [o[0] + (x + c[0]) * px + n[0] * hj, o[1] + (y + c[1]) * px + n[1] * hj, o[2] + (z + c[2]) * px + n[2] * hj];
        });
        const push = (p: number[], nn: number[], u: number, w: number) => {
          pos.push(p[0], p[1], p[2]);
          nor.push(nn[0], nn[1], nn[2]);
          uv.push(u, w);
          tone.push(tn);
          gold.push(gd);
        };
        top.forEach((p, i) => push(p, n as unknown as number[], 0.06 + 0.88 * quv[i][0], 0.06 + 0.88 * quv[i][1]));
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        // 깎은 옆면 넷(면 노멀은 평평하게)
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          const a = bot[i], bb = bot[j], c = top[j], d = top[i];
          const e1 = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]];
          const e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
          let cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
          const l = Math.hypot(cx, cy, cz) || 1;
          cx /= l;
          cy /= l;
          cz /= l;
          // 바깥(면 노멀 쪽)을 보게
          const sgn = cx * n[0] + cy * n[1] + cz * n[2] < 0 ? -1 : 1;
          const nn = [cx * sgn, cy * sgn, cz * sgn];
          const k = pos.length / 3;
          push(a, nn, 0, 0);
          push(bb, nn, 0, 0);
          push(c, nn, 0.02, 0.02);
          push(d, nn, 0.02, 0.02);
          if (sgn > 0) index.push(k, k + 1, k + 2, k, k + 2, k + 3);
          else index.push(k, k + 2, k + 1, k, k + 3, k + 2);
        }
        continue;
      }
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

const rh = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 떠 있는 바위 받침(WCS 석상은 같은 북 받침 위 일렬이 아니라 서로 다른 높이의 바위 위에 떠 있다, r1 심사 5).
 *  위는 평평한 깎은 면(석상이 선다), 아래는 뾰족하게 좁아진다. 면 노멀(각진 깨진 돌). 원점 = 바닥 끝, 윗면 높이 = h */
export function rockBase(r: number, h: number, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  // 꼭짓점 위치로 정한 결정적 흔들림(같은 꼭짓점이 여러 면에 나와도 같은 값 → 틈 없음)
  const jitter = (x: number, y: number, z: number) => rh(Math.round(x * 97) + Math.round(y * 57) * 131 + Math.round(z * 31) * 1031, seed);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 0.82 + 0.3 * jitter(v.x, v.y, v.z);
    let x = v.x * k, y = v.y, z = v.z * k;
    if (y > 0.55) {
      // 윗면: 평평하게 자르고 가장자리를 조금 깎는다
      const e = Math.hypot(x, z);
      y = 0.55 + 0.04 * jitter(v.z, v.x, v.y) - 0.08 * Math.max(0, e - 0.7);
    } else {
      // 아래: 뾰족하게 좁아지는 쐐기
      const f = (0.55 - y) / 1.55;
      const narrow = 1 - 0.78 * Math.pow(f, 0.8);
      x *= narrow;
      z *= narrow;
      y = 0.55 - f * 1.55 * (0.9 + 0.25 * jitter(v.y, v.z, v.x));
    }
    pos.setXYZ(i, x * r, ((y + 1.0) / 1.55) * h, z * r);
  }
  geo.computeVertexNormals();
  const g = new Float32Array(pos.count);
  // 윗면 가장자리 몇 조각만 금(깨진 금박)
  for (let f = 0; f < pos.count / 3; f++) {
    const y = pos.getY(f * 3);
    if (y > h * 0.99 && rh(f, seed + 5) > 0.985) g.fill(1, f * 3, f * 3 + 3);
  }
  geo.setAttribute('gold', new THREE.BufferAttribute(g, 1));
  return geo;
}
