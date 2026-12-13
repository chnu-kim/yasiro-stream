// 대결 카드 미디어 우선순위: 하이라이트 재생(clip) → 포스터 → 현장 사진 → 표본 라벨.
import { fieldPhoto, highlightVod } from "../games/media.ts";
import type { AwardEntry } from "./types.ts";

/** 카드에 그리는 정지 그림 */
export type StillMedia =
  | { kind: "poster"; url: string }
  | { kind: "photo"; url: string; date: string }
  | { kind: "specimen" };

export type CardMedia =
  | StillMedia
  /** 하이라이트 재생. 정지 그림은 still(재생 영상의 썸네일은 여러 게임 방송이면 다른 게임 장면일 수 있어 쓰지 않는다) */
  | { kind: "clip"; videoId: string; startSec: number; date: string; still: StillMedia };

type MediaSource = Pick<AwardEntry, "posterUrl" | "vods" | "name" | "originalTitle">;

/** 포스터 → 현장 사진(fieldPhoto) → 표본 라벨. /games Poster.tsx의 표시 순서와 같다 */
export function stillMedia(entry: MediaSource): StillMedia {
  return stillChain(entry)[0];
}

/** 그릴 수 있는 정지 그림을 순서대로(포스터 → 현장 사진 → 그림 없음). 마지막은 늘 specimen이다.
 *  어워즈 대결 카드(AwardArt)는 그림 읽기에 실패하면 다음 것으로 내려간다 */
export function stillChain(entry: MediaSource): StillMedia[] {
  const chain: StillMedia[] = [];
  if (entry.posterUrl !== undefined) chain.push({ kind: "poster", url: entry.posterUrl });
  // 포스터가 있어도 현장 사진을 뒤에 둔다(포스터 읽기 실패 때 쓴다). fieldPhoto는 포스터가 있으면 null이라 포스터를 빼고 묻는다
  const photo = fieldPhoto({ ...entry, posterUrl: undefined });
  if (photo !== null) chain.push({ kind: "photo", url: photo.thumbnailUrl, date: photo.date });
  chain.push({ kind: "specimen" });
  return chain;
}

/** 다음 판을 위해 미리 풀어 둘 그림 주소(정지 그림의 첫째). 그림이 없으면 null */
export function preloadUrl(entry: MediaSource): string | null {
  const first = stillMedia(entry);
  return first.kind === "specimen" ? null : first.url;
}

/** 현장 사진 꼬리말 날짜 "MM.DD"(/games 표본 라벨과 같은 표기) */
export function photoDateLabel(date: string): string {
  return date.slice(5).replace("-", ".");
}

/** 현장 사진 꼬리말. 사진 날짜가 첫 플레이와 같으면 날짜를 뺀다(카드 아래 "첫 플레이 …"와 겹친다) */
export function photoCaption(date: string, firstPlayed: string | null): string {
  return date === firstPlayed ? "그날 방송 장면" : `그날 방송 장면 · ${photoDateLabel(date)}`;
}

/** 시작 시각이 적힌 다시보기(highlightVod)가 있으면 clip(정지 그림은 stillMedia), 없으면 stillMedia.
 *  시각이 없는 다시보기는 처음부터 틀지 않는다(여러 게임 방송이면 엉뚱한 장면) */
export function cardMedia(entry: MediaSource): CardMedia {
  const still = stillMedia(entry);
  const clip = highlightVod(entry);
  return clip === null ? still : { kind: "clip", videoId: clip.videoId, startSec: clip.startSec, date: clip.vod.date, still };
}

/** 하이라이트 임베드 주소(쿠키 없는 도메인, 그 시각부터 자동 재생) */
export function highlightEmbedUrl(videoId: string, startSec: number): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?start=${startSec}&autoplay=1&playsinline=1&rel=0`;
}
