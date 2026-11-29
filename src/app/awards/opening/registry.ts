// 오프닝(시작하기 → 첫 판) 등록부. 후보 안무마다 파일 하나(opening/O4-xx.ts)이고, 무대(AwardsStage)와 실험 페이지(lab)가 같은 안무를 쓴다.
// 안무는 오프닝 키트(stage/opening) 위에서 choreograph(t)로 매 프레임 석상 림·포스터·카메라를 정한다.
// 이음: 첫 판 두 편(pair)의 포스터가 handoffAt에 대결 카드 자리(cards: 카드 사각형을 그 시각 카메라 앞 평면으로 역투영한 Slot)에 닿고,
// 그때 DOM 카드가 겹쳐 나타나며 캔버스는 물러난다.
import * as THREE from 'three';
import type { CameraPath, OpeningKit, Slot, StatueId, StatuePlacement } from '../stage/opening';
import { O4_07 } from './O4-07';

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(오프닝 포스터 목록 기준). 대진이 아직 안 왔으면 null */
  pair: [number, number] | null;
  /** DOM 카드 자리(월드). 대결 화면이 아직 안 그려졌으면 null */
  cards: [Slot, Slot] | null;
  /** 시작하기를 누른 순간의 무대 카메라(입장 대기 자리) */
  from: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  portrait: boolean;
}

export interface Opening {
  id: string;
  /** 이음 시각(초). 이때 DOM 카드가 나타난다 */
  handoffAt: number;
  /** 키트가 준비되지 않았으면 이 시각에서 시계를 늦춰 기다린다(석상·포스터가 처음 필요해지기 직전) */
  needKitAt: number;
  /** 대진(pair·cards)이 없으면 이 시각부터 시계를 늦춰 기다린다 */
  needPairAt: number;
  /** 대진이 정해지면 포스터 자리를 다시 짜도 되는 마지막 시각(포스터가 보이기 전) */
  pairLockAt: number;
  placement?(portrait: boolean): Partial<Record<StatueId, StatuePlacement>>;
  /** 입장 동안(오프닝 전) 키트를 숨겨 입장 장면을 그대로 둔다 */
  dormant(kit: OpeningKit): void;
  choreograph(t: number, kit: OpeningKit, run: OpeningRun): void;
  /** 이 안무의 카메라 경로(이음 자리 계산에 쓴다). choreograph가 한 번 돈 뒤에 있다 */
  path(kit: OpeningKit, run: OpeningRun): CameraPath;
}

export const OPENINGS: Record<string, Opening> = { 'O4-07': O4_07 };
export const DEFAULT_OPENING = 'O4-07';

/** 카드 사각형(px, 뷰포트 기준) → 이음 시각 카메라 앞 dist(m) 평면의 Slot. 판 그림 면은 판 폭의 0.94라 그만큼 키운다 */
export function cardSlots(
  path: CameraPath,
  at: number,
  rects: readonly [{ x: number; y: number; width: number; height: number }, { x: number; y: number; width: number; height: number }],
  view: { width: number; height: number },
  fovScale: number,
  dist = 3,
): [Slot, Slot] {
  const smp = path.sample(at);
  const cam = new THREE.PerspectiveCamera(smp.fov * fovScale, view.width / view.height, 0.1, 100);
  cam.position.copy(smp.pos);
  cam.lookAt(smp.look);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const make = (r: { x: number; y: number; width: number; height: number }): Slot => {
    const cx = ((r.x + r.width / 2) / view.width) * 2 - 1;
    const cy = -(((r.y + r.height / 2) / view.height) * 2 - 1);
    // 카메라 공간에서 깊이 dist인 점
    const p = new THREE.Vector3(cx * tanH * cam.aspect * dist, cy * tanH * dist, -dist).applyMatrix4(cam.matrixWorld);
    const worldH = (r.height / view.height) * 2 * tanH * dist;
    return { p, q: cam.quaternion.clone(), s: (worldH * 0.75) / 0.94 };
  };
  return [make(rects[0]), make(rects[1])];
}
