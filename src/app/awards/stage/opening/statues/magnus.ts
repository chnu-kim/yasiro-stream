// 이터널 리턴 매그너스: 근육질 남성이 큰 오토바이에 올라 앞으로 기울어 손잡이를 쥔다(옆모습이 읽히게 3/4로 세운다).
// 실제 크기(사람 1.85m)로 깎고 SCALE배. 금: 바퀴 테, 배기관, 전조등, 손잡이 끝, 앞 포크. 얼굴은 깎지 않는다.
import * as THREE from 'three';
import { capsule, cone, cylinder, ellipsoid, meshParts, roundBox, sphere, torus, type Part } from '../sdf';

const SCALE = 2.15;

export function buildMagnus(cell = 0.034): THREE.BufferGeometry {
  const s = SCALE;
  const parts: Part[] = [];
  type V = [number, number, number];
  const S = (v: V): V => [v[0] * s, v[1] * s, v[2] * s];
  const add = (d: Part['d'], k = 0.03, gold: Part['gold'] = 0) => parts.push({ d, k: k * s, gold });
  // 바퀴: 타이어(돌) + 바퀴 원판 + 금 테
  for (const wx of [-0.74, 0.74]) {
    add(torus(S([wx, 0.34, 0]), 0.27 * s, 0.075 * s, [Math.PI / 2, 0, 0]), 0);
    add(cylinder(S([wx, 0.34, 0]), 0.22 * s, 0.035 * s, 0.01 * s, [Math.PI / 2, 0, 0]), 0.005);
    add(torus(S([wx, 0.34, 0]), 0.21 * s, 0.03 * s, [Math.PI / 2, 0, 0]), 0.004, 1);
    add(cylinder(S([wx, 0.34, 0]), 0.07 * s, 0.075 * s, 0.015 * s, [Math.PI / 2, 0, 0]), 0.01, 1);
  }
  // 차체: 엔진·연료탱크·안장·뒤 펜더·스윙암·앞 포크
  add(roundBox(S([-0.02, 0.42, 0]), S([0.27, 0.17, 0.15]), 0.06 * s), 0.02);
  add(ellipsoid(S([0.14, 0.74, 0]), S([0.34, 0.14, 0.16])), 0.04, (_x: number, y: number) => (y > 0.84 * s ? 1 : 0));
  add(roundBox(S([-0.36, 0.7, 0]), S([0.28, 0.055, 0.14]), 0.04 * s, [0, 0, 0.08]), 0.03);
  add(cone(S([-0.55, 0.72, 0]), S([-0.95, 0.6, 0]), 0.12 * s, 0.07 * s), 0.03);
  add(capsule(S([-0.1, 0.36, 0.08]), S([-0.74, 0.34, 0.08]), 0.035 * s), 0.02);
  add(capsule(S([-0.1, 0.36, -0.08]), S([-0.74, 0.34, -0.08]), 0.035 * s), 0.02);
  for (const z of [0.09, -0.09]) add(capsule(S([0.47, 0.92, z]), S([0.74, 0.34, z]), 0.032 * s), 0.01, 1);
  // 배기관 둘(금), 전조등(금), 손잡이(끝 금)
  add(capsule(S([-0.05, 0.28, 0.16]), S([-0.95, 0.42, 0.19]), 0.042 * s), 0.02, 1);
  add(capsule(S([-0.05, 0.36, 0.17]), S([-0.92, 0.52, 0.2]), 0.036 * s), 0.02, 1);
  add(sphere(S([0.6, 0.86, 0]), 0.085 * s), 0.02, (x: number) => (x > 0.63 * s ? 1 : 0));
  add(capsule(S([0.5, 1.0, -0.3]), S([0.5, 1.0, 0.3]), 0.022 * s), 0.01, (_x: number, _y: number, z: number) => (Math.abs(z) > 0.22 * s ? 1 : 0));
  // 기수: 앞으로 기운 넓은 상체, 큰 팔, 굽힌 다리
  add(ellipsoid(S([-0.28, 0.88, 0]), S([0.17, 0.14, 0.2])), 0.04);
  add(cone(S([-0.26, 0.92, 0]), S([-0.02, 1.32, 0]), 0.19 * s, 0.22 * s), 0.06);
  add(ellipsoid(S([0.0, 1.4, 0]), S([0.17, 0.13, 0.3])), 0.06);
  add(ellipsoid(S([0.04, 1.27, 0]), S([0.15, 0.16, 0.22])), 0.06);
  add(capsule(S([0.04, 1.47, 0]), S([0.09, 1.56, 0]), 0.07 * s), 0.03);
  add(sphere(S([0.12, 1.66, 0]), 0.105 * s), 0.03);
  add(ellipsoid(S([0.09, 1.71, 0]), S([0.11, 0.08, 0.11])), 0.02);
  for (const z of [-1, 1]) {
    const zz = z * 0.27;
    add(sphere(S([0.0, 1.42, zz]), 0.1 * s), 0.04);
    add(cone(S([0.02, 1.4, zz]), S([0.24, 1.14, zz * 1.18]), 0.085 * s, 0.07 * s), 0.03);
    add(sphere(S([0.1, 1.3, zz * 1.1]), 0.075 * s), 0.03);
    add(cone(S([0.24, 1.14, zz * 1.18]), S([0.48, 1.0, zz * 1.06]), 0.068 * s, 0.05 * s), 0.02);
    add(sphere(S([0.5, 1.0, zz * 1.04]), 0.05 * s), 0.015);
    const lz = z * 0.13;
    add(cone(S([-0.28, 0.86, lz]), S([0.06, 0.74, lz * 1.7]), 0.1 * s, 0.075 * s), 0.03);
    add(cone(S([0.06, 0.74, lz * 1.7]), S([-0.04, 0.36, lz * 1.7]), 0.075 * s, 0.05 * s), 0.02);
    add(capsule(S([-0.06, 0.3, lz * 1.7]), S([0.1, 0.28, lz * 1.7]), 0.05 * s), 0.02);
  }
  return meshParts(parts, { cell, min: S([-1.12, -0.02, -0.42]), max: S([1.1, 1.85, 0.42]) });
}
