// 설정 화면 "후보들의 궤도": 트로피 둘레를 도는 그림을 고른다. 그림이 있는 후보만(포스터 먼저, 모자라면 현장 사진),
// 목록 전체에서 고르게 띄엄띄엄 뽑아(최신 게임만 몰리지 않게) 같은 간격의 각도를 준다. 결정적이다(같은 입력 → 같은 출력).
import { isChzzkPosterUrl } from "../games/schema.ts";
import { stillMedia } from "./media.ts";
import type { AwardEntry } from "./types.ts";

export interface OrbitItem {
  id: string;
  url: string;
  /** 궤도 위 출발 각도(도). 0 = 정면. 반 칸 비켜 놓아 멈춘 고리(동작 줄이기)에서 정면 한가운데(트로피 앞)가 비어 있다 */
  angle: number;
}

type OrbitSource = Pick<AwardEntry, "id" | "posterUrl" | "vods" | "name" | "originalTitle">;

export function orbitItems(entries: readonly OrbitSource[], max: number): OrbitItem[] {
  const posters: { id: string; url: string }[] = [];
  const photos: { id: string; url: string }[] = [];
  for (const e of entries) {
    const m = stillMedia(e);
    if (m.kind === "poster") posters.push({ id: e.id, url: m.url });
    else if (m.kind === "photo") photos.push({ id: e.id, url: m.url });
  }
  const pool = posters.length >= max ? posters : [...posters, ...photos];
  const n = Math.max(0, Math.min(max, pool.length));
  return Array.from({ length: n }, (_, i) => ({ ...pool[Math.floor((i * pool.length) / n)], angle: (360 * (i + 0.5)) / n }));
}

/** 3D 무대(WebGL)에서 텍스처로 읽을 주소. 치지직 포스터는 CORS 헤더가 없어 같은 출처 중계(/api/awards/poster)를 거치고,
 *  Steam 캡슐·유튜브 썸네일은 CORS가 열려 있어 그대로 쓴다 */
export function stageTextureUrl(url: string): string {
  // v: 중계 응답 판(브라우저 하루 캐시를 넘기려고 응답이 바뀌면 올린다. 2 = WebP 변환, 2026-11-27). 서버는 u만 읽는다
  return isChzzkPosterUrl(url) ? `/api/awards/poster?u=${encodeURIComponent(url)}&v=2` : url;
}

/** 현장 사진 둘레를 더 자르는 비율(한쪽). 유튜브 썸네일은 16:9 안쪽 위아래에 흰·회색 테두리 줄이 있다(결과 3차 심사 1).
 *  좌우는 테두리 줄이 없어 조금만 자른다(6%이면 박힌 제목 글자가 양 끝에서 잘렸다, 결과 3차 심사 2의 2) */
export const PHOTO_TRIM = { x: 0.025, y: 0.06 } as const;
/** 자른 뒤 사진 창의 가로:세로(16:9보다 조금 넓다). 결과 무대의 사진 액자·칸이 이 비율이다 */
export const PHOTO_ASPECT = ((16 / 9) * (1 - 2 * PHOTO_TRIM.x)) / (1 - 2 * PHOTO_TRIM.y);

/** 현장 사진(유튜브 썸네일)의 창: 4:3 hqdefault는 위아래 검은 띠를 빼고, 넓은 그림은 양옆을 잘라 가운데 16:9를 고른 뒤
 *  둘레를 trim(좌우 x, 위아래 y)씩 더 잘라 낸다. trim이 같으면 16:9, 기본값이면 PHOTO_ASPECT */
export function photoWindow(width: number, height: number, trim: { x: number; y: number } = PHOTO_TRIM): { repeatX: number; repeatY: number; offsetX: number; offsetY: number } {
  const aspect = width / height;
  const known = aspect > 0 && Number.isFinite(aspect);
  const cx = known && aspect > 16 / 9 ? (16 / 9) / aspect : 1;
  const cy = known && aspect < 16 / 9 ? aspect / (16 / 9) : 1;
  return {
    repeatX: cx * (1 - 2 * trim.x),
    repeatY: cy * (1 - 2 * trim.y),
    offsetX: (1 - cx) / 2 + cx * trim.x,
    offsetY: (1 - cy) / 2 + cy * trim.y,
  };
}

/** 현장 사진을 PHOTO_ASPECT 액자(overflow: hidden)에 <img>로 넣을 때 그림 상자(액자 기준 %, 소수 둘째 자리).
 *  photoWindow의 창이 액자를 꼭 채우도록 그림을 키우고 옮긴다(위아래 검은 띠·테두리 줄이 액자 밖으로 나간다).
 *  크기를 모르면(읽기 전) hqdefault 480×360으로 본다 */
export function photoImageBox(width = 480, height = 360, trim: { x: number; y: number } = PHOTO_TRIM): { width: number; height: number; left: number; top: number } {
  const w = photoWindow(width, height, trim);
  const pct = (v: number) => Math.round(v * 10000) / 100 + 0; // + 0: -0을 0으로
  return { width: pct(1 / w.repeatX), height: pct(1 / w.repeatY), left: pct(-w.offsetX / w.repeatX), top: pct(-w.offsetY / w.repeatY) };
}

/** 그림을 targetAspect(가로/세로) 칸에 object-fit: cover로 채우는 텍스처 repeat·offset(UV 0~1). 넘치는 쪽을 가운데 기준으로 자른다 */
export function coverCrop(width: number, height: number, targetAspect: number): { repeatX: number; repeatY: number; offsetX: number; offsetY: number } {
  const aspect = width / height;
  if (!(aspect > 0) || !Number.isFinite(aspect)) return { repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0 };
  if (aspect > targetAspect) {
    const repeatX = targetAspect / aspect;
    return { repeatX, repeatY: 1, offsetX: (1 - repeatX) / 2, offsetY: 0 };
  }
  const repeatY = aspect / targetAspect;
  return { repeatX: 1, repeatY, offsetX: 0, offsetY: (1 - repeatY) / 2 };
}
