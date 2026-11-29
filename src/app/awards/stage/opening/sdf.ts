// 석상 조각용 SDF(부호 거리 함수) + 메시화(surface nets). 외부 모델이 없을 때 사람형 석상을 직접 깎는다.
// 부위(part)마다 거리 함수와 금 값(숫자 또는 위치 함수)을 두고, 부드러운 합(smooth min)으로 잇는다. 금 값도 같은 비율로 섞인다.
// 메시화: 거친 격자(4칸 블록 가운데 한 점)로 표면에서 먼 블록을 건너뛰고, 표면 근처만 촘촘히 잰다(정확: 아래 skip 조건).
// 정점은 칸 모서리 교차점 평균 → 표면으로 한 번 투영, 노멀은 거리 함수 기울기. 결과는 위치·노멀·gold 속성을 가진 인덱스 지오메트리.
import * as THREE from 'three';

export type Sdf = (x: number, y: number, z: number) => number;
export type GoldFn = number | ((x: number, y: number, z: number) => number);

export interface Part {
  d: Sdf;
  gold?: GoldFn;
  /** 앞 부위들과 잇는 부드러움(m). 0 = 날카로운 합 */
  k?: number;
  /** 'sub'이면 앞 부위들에서 깎아 낸다 */
  op?: 'add' | 'sub';
}

type V = readonly [number, number, number];

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export const sphere = (c: V, r: number): Sdf => (x, y, z) => len3(x - c[0], y - c[1], z - c[2]) - r;

/** 근사 타원체(Inigo Quilez) */
export const ellipsoid = (c: V, r: V): Sdf => (x, y, z) => {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
  const k0 = len3(px, py, pz);
  const k1 = len3(px / r[0], py / r[1], pz / r[2]);
  return k1 === 0 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
};

/** 두 점 사이 둥근 원뿔(반지름 ra → rb) */
export const cone = (a: V, b: V, ra: number, rb: number): Sdf => {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const pax = x - a[0], pay = y - a[1], paz = z - a[2];
    const yv = pax * bax + pay * bay + paz * baz;
    const zv = yv - l2;
    const qx = pax * l2 - bax * yv, qy = pay * l2 - bay * yv, qz = paz * l2 - baz * yv;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yv * yv * l2;
    const z2 = zv * zv * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - ra;
  };
};

export const capsule = (a: V, b: V, r: number): Sdf => cone(a, b, r, r);

/** 여러 점을 잇는 원뿔 사슬(촉수·팔). 반지름은 점마다 */
export const chain = (pts: readonly V[], radii: readonly number[]): Sdf => {
  const segs = pts.slice(1).map((p, i) => cone(pts[i], p, radii[i], radii[i + 1]));
  return (x, y, z) => {
    let d = Infinity;
    for (const s of segs) d = Math.min(d, s(x, y, z));
    return d;
  };
};

/** 회전(오일러 XYZ, rad)·이동한 상자(모서리 r 둥글림). half = 반 크기 */
export const roundBox = (c: V, half: V, r: number, rot: V = [0, 0, 0]): Sdf => {
  const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])).invert().elements;
  const hx = half[0] - r, hy = half[1] - r, hz = half[2] - r;
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const lx = Math.abs(inv[0] * px + inv[4] * py + inv[8] * pz) - hx;
    const ly = Math.abs(inv[1] * px + inv[5] * py + inv[9] * pz) - hy;
    const lz = Math.abs(inv[2] * px + inv[6] * py + inv[10] * pz) - hz;
    return len3(Math.max(lx, 0), Math.max(ly, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, ly, lz), 0) - r;
  };
};

/** a→b를 따라 놓인 납작한 상자(칼날·총신). w = 반폭, t = 반두께, up = 폭 방향 기준. taper: 끝으로 갈수록 폭이 이 비율까지 줄어든다 */
export const segBox = (a: V, b: V, w: number, t: number, r: number, up: V = [0, 0, 1], taper = 1): Sdf => {
  const A = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(A);
  const L = dir.length();
  dir.normalize();
  const nrm = new THREE.Vector3(...up).cross(dir).normalize(); // 두께 방향
  const side = dir.clone().cross(nrm).normalize(); // 폭 방향
  const hl = L / 2 - r;
  return (x, y, z) => {
    const px = x - A.x, py = y - A.y, pz = z - A.z;
    const ly = px * dir.x + py * dir.y + pz * dir.z;
    const k = Math.min(Math.max(ly / L, 0), 1);
    const ww = w * (1 - (1 - taper) * k * k) - r;
    const lx = Math.abs(px * side.x + py * side.y + pz * side.z) - Math.max(ww, 0.002);
    const lz = Math.abs(px * nrm.x + py * nrm.y + pz * nrm.z) - (t - r);
    const lyy = Math.abs(ly - L / 2) - hl;
    return len3(Math.max(lx, 0), Math.max(lyy, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, lyy, lz), 0) - r;
  };
};

/** 회전한 고리(축 = 회전 뒤 y) */
export const torus = (c: V, R: number, r: number, rot: V = [0, 0, 0]): Sdf => {
  const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])).invert().elements;
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const lx = inv[0] * px + inv[4] * py + inv[8] * pz;
    const ly = inv[1] * px + inv[5] * py + inv[9] * pz;
    const lz = inv[2] * px + inv[6] * py + inv[10] * pz;
    const q = Math.sqrt(lx * lx + lz * lz) - R;
    return Math.sqrt(q * q + ly * ly) - r;
  };
};

/** 타이어: 단면이 둥근 사각형(폭 반 w·두께 반 t, 모서리 e)인 고리 + 바깥면 트레드 홈(n개, 깊이 groove). 축 = 회전 뒤 y.
 *  r2의 원형 단면 고리는 '도넛'으로 읽혔다(심사 2) */
export const tire = (c: V, R: number, w: number, t: number, e: number, rot: V = [0, 0, 0], n = 0, groove = 0): Sdf => {
  const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])).invert().elements;
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const lx = inv[0] * px + inv[4] * py + inv[8] * pz;
    const ly = inv[1] * px + inv[5] * py + inv[9] * pz;
    const lz = inv[2] * px + inv[6] * py + inv[10] * pz;
    const rr = Math.sqrt(lx * lx + lz * lz);
    const qx = Math.abs(rr - R) - (t - e), qy = Math.abs(ly) - (w - e);
    let d = Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - e;
    if (n > 0 && rr > R) {
      const a = Math.atan2(lz, lx) * n + (ly > 0 ? 1.2 : 0);
      d += groove * Math.max(0, Math.sin(a) * 2 - 1) * Math.min(1, (rr - R) / t);
    }
    return d;
  };
};

/** 회전한 원기둥(축 = 회전 뒤 y, 높이 반 h, 모서리 e 둥글림) */
export const cylinder = (c: V, r: number, h: number, e = 0, rot: V = [0, 0, 0]): Sdf => {
  const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])).invert().elements;
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const lx = inv[0] * px + inv[4] * py + inv[8] * pz;
    const ly = inv[1] * px + inv[5] * py + inv[9] * pz;
    const lz = inv[2] * px + inv[6] * py + inv[10] * pz;
    const dx = Math.sqrt(lx * lx + lz * lz) - (r - e);
    const dy = Math.abs(ly) - (h - e);
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - e;
  };
};

const goldAt = (g: GoldFn | undefined, x: number, y: number, z: number) => (g === undefined ? 0 : typeof g === 'number' ? g : g(x, y, z));

/** 부위들을 합친 거리·금 값 */
export function evalParts(parts: readonly Part[], x: number, y: number, z: number, wantGold: boolean): [number, number] {
  let d = Infinity;
  let g = 0;
  for (const p of parts) {
    const pd = p.d(x, y, z);
    const k = p.k ?? 0;
    if (p.op === 'sub') {
      const nd = -pd;
      if (k > 0) {
        const h = Math.min(Math.max(0.5 - (0.5 * (d - nd)) / k, 0), 1);
        d = d + (nd - d) * h + k * h * (1 - h);
      } else d = Math.max(d, nd);
      continue;
    }
    if (d === Infinity) {
      d = pd;
      if (wantGold) g = goldAt(p.gold, x, y, z);
      continue;
    }
    if (k > 0) {
      const h = Math.min(Math.max(0.5 + (0.5 * (d - pd)) / k, 0), 1);
      // h = 1 → 새 부위
      d = d + (pd - d) * h - k * h * (1 - h);
      if (wantGold) g = g + (goldAt(p.gold, x, y, z) - g) * h;
    } else if (pd < d) {
      d = pd;
      if (wantGold) g = goldAt(p.gold, x, y, z);
    }
  }
  return [d, g];
}

export interface MeshOptions {
  /** 칸 크기(m) */
  cell: number;
  /** 경계 상자(여유는 알아서 한 칸 더 둔다) */
  min: V;
  max: V;
  /** 끌 자국: 표면을 보로노이 접시(지름 size m, 깊이 depth m)로 깎는다. 금(0.5 넘는 곳)은 깎지 않는다.
   *  WCS 석상은 매끈한 고무가 아니라 조각가가 깎은 면이 보인다(r1 심사 1) */
  chisel?: { size: number; depth: number; seed?: number };
  /** 모든 부위의 부드러운 합 반경 배율(1 = 그대로). 작을수록 이음이 날카롭다(r2: 캡슐을 부드럽게 합친 마네킹, 심사 2) */
  kScale?: number;
}

const hash3 = (x: number, y: number, z: number, s: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.19) * 43758.5453;
  return v - Math.floor(v);
};

/** 보로노이 F1(가장 가까운 점까지 거리, 칸 단위)·F2 */
function voronoi(x: number, y: number, z: number, seed: number): [number, number] {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let d1 = 9, d2 = 9;
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cx = ix + i, cy = iy + j, cz = iz + k;
        const px = cx + hash3(cx, cy, cz, seed) - x;
        const py = cy + hash3(cx, cy, cz, seed + 1) - y;
        const pz = cz + hash3(cx, cy, cz, seed + 2) - z;
        const d = px * px + py * py + pz * pz;
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
  return [Math.sqrt(d1), Math.sqrt(d2)];
}

/** 끌 자국을 더한 거리 함수(금은 그대로) */
function chiseled(parts: readonly Part[], c: NonNullable<MeshOptions['chisel']>) {
  const inv = 1 / c.size;
  const seed = c.seed ?? 3;
  return (x: number, y: number, z: number, wantGold: boolean): [number, number] => {
    const r = evalParts(parts, x, y, z, true);
    if (Math.abs(r[0]) > c.depth * 3 + 0.1) return r;
    const keep = Math.min(Math.max((r[1] - 0.3) / 0.25, 0), 1);
    if (keep >= 1) return r;
    // 큰 접시(끌로 판 오목면) + 절반 크기 접시를 조금. 접시 가운데가 가장 깊고 경계가 날카로운 능선
    const [f1] = voronoi(x * inv, y * inv, z * inv, seed);
    const [g1] = voronoi(x * inv * 2.3, y * inv * 2.3, z * inv * 2.3, seed + 7);
    const dish = Math.max(0, 1 - f1 * f1 * 1.6) * 0.75 + Math.max(0, 1 - g1 * g1 * 1.6) * 0.25;
    r[0] += c.depth * dish * (1 - keep);
    if (!wantGold) r[1] = 0;
    return r;
  };
}

/** surface nets 메시화 */
export function meshParts(parts0: readonly Part[], opts: MeshOptions): THREE.BufferGeometry {
  const ks = opts.kScale ?? 1;
  const parts = ks === 1 ? parts0 : parts0.map((p) => ({ ...p, k: (p.k ?? 0) * ks }));
  const ev = opts.chisel ? chiseled(parts, opts.chisel) : (x: number, y: number, z: number, g: boolean) => evalParts(parts, x, y, z, g);
  const h = opts.cell;
  const ox = opts.min[0] - h, oy = opts.min[1] - h, oz = opts.min[2] - h;
  const nx = Math.ceil((opts.max[0] - opts.min[0]) / h) + 3;
  const ny = Math.ceil((opts.max[1] - opts.min[1]) / h) + 3;
  const nz = Math.ceil((opts.max[2] - opts.min[2]) / h) + 3;
  const val = new Float32Array(nx * ny * nz);
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const S = 4;
  const reach = Math.sqrt(3) * ((S - 1) / 2) * h + 2 * h;
  for (let bk = 0; bk < nz; bk += S)
    for (let bj = 0; bj < ny; bj += S)
      for (let bi = 0; bi < nx; bi += S) {
        const ie = Math.min(bi + S, nx), je = Math.min(bj + S, ny), ke = Math.min(bk + S, nz);
        const cx = ox + ((bi + ie - 1) / 2) * h, cy = oy + ((bj + je - 1) / 2) * h, cz = oz + ((bk + ke - 1) / 2) * h;
        const dc = ev(cx, cy, cz, false)[0];
        // 블록 안 어느 점도 표면에서 2칸보다 멀면(1-립시츠 가정) 부호만 필요하다
        if (Math.abs(dc) > reach * 1.25) {
          for (let k = bk; k < ke; k++) for (let j = bj; j < je; j++) for (let i = bi; i < ie; i++) val[idx(i, j, k)] = dc;
          continue;
        }
        for (let k = bk; k < ke; k++)
          for (let j = bj; j < je; j++)
            for (let i = bi; i < ie; i++) val[idx(i, j, k)] = ev(ox + i * h, oy + j * h, oz + k * h, false)[0];
      }

  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corner = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = val[idx(i + corner[c][0], j + corner[c][1], k + corner[c][2])];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of edges) {
          const va = cv[a], vb = cv[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += corner[a][0] + (corner[b][0] - corner[a][0]) * t;
          sy += corner[a][1] + (corner[b][1] - corner[a][1]) * t;
          sz += corner[a][2] + (corner[b][2] - corner[a][2]) * t;
          n++;
        }
        cellVert[cidx(i, j, k)] = pos.length / 3;
        pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
      }

  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = val[idx(i, j, k)] < 0;
        // x 방향 모서리 (i,j,k)-(i+1,j,k): 둘레 칸 (i, j-1..j, k-1..k)
        if (i < nx - 1 && v0 !== val[idx(i + 1, j, k)] < 0)
          quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], !v0);
        if (j < ny - 1 && v0 !== val[idx(i, j + 1, k)] < 0)
          quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j, k - 1)], !v0);
        if (k < nz - 1 && v0 !== val[idx(i, j, k + 1)] < 0)
          quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i, j - 1, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)], !v0);
      }

  // 표면 투영·노멀·금
  const count = pos.length / 3;
  const P = new Float32Array(pos);
  const N = new Float32Array(count * 3);
  const G = new Float32Array(count);
  const AO = new Float32Array(count);
  const e = h * 0.35;
  for (let v = 0; v < count; v++) {
    let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    for (let it = 0; it < 2; it++) {
      const d = ev(x, y, z, false)[0];
      const gx = ev(x + e, y, z, false)[0] - ev(x - e, y, z, false)[0];
      const gy = ev(x, y + e, z, false)[0] - ev(x, y - e, z, false)[0];
      const gz = ev(x, y, z + e, false)[0] - ev(x, y, z - e, false)[0];
      const gl = len3(gx, gy, gz) || 1;
      const step = Math.max(-h * 0.5, Math.min(h * 0.5, d));
      x -= (gx / gl) * step;
      y -= (gy / gl) * step;
      z -= (gz / gl) * step;
      if (it === 1) {
        N[v * 3] = gx / gl;
        N[v * 3 + 1] = gy / gl;
        N[v * 3 + 2] = gz / gl;
      }
    }
    P[v * 3] = x;
    P[v * 3 + 1] = y;
    P[v * 3 + 2] = z;
    G[v] = ev(x, y, z, true)[1];
    // SDF 가림(AO): 노멀 방향 몇 걸음에서 거리가 기대보다 짧으면 오목한 곳
    let occ = 0;
    let w = 1;
    for (let s = 1; s <= 5; s++) {
      const dd = 0.06 * s;
      const sd = ev(x + N[v * 3] * dd, y + N[v * 3 + 1] * dd, z + N[v * 3 + 2] * dd, false)[0];
      occ += w * Math.max(0, dd - sd);
      w *= 0.6;
    }
    AO[v] = Math.max(0.25, 1 - occ * 4.2);
  }
  // 감김 방향: 면 노멀이 거리 함수 기울기와 반대면 뒤집는다(모서리 방향 규칙을 믿지 않고 확인)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const s = fx * (N[a] + N[b] + N[c]) + fy * (N[a + 1] + N[b + 1] + N[c + 1]) + fz * (N[a + 2] + N[b + 2] + N[c + 2]);
    if (s < 0) {
      const tmp = index[t + 1];
      index[t + 1] = index[t + 2];
      index[t + 2] = tmp;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('gold', new THREE.BufferAttribute(G, 1));
  geo.setAttribute('ao', new THREE.BufferAttribute(AO, 1));
  geo.setIndex(index);
  return geo;
}
