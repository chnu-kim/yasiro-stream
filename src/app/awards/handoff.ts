// 결승 이음: 결승에서 고른 카드 그림(주소·밝기·화면 자리)을 결과 화면이 넘겨받는다(MatchScreen → ResultScreen).
// 쓸지는 lib/awards/result usableHandoff가 정한다(우승작 id·넘긴 지 얼마나 됐나).
// 그림은 카드에 이미 그려진 <img>를 복제해 넘긴다: 같은 주소로 새 <img>를 만들면 현장 사진이 디코딩되는 동안 몇 프레임 비었다(로컬 녹화).
// 개발 모드 StrictMode가 useState 초기화를 두 번 부르므로 꺼내도 지우지 않고, 다음 결승이 덮어쓴다
import { usableHandoff, type Handoff } from '@/lib/awards/result';

let pending: { handoff: Handoff; img: HTMLImageElement } | null = null;

export function putHandoff(h: { handoff: Handoff; img: HTMLImageElement } | null): void {
  pending = h;
}

/** 이 우승작에 쓸 수 있는 넘겨받은 그림(없거나 오래됐으면 null) */
export function peekHandoff(winnerId: string): { handoff: Handoff; img: HTMLImageElement } | null {
  return pending !== null && usableHandoff(pending.handoff, winnerId, performance.now()) !== null ? pending : null;
}
