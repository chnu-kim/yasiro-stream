// 스텔라 블레이드 이브: 몸에 붙는 슈트의 가는 몸, 높이 묶은 긴 포니테일(S자로 흘러 허리 아래까지), 한 손에 늘어뜨린 긴 칼.
// 금: 칼날·코등이, 머리 묶음 고리, 포니테일 끝, 목깃. 얼굴은 깎지 않는다.
import * as THREE from 'three';
import { mergeKit, roundedTaper, taperedTube } from '../geom';
import { capsule, cone, ellipsoid, meshParts, segBox, sphere, torus, type Part } from '../sdf';

export function buildEve(cell = 0.03): THREE.BufferGeometry {
  const parts: Part[] = [];
  const add = (d: Part['d'], k = 0.05, gold: Part['gold'] = 0) => parts.push({ d, k, gold });
  // 다리(콘트라포스토: 왼무릎 살짝 앞으로)
  add(cone([0.16, 2.32, 0], [0.2, 1.28, 0.02], 0.16, 0.1), 0);
  add(cone([0.2, 1.28, 0.02], [0.23, 0.22, -0.04], 0.1, 0.065), 0.04);
  add(cone([-0.16, 2.32, 0], [-0.14, 1.3, 0.12], 0.16, 0.1), 0.05);
  add(cone([-0.14, 1.3, 0.12], [-0.2, 0.22, 0.02], 0.1, 0.065), 0.04);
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
  add(cone([0.33, 3.45, 0], [0.43, 2.88, -0.03], 0.08, 0.06), 0.04);
  add(cone([0.43, 2.88, -0.03], [0.55, 2.32, 0.1], 0.06, 0.045), 0.03);
  add(sphere([0.57, 2.24, 0.12], 0.06), 0.03);
  // 왼팔: 허리 옆으로 조금 벌림
  add(cone([-0.33, 3.45, 0], [-0.5, 2.92, -0.05], 0.08, 0.06), 0.04);
  add(cone([-0.5, 2.92, -0.05], [-0.48, 2.42, 0.08], 0.06, 0.045), 0.03);
  add(sphere([-0.47, 2.34, 0.1], 0.055), 0.03);
  // 칼: 손잡이(돌) + 코등이(금) + 긴 칼날(금)
  add(capsule([0.55, 2.42, 0.08], [0.6, 2.12, 0.16], 0.03), 0.01);
  add(segBox([0.6, 2.12, 0.16], [0.62, 2.07, 0.17], 0.11, 0.025, 0.012, [0, 0, 1]), 0.01, 1);
  add(segBox([0.62, 2.08, 0.17], [1.25, 0.36, 0.58], 0.075, 0.016, 0.008, [0.3, 0.2, 1], 0.1), 0.005, 1);
  const body = meshParts(parts, { cell, min: [-0.75, -0.05, -0.45], max: [1.35, 4.25, 0.7] });
  // 포니테일: 정수리 뒤에서 S자로 흘러 허리 아래까지(굵기 0.1 → 끝 0.02, 끝 8%와 묶음 고리 금)
  const tail = taperedTube(
    [
      [0, 4.08, -0.12],
      [0.05, 4.12, -0.32],
      [0.1, 3.7, -0.48],
      [-0.12, 3.1, -0.46],
      [-0.32, 2.6, -0.38],
      [-0.4, 2.15, -0.22],
      [-0.36, 1.85, -0.1],
    ],
    roundedTaper(0.1, 0.022, 0.03, 0.03),
    { seg: 90, radial: 14, gold: (t) => (t > 0.92 ? 1 : 0), flat: 0.7 },
  );
  const tie = new THREE.TorusGeometry(0.105, 0.03, 8, 20);
  tie.deleteAttribute('uv');
  tie.rotateX(0.5);
  tie.translate(0.01, 4.1, -0.2);
  const tieGold = new Float32Array(tie.attributes.position.count).fill(1);
  tie.setAttribute('gold', new THREE.BufferAttribute(tieGold, 1));
  return mergeKit([body, tail, tie]);
}
