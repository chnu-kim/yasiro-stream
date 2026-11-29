// 스펠렁키 2 주인공(아나): 아치형 돌 비석에 두께 있는 부조로 새긴 탐험가(챙 넓은 모자, 큰 머리, 한 손 횃불, 한 손 채찍).
// 인물 윤곽(옆면·깎은 모서리)이 금 테, 횃불 불꽃·채찍·모자 띠는 금. 비석에는 안쪽으로 금 테두리 한 줄.
import * as THREE from 'three';
import { ensureIndexed, mergeKit, roundedTaper, taperedTube } from '../geom';

type P = [number, number];

/** 압출 + 금: 옆면(그룹 1, 깎은 모서리 포함) = sideGold, 앞뒤 면 = capGold */
function extrude(shape: THREE.Shape, depth: number, z: number, capGold: number, sideGold: number, bevel = 0.05): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 28 });
  geo.translate(0, 0, z);
  const g = new Float32Array(geo.attributes.position.count);
  for (const grp of geo.groups) g.fill(grp.materialIndex === 0 ? capGold : sideGold, grp.start, grp.start + grp.count);
  geo.setAttribute('gold', new THREE.BufferAttribute(g, 1));
  geo.deleteAttribute('uv');
  geo.clearGroups();
  return ensureIndexed(geo);
}

const poly = (pts: P[]) => {
  const s = new THREE.Shape();
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  return s;
};

const circle = (cx: number, cy: number, r: number) => {
  const s = new THREE.Shape();
  s.absarc(cx, cy, r, 0, Math.PI * 2, false);
  return s;
};

/** 아치 비석 윤곽 */
function arch(w: number, h: number, inset = 0): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2 - inset;
  const r = hw;
  s.moveTo(-hw, inset);
  s.lineTo(hw, inset);
  s.lineTo(hw, h - r - inset * 0.2);
  s.absarc(0, h - r - inset * 0.2, r, 0, Math.PI, false);
  s.lineTo(-hw, inset);
  return s;
}

export function buildSpelunky(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const W = 2.7;
  const H = 4.3;
  // 비석: 돌 판(뒤로 0.4) + 안쪽 금 테두리(테 모양 = 바깥 아치 - 안쪽 아치)
  parts.push(extrude(arch(W, H), 0.36, -0.42, 0, 0, 0.06));
  const frame = arch(W, H, 0.12);
  frame.holes.push(arch(W, H, 0.2) as unknown as THREE.Path);
  parts.push(extrude(frame, 0.03, -0.02, 0, 0, 0.015));
  // 인물(부조): 바탕 위로 두께 0.2~0.3. 옆면 금(금 테)
  const Z = 0.0;
  const body = poly([
    [-0.36, 1.98], [0.36, 1.98], [0.42, 1.6], [0.44, 1.0], [0.36, 0.92], [0.36, 0.42], [0.48, 0.36], [0.5, 0.22], [0.08, 0.22], [0.06, 0.88],
    [-0.06, 0.88], [-0.08, 0.22], [-0.5, 0.22], [-0.48, 0.36], [-0.36, 0.42], [-0.36, 0.92], [-0.44, 1.0], [-0.42, 1.6],
  ]);
  // r3: 부조 깊이 3배(r2: 평평한 판 위 도형 = 2D 스티커, 심사 3). 경사(bevel)를 크게 해 옆 빛에 그림자가 진다
  parts.push(extrude(body, 0.42, Z, 0, 0, 0.1));
  // 큰 머리(얼굴 디테일 없음, 가운데가 조금 부푼 원판)
  parts.push(extrude(circle(0, 2.45, 0.56), 0.5, Z, 0, 0, 0.16));
  // 모자: 챙(넓은 납작 타원) + 머리통(사다리꼴), 모자 띠 금
  const brim = new THREE.Shape();
  brim.absellipse(0, 2.86, 0.98, 0.075, 0, Math.PI * 2, false, 0);
  // 챙은 얇게, 끝(옆면·깎은 모서리)만 금(두꺼운 금 소시지로 읽혔다)
  parts.push(extrude(brim, 0.3, Z + 0.36, 0, 1, 0.035));
  parts.push(extrude(poly([[-0.48, 2.9], [0.48, 2.9], [0.4, 3.32], [0.16, 3.42], [-0.16, 3.42], [-0.4, 3.32]]), 0.48, Z + 0.1, 0, 0, 0.1));
  parts.push(extrude(poly([[-0.47, 2.93], [0.47, 2.93], [0.44, 3.06], [-0.44, 3.06]]), 0.06, Z + 0.62, 0, 0, 0.02));
  // 목도리 끝(바람에 날림, 왼쪽으로)
  parts.push(extrude(poly([[-0.2, 1.98], [-0.42, 2.0], [-0.86, 1.86], [-1.0, 1.66], [-0.78, 1.72], [-0.5, 1.8], [-0.2, 1.86]]), 0.22, Z + 0.12, 0, 0, 0.06));
  // 왼팔: 횃불을 높이 + 횃대(돌) + 불꽃(금)
  parts.push(extrude(poly([[-0.34, 1.78], [-0.42, 1.62], [-0.78, 1.98], [-0.86, 2.16], [-0.7, 2.2], [-0.62, 2.06]]), 0.34, Z + 0.22, 0, 0, 0.08));
  parts.push(extrude(poly([[-0.86, 1.8], [-0.78, 1.8], [-0.86, 2.62], [-0.96, 2.62]]), 0.26, Z + 0.3, 0, 0, 0.05));
  const flame = new THREE.Shape();
  flame.moveTo(-0.91, 2.6);
  flame.bezierCurveTo(-0.62, 2.68, -0.68, 2.98, -0.86, 3.32);
  flame.bezierCurveTo(-0.9, 3.12, -1.02, 3.1, -1.0, 2.96);
  flame.bezierCurveTo(-1.12, 2.86, -1.1, 2.66, -0.91, 2.6);
  parts.push(extrude(flame, 0.26, Z + 0.32, 1, 1, 0.06));
  // 오른팔: 채찍을 휘두름 + 채찍(금 관, 부조 면에서 S자로)
  parts.push(extrude(poly([[0.34, 1.8], [0.42, 1.6], [0.86, 1.5], [0.94, 1.6], [0.86, 1.68]]), 0.34, Z + 0.22, 0, 0, 0.08));
  const whip = taperedTube(
    [
      [0.92, 1.6, 0.62],
      [1.1, 1.9, 0.66],
      [1.07, 2.35, 0.7],
      [0.8, 2.62, 0.7],
      [0.6, 2.45, 0.68],
      [0.78, 2.2, 0.64],
    ],
    roundedTaper(0.06, 0.018, 0.04, 0.04),
    // 채찍은 전부 금(r2: 무광 돌 관에 주황 림이 묻어 '주황 튜브'로 읽혔다)
    { seg: 80, radial: 12, gold: (t) => (t > 0.72 ? 1 : 0) },
  );
  parts.push(whip);
  // 받침 단(비석 아래 금 띠 있는 돌 턱)
  const plinth = new THREE.BoxGeometry(W + 0.3, 0.22, 1.3);
  plinth.translate(0, 0.11 - 0.2, 0.15);
  plinth.deleteAttribute('uv');
  plinth.setAttribute('gold', new THREE.BufferAttribute(new Float32Array(plinth.attributes.position.count).fill(0), 1));
  parts.push(plinth);
  const out = mergeKit(parts);
  out.translate(0, 0.2, 0);
  return out;
}
