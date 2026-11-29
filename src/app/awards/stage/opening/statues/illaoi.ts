// 리그 오브 레전드 일라오이(야시로 주력): 근육질 여사제가 큰 금 신상(우상)을 한 손으로 높이 들고, 다른 손은 허리에.
// 등 뒤로 굵은 땋은 머리(금 고리·금 끝), 발치에서 촉수 셋이 솟는다(끝만 금). 얼굴은 깎지 않는다(자세·소품·머리 실루엣으로 읽힌다).
import * as THREE from 'three';
import { braid, mergeKit } from '../geom';
import { capsule, chain, cone, cylinder, ellipsoid, meshParts, roundBox, segBox, sphere, torus, type Part } from '../sdf';

type V = [number, number, number];

const near = (c: V, r: number) => (x: number, y: number, z: number) => (Math.hypot(x - c[0], y - c[1], z - c[2]) < r ? 1 : 0);

export function buildIllaoi(cell = 0.034): THREE.BufferGeometry {
  const K = 0.07;
  const parts: Part[] = [];
  const add = (d: Part['d'], k = K, gold: Part['gold'] = 0) => parts.push({ d, k, gold });
  // 발판 바위(발·촉수 뿌리를 묶는다)
  add(ellipsoid([0, 0.02, 0], [0.95, 0.14, 0.75]), 0);
  // 다리(넓게 선 자세)
  for (const s of [-1, 1]) {
    add(cone([s * 0.3, 1.95, 0], [s * 0.44, 1.05, 0.06], 0.27, 0.19));
    add(cone([s * 0.44, 1.05, 0.06], [s * 0.5, 0.2, 0.0], 0.19, 0.11), 0.05);
    add(capsule([s * 0.5, 0.14, -0.04], [s * 0.56, 0.1, 0.26], 0.1), 0.05);
  }
  // 허리 천(아래로 넓어지는 둘레) + 금 허리띠
  add(cone([0, 2.28, 0], [0, 1.42, 0.03], 0.4, 0.58), 0.06);
  add(torus([0, 2.22, 0.0], 0.39, 0.045, [0.05, 0, 0]), 0.02, 1);
  // 골반·허리·가슴
  add(ellipsoid([0, 2.02, 0], [0.43, 0.3, 0.28]));
  add(ellipsoid([0, 2.4, 0], [0.34, 0.3, 0.24]), 0.12);
  add(ellipsoid([0, 2.86, 0.02], [0.5, 0.42, 0.31]), 0.12);
  for (const s of [-1, 1]) add(sphere([s * 0.17, 2.84, 0.19], 0.16), 0.08);
  add(ellipsoid([0, 3.17, -0.03], [0.58, 0.16, 0.27]), 0.1);
  // 목·머리(얼굴 디테일 없음) + 금 머리띠
  add(capsule([0, 3.22, 0], [0, 3.46, 0.03], 0.13), 0.06);
  add(ellipsoid([0, 3.63, 0.05], [0.19, 0.24, 0.21]), 0.05);
  add(ellipsoid([0, 3.74, -0.06], [0.24, 0.2, 0.25]), 0.06);
  add(torus([0, 3.73, 0.0], 0.225, 0.028, [0.25, 0, 0]), 0.01, 1);
  // 어깨 근육
  for (const s of [-1, 1]) add(sphere([s * 0.58, 3.1, 0], 0.2), 0.08);
  // 왼팔(관객 기준 오른쪽): 주먹을 허리에
  add(cone([0.6, 3.08, 0], [0.84, 2.58, -0.1], 0.17, 0.13), 0.06);
  add(sphere([0.7, 2.86, 0.02], 0.13), 0.06); // 이두
  add(cone([0.84, 2.58, -0.1], [0.46, 2.26, 0.12], 0.13, 0.09), 0.05);
  add(sphere([0.42, 2.24, 0.14], 0.11), 0.04);
  add(torus([0.52, 2.3, 0.1], 0.1, 0.032, [0, 0, 1.1]), 0.01, 1);
  // 오른팔: 신상을 높이
  add(cone([-0.6, 3.1, 0], [-0.98, 3.56, 0.05], 0.17, 0.13), 0.06);
  add(sphere([-0.8, 3.36, 0.06], 0.13), 0.06);
  add(cone([-0.98, 3.56, 0.05], [-1.06, 4.14, 0.12], 0.13, 0.09), 0.05);
  add(sphere([-1.07, 4.24, 0.13], 0.11), 0.04);
  add(torus([-1.05, 4.06, 0.11], 0.1, 0.032, [0.15, 0, 0.1]), 0.01, 1);
  // 신상(우상)은 따로 더 고운 칸으로 만든다(buildIdol, O4-14: 신상 근접 매크로가 2.5초)
  // 촉수 셋(발판에서 솟아 끝이 말린다. 끝 0.35m만 금)
  // 촉수 넷: 등 뒤에서 어깨 위로 크게 솟아 휘는 둘(실루엣의 주인공), 옆으로 뻗는 하나, 발치에서 말리는 하나(r1: 화면에 안 들어와 '땋은 머리 여자'로 읽혔다)
  const tentacles: { pts: V[]; r0: number }[] = [
    { pts: [[0.7, 0.05, -0.55], [1.5, 1.1, -1.0], [2.0, 2.6, -1.05], [2.0, 4.0, -0.85], [1.65, 4.95, -0.6], [1.2, 5.1, -0.4], [1.05, 4.75, -0.25]], r0: 0.3 },
    { pts: [[-0.55, 0.05, -0.65], [-1.3, 1.0, -1.05], [-1.95, 2.1, -0.95], [-2.2, 3.1, -0.7], [-2.0, 3.75, -0.45], [-1.7, 3.6, -0.3]], r0: 0.27 },
    { pts: [[0.35, 0.05, -0.75], [0.6, 1.4, -1.25], [0.45, 3.0, -1.35], [-0.1, 4.3, -1.2], [-0.55, 4.75, -0.95], [-0.7, 4.5, -0.75]], r0: 0.22 },
    { pts: [[0.7, 0.05, 0.4], [1.2, 0.5, 0.7], [1.38, 1.1, 0.6], [1.18, 1.45, 0.4], [0.96, 1.33, 0.45]], r0: 0.18 },
  ];
  for (const t of tentacles) {
    const n = t.pts.length;
    const radii = t.pts.map((_, i) => t.r0 * Math.pow(1 - i / (n - 0.6), 1.15) + 0.03);
    add(chain(t.pts, radii), 0.12, near(t.pts[n - 1], 0.62)); // 끝 금을 와이드에서 보이게 키웠다(O4-14 손질, 비평 3)
    // 빨판 줄(촉수 안쪽 작은 혹): 매끈한 관이 아니라 조각한 촉수로
    for (let i = 1; i < n - 1; i++) {
      const a = t.pts[i], b = t.pts[i + 1];
      for (const f of [0.25, 0.6]) {
        const p: V = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f + radii[i] * 0.75];
        add(sphere(p, radii[i] * 0.28), 0.03);
      }
    }
  }
  // 조각한 판(r1 심사 1: 캡슐 합만으로는 마네킹): 왼어깨 갑옷판, 가슴 가죽끈, 허리 앞뒤 천자락(끝단 금), 정강이 감개
  add(ellipsoid([0.66, 3.25, 0], [0.3, 0.11, 0.27]), 0.02);
  add(ellipsoid([0.72, 3.14, 0], [0.26, 0.08, 0.24]), 0.015, (_x: number, y: number) => (y < 3.08 ? 1 : 0));
  add(capsule([0.45, 3.18, 0.22], [-0.36, 2.5, 0.27], 0.05), 0.01);
  add(capsule([0.45, 3.18, -0.22], [-0.36, 2.5, -0.25], 0.05), 0.01);
  for (const [z, w] of [[0.33, 0.2], [-0.3, 0.24]] as const)
    add(segBox([0, 2.18, z], [0.02, 1.15, z * 1.15], w, 0.035, 0.015, [0, 0, 1], 0.8), 0.01, (_x: number, y: number) => (y < 1.22 ? 1 : 0));
  for (const s of [-1, 1]) add(roundBox([s * 0.47, 0.62, 0.02], [0.13, 0.22, 0.13], 0.06), 0.02);
  const body = meshParts(parts, { cell, min: [-2.6, -0.15, -1.75], max: [2.45, 5.8, 1.1], chisel: { size: 0.13, depth: 0.013 } });
  // 땋은 머리: 뒤통수에서 등으로(굵게, 금 고리 둘·금 끝)
  const braids: THREE.BufferGeometry[] = [];
  const roots = 7;
  for (let i = 0; i < roots; i++) {
    const u = i / (roots - 1) - 0.5;
    const x0 = u * 0.34;
    const sway = u * 0.9;
    const len = 1.45 - Math.abs(u) * 0.5;
    braids.push(
      braid(
        [
          [x0, 3.78, -0.14],
          [x0 * 1.6, 3.6, -0.32],
          [x0 * 1.6 + sway * 0.4, 3.1, -0.36],
          [x0 * 1.6 + sway * 0.7, 3.25 - len * 0.7, -0.34],
          [x0 * 1.6 + sway * 0.85, 3.25 - len, -0.28],
        ],
        0.075,
        { turns: 6, rings: [0.38, 0.66], tipGold: 0.9, seg: 26, radial: 6 },
      ),
    );
  }
  // 어깨 앞으로 넘어온 두 가닥은 뺐다(림을 통째로 받아 발광 띠가 됐다, O4-07)
  return mergeKit([body, buildIdol(cell), ...braids]);
}

/** 일라오이의 금 신상(나가카보로스 우상): 둥근 몸통에 눈에서 풀려 나가는 나선 돋을새김, 카메라 쪽을 보는 큰 눈 돋을새김, 옆·뒤에서 올라
 *  정수리 위로 말리는 촉수 왕관. 전부 금. O4-14 매크로용으로 몸 칸의 0.42배 칸에서 만든다(손잡이 달린 알로 보였다, O4-04 비평) */
export function buildIdol(bodyCell = 0.034): THREE.BufferGeometry {
  const C: V = [-1.12, 4.95, 0.15];
  const at = (dx: number, dy: number, dz: number): V => [C[0] + dx, C[1] + dy, C[2] + dz];
  const parts: Part[] = [];
  const add = (d: Part['d'], k = 0.02, op: Part['op'] = 'add') => parts.push({ d, k, gold: 1, op });
  // 손잡이(주먹 위) + 아래 깃
  add(capsule([-1.07, 4.2, 0.13], at(0.01, -0.38, -0.01), 0.058), 0.01);
  add(torus(at(0, -0.4, 0), 0.13, 0.04), 0.03);
  add(cone(at(0, -0.44, 0), at(0, -0.3, 0), 0.1, 0.2), 0.03);
  // 몸통
  const R: V = [0.36, 0.42, 0.35];
  add(ellipsoid(C, R), 0.03);
  // 카메라 쪽(거울 배치에서 바깥 앞)을 보는 큰 눈: 테 고리 + 눈꺼풀 둘 + 가운데 볼록한 눈동자, 둘레를 얕게 판다
  const e = new THREE.Vector3(0.9, 0.03, -0.42).normalize();
  const ae = Math.atan2(e.z, e.x);
  const beta = Math.atan2(-e.z, e.x) + Math.PI;
  const E = (d: number, up = 0): V => at(e.x * d, e.y * d + up, e.z * d);
  add(ellipsoid(E(0.38), [0.17, 0.13, 0.17]), 0.02, 'sub');
  add(torus(E(0.31), 0.14, 0.024, [0, beta, Math.PI / 2]), 0.012);
  // 눈동자: 납작한 원판(둥근 구는 키 반사가 큰 흰 점이 됐다)
  add(cylinder(E(0.25), 0.085, 0.03, 0.02, [0, beta, Math.PI / 2]), 0.015);
  add(ellipsoid(E(0.27, 0.095), [0.11, 0.03, 0.11]), 0.01);
  add(ellipsoid(E(0.27, -0.095), [0.11, 0.026, 0.11]), 0.01);
  // 눈에서 풀려 나가는 나선 돋을새김(나가카보로스의 나선): 눈 둘레에서 시작해 몸통 뒤까지 감긴다
  {
    const u = new THREE.Vector3(0, 1, 0).cross(e).normalize();
    const v = e.clone().cross(u).normalize();
    const pts: V[] = [];
    const radii: number[] = [];
    const n = 48;
    for (let j = 0; j < n; j++) {
      const f = j / (n - 1);
      const th = 0.62 + f * 1.75;
      const ph = 0.6 + f * Math.PI * 2.6;
      const dir = e.clone().multiplyScalar(Math.cos(th)).addScaledVector(u, Math.sin(th) * Math.cos(ph)).addScaledVector(v, Math.sin(th) * Math.sin(ph));
      const rr = 1 / Math.sqrt((dir.x / R[0]) ** 2 + (dir.y / R[1]) ** 2 + (dir.z / R[2]) ** 2);
      pts.push(at(dir.x * rr, dir.y * rr, dir.z * rr));
      radii.push(0.038 * (1 - f) + 0.016);
    }
    add(chain(pts, radii), 0.012);
  }
  // 촉수 왕관: 옆·뒤 셋이 몸통을 타고 올라 정수리 위에서 바깥으로 말린다(눈 앞을 가리지 않게 눈 반대쪽 반원에서)
  for (const da of [1.75, Math.PI, -1.75]) {
    const a0 = ae + da;
    const pts: V[] = [];
    const radii: number[] = [];
    const n = 10;
    for (let j = 0; j < n; j++) {
      const f = j / (n - 1);
      const a = a0 + f * 0.5 * Math.sign(da || 1);
      const lift = Math.sin(Math.min(f, 0.75) / 0.75 * Math.PI * 0.5);
      const rad = (R[0] + 0.03) * Math.cos(lift * 1.15) + 0.02 + Math.max(0, f - 0.7) * 0.9;
      const y = -0.15 + lift * 0.62 + Math.max(0, f - 0.7) * 0.15 - Math.max(0, f - 0.88) * 1.6;
      pts.push(at(Math.cos(a) * rad, y, Math.sin(a) * rad));
      radii.push(0.07 * (1 - f) + 0.014);
    }
    add(chain(pts, radii), 0.03);
  }
  // 정수리 촉수 관(짧게 솟음)
  add(cone(at(0, 0.36, 0), at(0.04, 0.6, -0.02), 0.1, 0.022), 0.03);
  const cell = Math.max(0.012, bodyCell * 0.42);
  return meshParts(parts, { cell, min: at(-0.75, -0.8, -0.75), max: at(0.75, 0.8, 0.75) });
}
