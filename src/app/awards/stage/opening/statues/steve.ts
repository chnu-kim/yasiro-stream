// 마인크래프트 스티브: 복셀 블록 돌 석상. 머리 8·몸 8×12×4·팔다리 4×12×4 칸(게임 비율), 칸마다 색조(머리카락·피부·셔츠·바지·신발),
// 눈 두 칸과 높이 든 곡괭이 머리만 금. 칸 이음매·모서리 깎음은 재질(KIT_VOXEL)이 그린다.
import * as THREE from 'three';
import { mergeKit, voxelMesh } from '../geom';

type C = [number, number, number];

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): C[] => {
  const out: C[] = [];
  for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) out.push([x, y, z]);
  return out;
};

/** 모서리 깨짐(r1 심사 4): 덩어리의 모서리(바깥 면 2개 이상) 칸을 몇 개 빼고, 꼭짓점 칸은 더 자주 뺀다. keep이면 남긴다 */
function chip(cells: C[], seed: number, keep: (c: C) => boolean = () => false): C[] {
  const set = new Set(cells.map((c) => c.join(',')));
  const open = (x: number, y: number, z: number) => !set.has(`${x},${y},${z}`);
  return cells.filter((c) => {
    if (keep(c)) return true;
    const [x, y, z] = c;
    const faces = [open(x + 1, y, z), open(x - 1, y, z), open(x, y + 1, z), open(x, y - 1, z), open(x, y, z + 1), open(x, y, z - 1)].filter(Boolean).length;
    if (faces < 2) return true;
    const h = Math.sin(x * 91.7 + y * 47.3 + z * 13.1 + seed * 5.7) * 24634.6345;
    const r = h - Math.floor(h);
    return r > (faces >= 3 ? 0.4 : 0.14);
  });
}

const RELIEF = { jitter: 0.009, bevel: 0.012 };

/** 곡괭이 그림(16칸, x 오른쪽·y 아래). 자루는 대각선, 머리는 오른쪽 위 호 */
function pickaxeCells(): { cells: C[]; gold: Set<string> } {
  const cells: C[] = [];
  const gold = new Set<string>();
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const handle = x + y === 15 && x >= 1 && x <= 11;
      const r = Math.hypot(x - 3.5, y - 12.5);
      const head = r > 9.2 && r < 11.4 && x >= 3 && y <= 11 && x <= 14 && y >= 1;
      if (handle || head) {
        cells.push([x, 15 - y, 0]);
        if (head && !handle) gold.add(`${x},${15 - y}`);
      }
    }
  return { cells, gold };
}

export function buildSteve(): THREE.BufferGeometry {
  const P = 0.115; // 한 칸(m): 몸 32칸 = 3.7m
  const parts: THREE.BufferGeometry[] = [];
  const place = (geo: THREE.BufferGeometry, pivot: THREE.Vector3, rot: THREE.Euler) => {
    const m = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationFromEuler(rot));
    geo.applyMatrix4(m);
    parts.push(geo);
    return m;
  };
  // 다리(엉덩이 축 y=12칸). 바지 -0.35, 신발(아래 2칸) -0.8
  const legTone = (_x: number, y: number) => (y < -10 ? -0.85 : -0.35);
  for (const [side, rx] of [[-1, 0.12], [1, -0.1]] as const) {
    const g = voxelMesh(chip(box(side < 0 ? -4 : 0, side < 0 ? 0 : 4, -12, 0, -2, 2), side + 3), P, { tone: legTone, relief: RELIEF, toneJitter: 0.7 });
    place(g, new THREE.Vector3(0, 12 * P, 0), new THREE.Euler(rx, 0, 0));
  }
  // 몸: 셔츠 0.1, 허리 아래 줄(바지 윗단) -0.35
  parts.push(voxelMesh(chip(box(-4, 4, 12, 24, -2, 2), 7), P, { tone: (_x, y) => (y < 13 ? -0.35 : 0.1 + ((y * 7 + _x * 3) % 5 === 0 ? -0.15 : 0)), relief: RELIEF, toneJitter: 0.7 }));
  // 왼팔(내림): 소매 위 4칸 셔츠, 나머지 피부
  const armTone = (_x: number, y: number) => (y > -4 ? 0.1 : 0.55);
  place(voxelMesh(chip(box(-4, 0, -12, 0, -2, 2), 11), P, { tone: armTone, relief: RELIEF, toneJitter: 0.7 }), new THREE.Vector3(-4 * P, 24 * P, 0), new THREE.Euler(0.08, 0, -0.08));
  // 오른팔(곡괭이를 높이): 어깨 축에서 위·앞으로
  const armRot = new THREE.Euler(-2.75, 0, 0.22);
  const armM = place(voxelMesh(chip(box(0, 4, -12, 0, -2, 2), 13), P, { tone: armTone, relief: RELIEF, toneJitter: 0.7 }), new THREE.Vector3(4 * P, 24 * P, 0), armRot);
  // 곡괭이: 손(팔 끝) 자리에 자루 아래끝을 맞춘다. 그림 면은 앞(+z)을 본다
  const pick = pickaxeCells();
  const PP = 0.105;
  // 자루 아래끝 칸(1,1) 가운데를 원점에 → 손 위치로. 자루(대각선)가 거의 위를 향하게 45° 돌려 세운다
  const pickGeo = voxelMesh(pick.cells, PP, { gold: (x, y) => (pick.gold.has(`${x},${y}`) ? 1 : 0), tone: () => -0.1, origin: [-1.5 * PP, -1.5 * PP, -0.5 * PP], relief: { jitter: 0.006, bevel: 0.01 }, toneJitter: 0.6 });
  pickGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 4 - 0.3));
  const hand = new THREE.Vector3(2 * P, -10.5 * P, 0).applyMatrix4(armM);
  pickGeo.translate(hand.x, hand.y, hand.z + 0.02);
  parts.push(pickGeo);
  // 머리: 머리카락(위·뒤·옆 윗줄) -1, 피부 0.6, 눈 금, 코 0.2, 입 -0.5
  const headTone = (x: number, y: number, z: number) => {
    const front = z === 3;
    const ly = y - 24;
    if (ly === 7 || z === -4 || (ly === 6 && (!front || x === -4 || x === 3))) return -1;
    if (!front && ly >= 4) return (x === -4 || x === 3) && ly === 5 ? -1 : 0.55;
    if (front && ly === 3 && (x === -1 || x === 0)) return 0.15;
    if (front && ly === 2 && x >= -2 && x <= 1) return -0.6;
    if (front && ly <= 1 && x >= -3 && x <= 2) return -0.2;
    return 0.55;
  };
  const headGold = (x: number, y: number, z: number) => (z === 3 && y - 24 === 4 && (x === -3 || x === -2 || x === 1 || x === 2) ? 1 : 0);
  const head = voxelMesh(chip(box(-4, 4, 24, 32, -4, 4), 17, (c) => headGold(c[0], c[1], c[2]) > 0 || c[2] === 3), P, { tone: headTone, gold: headGold, relief: RELIEF, toneJitter: 0.7 });
  head.applyMatrix4(new THREE.Matrix4().makeRotationY(-0.12));
  parts.push(head);
  return mergeKit(parts);
}
