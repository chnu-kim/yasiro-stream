// 오프닝 안무가 앱(AwardsStage)과 주고받는 약속: 시각표·첫 판 이음 정보·카드 자리 역투영.
import * as THREE from 'three';
import type { OpeningKit, Slot } from './index';
import { FACE_LIFT } from './posters';

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(없으면 이음 없이 페이드) */
  pair: [number, number] | null;
  /** DOM 카드 그림 자리를 이음 시점 카메라 앞 월드 자리로 바꾼 것 */
  cards: [Slot, Slot] | null;
  /** DOM 카드 그림 상자 크기·위쪽 자리(px, 화면 기준). 있으면 날아온 판이 상자 비율·cover 잘림까지 맞추고,
   *  y로 화면 위 가장자리 바로 바깥의 출발 높이를 정한다 */
  boxes?: [{ w: number; h: number; y: number }, { w: number; h: number; y: number }] | null;
  /** DOM 카드 그림 밝기 상한(--lift, 0.75~1). 내려오는 판이 같은 밝기로 그린다 */
  lifts?: (() => [number, number]) | null;
}

export interface Opening {
  id: string;
  /** 첫 판 카드가 나타나는 시각(초) */
  handoffAt: number;
  /** 고를 수 있게 되는 시각 */
  pickableAt: number;
  /** 대진이 아직 안 왔으면 이 시각부터 시계를 늦추며 기다린다(두 판이 날아오기 직전) */
  holdAt: number;
  /** 셰이더 예열에 그릴 시각들 */
  warmTimes: number[];
  /** kit.ready 뒤 한 번 */
  setup(kit: OpeningKit): void;
  /** 입장 동안: 입장 장면 그대로(판 숨김, 무대 값) */
  idle(kit: OpeningKit): void;
  choreograph(t: number, kit: OpeningKit, run: OpeningRun): void;
  /** 이음 시각 카메라(카드 자리 역투영용) */
  handoffCamera(kit: OpeningKit): { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** 92편이 모두 보이는 시각 창(검사용) */
  allPostersWindow: [number, number];
}

/** 카드 그림 자리(px, 화면 기준) → 이음 카메라 앞 D m 평면의 판 자리 */
export function cardSlot(rect: { x: number; y: number; w: number; h: number }, view: { w: number; h: number }, cam: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }, D = 3): Slot {
  const c = new THREE.PerspectiveCamera(cam.fov, view.w / view.h, 0.1, 100);
  c.position.copy(cam.pos);
  c.lookAt(cam.look);
  c.updateMatrixWorld();
  const cx = ((rect.x + rect.w / 2) / view.w) * 2 - 1;
  const cy = -(((rect.y + rect.h / 2) / view.h) * 2 - 1);
  const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const tanX = tanY * c.aspect;
  const p = new THREE.Vector3(cx * tanX * D, cy * tanY * D, -D).applyMatrix4(c.matrixWorld);
  const worldH = (rect.h / view.h) * 2 * D * tanY;
  const worldW = (rect.w / view.h) * 2 * D * tanY;
  // 판 그림 면은 판 폭 s의 0.94배, 높이는 그 4/3배. 카드 그림 상자가 3:4가 아니면 상자 안에 들어가는 쪽으로
  const s = Math.min((worldH * 0.75) / 0.94, worldW / 0.94);
  // 그림 면은 판 중심보다 FACE_LIFT·s만큼 카메라 쪽에 있어, 판 중심을 D 평면에 두면 원근으로 약 0.7% 커진다. 그래서 판을 거둘 때
  // DOM 카드 바깥 가장자리 1~2px이 한 프레임에 꺼졌다(녹화 it6-d match+0.5초: 왼쪽 카드 x448–449, 카드는 450.4부터, 가장자리 열 휘도 48→30).
  // 판을 그만큼 뒤로 물려 그림 면을 D 평면(= DOM 카드 자리)에 둔다
  p.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(c.quaternion), -FACE_LIFT * s);
  return { p, q: c.quaternion.clone(), s };
}
