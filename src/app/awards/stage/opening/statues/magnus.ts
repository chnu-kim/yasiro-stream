// 이터널 리턴 매그너스: 근육질 남성이 큰 오토바이에 올라 앞으로 기울어 손잡이를 쥔다(옆모습이 읽히게 3/4로 세운다).
// 실제 크기(사람 1.85m)로 깎고 SCALE배. 금: 바퀴 테, 배기관, 전조등, 손잡이 끝, 앞 포크. 얼굴은 깎지 않는다.
import * as THREE from 'three';
import { capsule, cone, cylinder, ellipsoid, meshParts, roundBox, sphere, tire, torus, type Part } from '../sdf';

const SCALE = 2.15;

export function buildMagnus(cell = 0.034): THREE.BufferGeometry {
  const s = SCALE;
  const parts: Part[] = [];
  type V = [number, number, number];
  const S = (v: V): V => [v[0] * s, v[1] * s, v[2] * s];
  const add = (d: Part['d'], k = 0.03, gold: Part['gold'] = 0) => parts.push({ d, k: k * s, gold });
  // 바퀴: 타이어(돌) + 바퀴 원판 + 금 테
  // 굵은 타이어(r1: 얇은 바퀴가 자전거로 읽혔다) + 깊은 휠 + 금 테
  for (const wx of [-0.78, 0.78]) {
    add(tire(S([wx, 0.4, 0]), 0.27 * s, 0.1 * s, 0.13 * s, 0.045 * s, [Math.PI / 2, 0, 0], 28, 0.016 * s), 0);
    add(cylinder(S([wx, 0.4, 0]), 0.2 * s, 0.085 * s, 0.02 * s, [Math.PI / 2, 0, 0]), 0.01);
    add(torus(S([wx, 0.4, 0]), 0.19 * s, 0.028 * s, [Math.PI / 2, 0, 0]), 0.004, (_x: number, _y: number, z: number) => (Math.abs(z) > 0.07 * s ? 1 : 0));
    add(cylinder(S([wx, 0.4, 0]), 0.075 * s, 0.11 * s, 0.015 * s, [Math.PI / 2, 0, 0]), 0.01);
  }
  // 차체: 엔진·연료탱크·안장·뒤 펜더·스윙암·앞 포크
  // 큰 엔진 블록(V자 실린더 둘 + 냉각 핀) · 부푼 연료탱크(위 금 줄)
  add(roundBox(S([-0.02, 0.46, 0]), S([0.3, 0.2, 0.2]), 0.06 * s), 0.02);
  for (const [ax, rot] of [[-0.14, 0.45], [0.14, -0.45]] as const) {
    add(cylinder(S([ax, 0.66, 0]), 0.11 * s, 0.13 * s, 0.03 * s, [0, 0, rot]), 0.02);
    for (let f = 0; f < 3; f++) add(cylinder(S([ax + Math.sin(-rot) * (0.04 + f * 0.05), 0.62 + Math.cos(rot) * (0.04 + f * 0.05), 0]), 0.135 * s, 0.012 * s, 0.004 * s, [0, 0, rot]), 0.005);
  }
  add(ellipsoid(S([0.16, 0.82, 0]), S([0.4, 0.19, 0.23])), 0.04, (_x: number, y: number, z: number) => (y > 0.97 * s && Math.abs(z) < 0.05 * s ? 1 : 0));
  add(roundBox(S([-0.36, 0.7, 0]), S([0.28, 0.055, 0.14]), 0.04 * s, [0, 0, 0.08]), 0.03);
  add(cone(S([-0.55, 0.72, 0]), S([-0.95, 0.6, 0]), 0.12 * s, 0.07 * s), 0.03);
  add(capsule(S([-0.1, 0.36, 0.08]), S([-0.78, 0.4, 0.1]), 0.035 * s), 0.02);
  add(capsule(S([-0.1, 0.36, -0.08]), S([-0.78, 0.4, -0.1]), 0.035 * s), 0.02);
  for (const z of [0.09, -0.09]) add(capsule(S([0.47, 0.92, z]), S([0.78, 0.4, z * 1.3]), 0.034 * s), 0.01, (_x: number, y: number) => (y < 0.5 * s ? 1 : 0));
  // 배기관 둘(금), 전조등(금), 손잡이(끝 금)
  add(capsule(S([-0.05, 0.28, 0.16]), S([-0.95, 0.42, 0.19]), 0.042 * s), 0.02, 1);
  add(capsule(S([-0.05, 0.36, 0.17]), S([-0.92, 0.52, 0.2]), 0.036 * s), 0.02, 1);
  add(sphere(S([0.6, 0.86, 0]), 0.085 * s), 0.02, (x: number) => (x > 0.63 * s ? 1 : 0));
  add(capsule(S([0.5, 1.0, -0.3]), S([0.5, 1.0, 0.3]), 0.022 * s), 0.01, (_x: number, _y: number, z: number) => (Math.abs(z) > 0.22 * s ? 1 : 0));
  // 기수: 앞으로 기운 넓은 상체, 큰 팔, 굽힌 다리
  add(ellipsoid(S([-0.28, 0.88, 0]), S([0.17, 0.14, 0.2])), 0.04);
  add(cone(S([-0.26, 0.92, 0]), S([-0.02, 1.32, 0]), 0.23 * s, 0.29 * s), 0.06);
  add(ellipsoid(S([0.0, 1.42, 0]), S([0.22, 0.17, 0.38])), 0.06);
  add(ellipsoid(S([0.06, 1.27, 0]), S([0.2, 0.2, 0.28])), 0.06);
  // 가죽 재킷 깃·허리띠(금 버클)·어깨 판
  add(torus(S([0.07, 1.52, 0]), 0.12 * s, 0.035 * s, [0, 0, -0.5]), 0.01);
  add(torus(S([-0.24, 0.95, 0]), 0.2 * s, 0.03 * s, [0, 0, -0.5]), 0.01);
  add(roundBox(S([-0.07, 0.86, 0]), S([0.03, 0.05, 0.06]), 0.01 * s, [0, 0, -0.5]), 0.005, 1);
  add(capsule(S([0.04, 1.47, 0]), S([0.09, 1.56, 0]), 0.07 * s), 0.03);
  add(sphere(S([0.12, 1.66, 0]), 0.105 * s), 0.03);
  add(ellipsoid(S([0.09, 1.71, 0]), S([0.11, 0.08, 0.11])), 0.02);
  for (const z of [-1, 1]) {
    const zz = z * 0.27;
    add(sphere(S([0.0, 1.43, zz * 1.15]), 0.14 * s), 0.04);
    add(ellipsoid(S([0.0, 1.5, zz * 1.2]), S([0.14, 0.06, 0.12])), 0.01);
    add(cone(S([0.02, 1.4, zz * 1.15]), S([0.24, 1.14, zz * 1.22]), 0.11 * s, 0.09 * s), 0.03);
    add(sphere(S([0.1, 1.3, zz * 1.18]), 0.1 * s), 0.03);
    add(cone(S([0.24, 1.14, zz * 1.22]), S([0.48, 1.0, zz * 1.06]), 0.09 * s, 0.06 * s), 0.02);
    add(sphere(S([0.5, 1.0, zz * 1.04]), 0.05 * s), 0.015);
    const lz = z * 0.13;
    add(cone(S([-0.28, 0.86, lz]), S([0.06, 0.74, lz * 1.7]), 0.1 * s, 0.075 * s), 0.03);
    add(cone(S([0.06, 0.74, lz * 1.7]), S([-0.04, 0.36, lz * 1.7]), 0.075 * s, 0.05 * s), 0.02);
    add(capsule(S([-0.06, 0.3, lz * 1.7]), S([0.1, 0.28, lz * 1.7]), 0.05 * s), 0.02);
  }
  return meshParts(parts, { cell, min: S([-1.25, -0.02, -0.5]), max: S([1.2, 1.85, 0.5]), chisel: { size: 0.13 * 1.2, depth: 0.013 * 1.2 }, kScale: 0.6 });
}
