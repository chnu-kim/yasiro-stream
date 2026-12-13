import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

// 결승 판이 떠 있는 동안 결과 무대 준비를 미리 시작한다(고른 뒤 결과까지 검은 시간을 줄이려고).
// 결과 무대(stage/createStage)는 AwardsStage가 결과 화면에 들어올 때 동적 import한다. 그 코드(three 포함)를 먼저 불러 두고,
// 우승작이 될 두 결승 후보의 무대 그림을 브라우저 캐시에 받아 둔다. 같은 주소라 무대의 텍스처 로드가 캐시를 쓴다.
// 렌더러·셰이더는 만들지 않는다(우승작이 정해지기 전엔 장면이 없다).
export function prewarmResultStage(finalists: readonly AwardEntry[]): () => void {
  // 실측 전후 비교용, 머지 전 제거: localStorage 'yasiro-awards-proto-nowarm' = '1'이면 미리 준비하지 않는다
  try {
    if (window.localStorage.getItem('yasiro-awards-proto-nowarm') === '1') return () => {};
  } catch {
    // 저장소 접근이 막혀도 미리 준비는 계속한다
  }
  import('./stage/createStage').catch(() => {});
  const imgs = finalists.flatMap((e) => {
    const it = orbitItems([e], 1)[0];
    if (it === undefined) return [];
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = stageTextureUrl(it.url);
    return [img];
  });
  // 참조를 판이 끝날 때까지 들고 있는다
  return () => void imgs.length;
}
