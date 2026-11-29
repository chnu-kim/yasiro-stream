// 스텔라 블레이드 이브: 몸에 붙는 슈트의 가는 몸, 높이 묶은 긴 포니테일(S자로 흘러 허리 아래까지), 한 손에 늘어뜨린 긴 칼.
// 금: 칼날·코등이, 머리 묶음 고리, 포니테일 끝, 목깃. 얼굴은 깎지 않는다.
import * as THREE from 'three';
import { mergeKit, roundedTaper, taperedTube } from '../geom';
import { capsule, cone, ellipsoid, meshParts, roundBox, segBox, sphere, torus, type Part } from '../sdf';

export function buildEve(cell = 0.03): THREE.BufferGeometry {
  const parts: Part[] = [];
  const add = (d: Part['d'], k = 0.05, gold: Part['gold'] = 0) => parts.push({ d, k, gold });
  // 다리(콘트라포스토: 왼무릎 살짝 앞으로)
  // O4-01 손질: 관절 마네킹(가는 막대 + 구 관절) 비례를 버리고 사람 근육 굵기로(허벅지 0.2, 종아리 0.13, 발목 0.07)
  add(cone([0.16, 2.32, 0], [0.2, 1.28, 0.02], 0.2, 0.125), 0);
  add(cone([0.2, 1.3, 0.02], [0.23, 0.22, -0.04], 0.13, 0.07), 0.06);
  add(ellipsoid([0.21, 0.95, -0.02], [0.12, 0.3, 0.12]), 0.08);
  add(cone([-0.16, 2.32, 0], [-0.14, 1.3, 0.12], 0.2, 0.125), 0.05);
  add(cone([-0.14, 1.32, 0.12], [-0.2, 0.22, 0.02], 0.13, 0.07), 0.06);
  add(ellipsoid([-0.17, 0.97, 0.06], [0.12, 0.3, 0.12]), 0.08);
  for (const [x, z] of [[0.24, -0.04], [-0.2, 0.02]] as const) add(capsule([x, 0.12, z - 0.04], [x + 0.02, 0.06, z + 0.2], 0.065), 0.04, (_x: number, y: number, zz: number) => (zz > z + 0.14 || y < 0.05 ? 1 : 0));
  // 골반·허리·가슴
  add(ellipsoid([0, 2.4, 0], [0.31, 0.24, 0.2]), 0.08);
  add(ellipsoid([0, 2.84, 0.0], [0.2, 0.28, 0.15]), 0.12);
  add(ellipsoid([0, 3.3, 0.0], [0.28, 0.27, 0.18]), 0.1);
  for (const s of [-1, 1]) add(sphere([s * 0.11, 3.26, 0.12], 0.11), 0.06);
  add(ellipsoid([0, 3.5, -0.01], [0.33, 0.09, 0.15]), 0.08);
  // 목·금 목깃·머리(얼굴 없음)·머리카락 덩어리
  add(capsule([0, 3.52, 0], [0, 3.74, 0.02], 0.075), 0.04);
  add(torus([0, 3.6, 0.005], 0.085, 0.022, [0.1, 0, 0]), 0.01, 1);
  add(ellipsoid([0, 3.92, 0.03], [0.15, 0.19, 0.17]), 0.04);
  add(ellipsoid([0, 3.99, -0.03], [0.17, 0.17, 0.19]), 0.04);
  // 앞머리 두 가닥(얼굴 양옆으로 길게)
  for (const s of [-1, 1]) add(cone([s * 0.13, 3.98, 0.08], [s * 0.15, 3.6, 0.1], 0.045, 0.015), 0.04);
  // 오른팔: 칼을 늘어뜨림
  add(cone([0.33, 3.45, 0], [0.43, 2.88, -0.03], 0.115, 0.085), 0.06);
  add(cone([0.43, 2.88, -0.03], [0.55, 2.32, 0.1], 0.085, 0.06), 0.06);
  add(ellipsoid([0.57, 2.25, 0.12], [0.07, 0.09, 0.07]), 0.05);
  // 왼팔: 허리 옆으로 조금 벌림
  add(cone([-0.33, 3.45, 0], [-0.5, 2.92, -0.05], 0.115, 0.085), 0.06);
  add(cone([-0.5, 2.92, -0.05], [-0.48, 2.42, 0.08], 0.085, 0.06), 0.06);
  add(ellipsoid([-0.47, 2.35, 0.1], [0.065, 0.085, 0.065]), 0.05);
  // 칼: 손잡이(돌) + 코등이(금) + 긴 칼날(금)
  add(capsule([0.55, 2.42, 0.08], [0.6, 2.12, 0.16], 0.03), 0.01);
  add(segBox([0.6, 2.12, 0.16], [0.62, 2.07, 0.17], 0.11, 0.025, 0.012, [0, 0, 1]), 0.01, 1);
  // 칼날은 SDF 칸(0.028m)보다 얇아 톱니(번개 모양)로 깎였다 → 아래에서 각진 판으로 따로 만든다
  // 슈트 판(r1 심사 1): 허벅지 판·무릎 덮개·허리 갑옷 띠·어깨 판·가슴 판. 날카로운 이음(k 작게)으로 '디자인된 판'
  for (const s of [-1, 1]) {
    add(ellipsoid([s * 0.17, 1.85, 0.08], [0.12, 0.3, 0.08]), 0.01);
    add(roundBox([s * 0.18 - (s < 0 ? 0.02 : 0), 1.3, s < 0 ? 0.2 : 0.1], [0.085, 0.09, 0.05], 0.03), 0.01);
    add(ellipsoid([s * 0.32, 3.47, 0], [0.13, 0.06, 0.12]), 0.01);
  }
  add(torus([0, 2.55, 0], 0.24, 0.035, [0.06, 0, 0]), 0.01);
  add(roundBox([0, 2.5, 0.2], [0.1, 0.06, 0.03], 0.02), 0.01, 1);
  const body = meshParts(parts, { cell, min: [-0.75, -0.05, -0.45], max: [1.5, 4.25, 0.85], chisel: { size: 0.1, depth: 0.01 }, kScale: 0.65 });
  // 포니테일: 정수리 뒤에서 S자로 흘러 허리 아래까지(굵기 0.1 → 끝 0.02, 끝 8%와 묶음 고리 금)
  // O4-01 손질: 포니테일을 크게(뿌리 굵기 0.3, 바람에 옆으로 크게 휘날려 실루엣의 주인공). 끝 10%와 묶음 고리 금
  const tail = taperedTube(
    [
      [0, 4.1, -0.14],
      [0.02, 4.22, -0.4],
      [-0.12, 4.02, -0.72],
      [-0.48, 3.55, -0.86],
      [-0.86, 3.05, -0.74],
      [-1.12, 2.5, -0.5],
      [-1.2, 1.95, -0.26],
      [-1.05, 1.5, -0.06],
      [-0.86, 1.28, 0.06],
    ],
    roundedTaper(0.3, 0.05, 0.03, 0.05),
    { seg: 140, radial: 20, gold: (t) => (t > 0.9 ? 1 : 0), flat: 0.7, twist: 0.6 },
  );
  const tie = new THREE.TorusGeometry(0.19, 0.05, 10, 28);
  tie.deleteAttribute('uv');
  tie.rotateX(0.5);
  tie.translate(0.01, 4.1, -0.2);
  const tieGold = new Float32Array(tie.attributes.position.count).fill(1);
  tie.setAttribute('gold', new THREE.BufferAttribute(tieGold, 1));
  // 칼날: 손잡이 아래에서 바닥 쪽으로 늘어뜨린 곧은 장검(가장자리 깎은 판, 전부 금)
  const a = new THREE.Vector3(0.62, 2.08, 0.17);
  const b = new THREE.Vector3(1.32, 0.2, 0.62);
  const L = a.distanceTo(b);
  const blade = new THREE.CylinderGeometry(0.004, 0.065, L, 4, 1);
  blade.scale(1, 1, 0.28);
  blade.deleteAttribute('uv');
  blade.translate(0, -L / 2, 0);
  const dir = b.clone().sub(a).normalize();
  blade.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir));
  blade.translate(a.x, a.y, a.z);
  const flat = blade.toNonIndexed();
  flat.computeVertexNormals();
  flat.setAttribute('gold', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(1), 1));
  return mergeKit([body, tail, tie, flat]);
}
