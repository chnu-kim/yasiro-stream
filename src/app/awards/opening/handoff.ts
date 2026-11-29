// 첫 판 두 장 이음(O4-00 4): DOM 카드 상자 ↔ 카메라 앞 포스터 판 자리, 92편 화면 안 검사
import * as THREE from 'three';
import type { Slot } from '../stage/opening';
import type { CardRect } from './registry';

const tmpCam = new THREE.PerspectiveCamera();
const v = new THREE.Vector3();
const fwd = new THREE.Vector3();

/** 카드 상자를 지금 카메라 앞 dist(m) 평면의 포스터 판 자리로(판 +z가 카메라를 본다). 판 그림 면은 판 폭의 0.94 */
export function cardSlot(camera: THREE.PerspectiveCamera, rect: CardRect, dist: number, out?: Slot): Slot {
  tmpCam.copy(camera);
  tmpCam.updateMatrixWorld();
  tmpCam.updateProjectionMatrix();
  tmpCam.getWorldDirection(fwd);
  v.set(rect.cx * 2 - 1, -(rect.cy * 2 - 1), 0.5).unproject(tmpCam).sub(tmpCam.position).normalize();
  const along = dist / Math.max(1e-3, v.dot(fwd));
  const p = (out?.p ?? new THREE.Vector3()).copy(tmpCam.position).addScaledVector(v, along);
  const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  // 판 바깥(금 테 포함) 높이 = s × 4/3 = 카드 그림 상자 높이. 그림 면은 그 0.94(카드의 어두운 테두리 자리)
  const s = rect.h * visH * 0.75;
  const q = (out?.q ?? new THREE.Quaternion()).copy(tmpCam.quaternion);
  if (out) {
    out.s = s;
    return out;
  }
  return { p, q, s };
}

/** 슬롯 하나가 화면 안(NDC ±1)에 다 드는가, 그리고 짧은 변 픽셀. 92편 '전부' 검사(allInView) */
export function slotOnScreen(camera: THREE.PerspectiveCamera, slot: Slot, heightPx: number): { inView: boolean; shortPx: number } {
  const hw = slot.s * 0.47;
  const hh = (slot.s * 0.47 * 4) / 3;
  let inView = true;
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const) {
    v.set(x, y, 0).applyQuaternion(slot.q).add(slot.p).project(camera);
    if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) inView = false;
    minX = Math.min(minX, v.x);
    maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  const wPx = ((maxX - minX) / 2) * heightPx * camera.aspect;
  const hPx = ((maxY - minY) / 2) * heightPx;
  return { inView, shortPx: Math.min(wPx, hPx) };
}
