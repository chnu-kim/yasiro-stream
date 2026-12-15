// 시안 A(프로토): 결승에서 고른 카드 그림(DOM 복제)과 화면 자리를 결과 화면이 넘겨받는다.
// 개발 모드 StrictMode가 useState 초기화를 두 번 부르므로 꺼내도 지우지 않고, 다음 결승이 덮어쓴다
export interface Handoff {
  node: HTMLElement;
  rect: { left: number; top: number; width: number; height: number };
}
let pending: Handoff | null = null;
export function putHandoff(h: Handoff | null) {
  pending = h;
}
export function peekHandoff(): Handoff | null {
  return pending;
}
