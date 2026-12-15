// 결과 무대(올해의 게임) 배치(순수). 3차 시안(2차 리포트 3-3 C의 c안): 한 기둥 = 링 꼭대기 작은 트로피 → 링 안 머리말 → 포스터(주인공)
// → 포스터에 붙은 이름 → 준우승·3위 목록 → 버튼. 3D 무대(createStage)와 글자(ResultScreen)가 같은 값을 쓴다:
// 화면이 글자 덩어리 높이를 재서 이 함수로 포스터 자리(px)를 정하고, 무대는 카메라를 옮겨 포스터를 그 자리에 맞춘다.
import { placementLabel } from "./labels.ts";
import type { Placement } from "./types.ts";

export interface ResultFrameInput {
  /** 무대(캔버스) 크기, CSS px */
  width: number;
  height: number;
  /** 무대 위를 덮는 nav 높이 */
  navH: number;
  /** 포스터 아래 글자 덩어리(이름·목록·버튼) 높이 */
  bodyH: number;
  /** 머리말(영문 부문 라벨) 글자 폭. 링이 머리말 양 끝을 지나가지 않게 링을 키운다 */
  kickerW: number;
  /** 그림 없는 우승작: 이름 글자 상자(폭·높이). 있으면 링이 포스터 대신 머리말과 이름을 감싼다(원칙 10, 결과 3차 심사 1) */
  name?: { w: number; h: number };
  /** 현장 사진 우승작: 사진 가로:세로(orbit PHOTO_ASPECT)와 칸 모양. 'frame' = 3:4 칸 가운데 액자(기본), 'wide' = 칸 자체를 사진 비율로(폭 = 포스터 폭 × WIDE_PHOTO_SCALE) */
  photo?: { aspect: number; cell: PhotoCell };
}

/** 현장 사진 우승작의 칸 모양. 사용자 결정(2026-11-28): 사진 칸('wide', 칸 = 사진 비율). 'frame'은 3:4 칸 + 가운데 액자 */
export type PhotoCell = "frame" | "wide";
export const PHOTO_CELL: PhotoCell = "wide";
/** 'wide' 사진 칸 아래 꼬리말 줄 자리(꼬리말 16px + 띄움) */
export const WIDE_CAPTION = 26;
/** 'wide' 칸 폭 = 3:4 포스터 폭 × 이 값 */
export const WIDE_PHOTO_SCALE = 1.4;
/** 결과 링이 남기는 각도(위 반원 남짓, createStage가 그린다). 양 끝이 링 중심 높이보다 RING_END_DROP × 반지름만큼 아래에서 끝난다 */
export const RESULT_ARC_SPAN = Math.PI * 1.04;
export const RING_END_DROP = Math.sin((RESULT_ARC_SPAN - Math.PI) / 2);

/** 모든 값은 무대 맨 위 기준 CSS px */
export interface ResultFrame {
  compact: boolean;
  /** 포스터 자리. 그림 없는 우승작은 무대 크기(카메라 거리)를 정하는 보이지 않는 자리이고, 가운데가 링 중심이다 */
  posterTop: number;
  posterH: number;
  posterW: number;
  /** 링 반지름(중심 = 포스터 가운데). 링은 포스터 허리에서 끝난다 */
  ringR: number;
  /** 링 꼭대기에 앉는 트로피 높이 */
  trophyH: number;
  /** 머리말(영문 부문 라벨) 아랫변 */
  kickerBottom: number;
  /** 글자 덩어리 윗변 */
  bodyTop: number;
  /** 무대 크기 기준: 3:4 무대 포스터(월드 높이 고정)가 화면에서 차지하는 높이(px). 'wide' 사진 칸이 아니면 posterH와 같다 */
  stageH: number;
  /** 보이는 그림의 아랫변(현장 사진 꼬리말 자리). 그림 없는 우승작은 bodyTop */
  artBottom: number;
}

/** 포스터 가로:세로 */
export const POSTER_ASPECT = 3 / 4;
/** 폭 640px 이하는 모바일 배치(AwardsStage compact와 같은 기준) */
export const COMPACT_MAX = 640;
/** 아주 낮은 화면에서도 포스터는 이 아래로 줄이지 않는다(글자가 아래로 넘치면 무대가 자른다) */
export const MIN_POSTER = 140;
/** 높이가 이 아래인 데스크톱은 낮은 화면 배치(트로피·사이 띄움을 줄여 포스터에 높이를 준다. 1366×640에서 포스터가 하한까지 줄었다) */
export const SHORT_MAX = 720;
/** 트로피 받침이 링에 걸치는 비율(링이 받침에서 시작하는 모양) */
export const TROPHY_SINK = 0.08;

const LAYOUT = {
  // trophyH: 리포트 3-3 남은 문제 5(64px은 첨탑 장식으로 읽힘 → 80~96), 결과 3차 심사 1의 9(64px은 숟가락 → 모바일·낮은 화면 72).
  // ringToKicker: 링과 글자 사이 12~16px 이상. bottom: 버튼 아래 알림 줄(28px) + 그 아래 24px 이상(심사 1의 8)
  wide: { trophyH: 84, topGap: 6, ringToKicker: 16, kicker: 14, kickerToPoster: 18, posterToBody: 24, bottom: 54, maxFrac: 0.56, side: 24 },
  // 낮은 데스크톱은 띄움을 2px씩 줄여 1366×640 포스터 높이 36%를 맞춘다(알림 글자 아래 여백은 26px 남는다)
  short: { trophyH: 72, topGap: 4, ringToKicker: 12, kicker: 14, kickerToPoster: 14, posterToBody: 16, bottom: 48, maxFrac: 0.56, side: 24 },
  compact: { trophyH: 72, topGap: 6, ringToKicker: 12, kicker: 12, kickerToPoster: 14, posterToBody: 20, bottom: 56, maxFrac: 0.5, side: 6 },
} as const;

export function resultFrame(input: ResultFrameInput): ResultFrame {
  const compact = input.width <= COMPACT_MAX;
  const c = compact ? LAYOUT.compact : input.height <= SHORT_MAX ? LAYOUT.short : LAYOUT.wide;
  /** 포스터 윗변 → 링 꼭대기(px). 기본은 머리말 한 줄 + 사이 띄움이고, 머리말 양 끝 모서리가 링 안쪽으로 ringToKicker 이상 떨어지게
   *  링을 키운다(링은 둥글어서 머리말 가운데보다 양 끝에서 먼저 닿는다) */
  //  포스터 위 모서리도 링 안쪽으로 ringToKicker 이상(큰 화면에서 포스터가 커지면 머리말 기준 링이 모서리를 지나갔다)
  const lift = (h: number) =>
    Math.max(
      c.ringToKicker + c.kicker + c.kickerToPoster,
      Math.hypot(input.kickerW / 2, h / 2 + c.kickerToPoster + c.kicker) + c.ringToKicker - h / 2,
      Math.hypot((h * POSTER_ASPECT) / 2, h / 2) + c.ringToKicker - h / 2,
    );
  const fit = (h: number) => {
    const l = lift(h);
    const crown = c.topGap + c.trophyH * (1 - TROPHY_SINK) + l; // nav 아래 → 포스터 윗변
    const avail = input.height - input.navH - crown - c.posterToBody - input.bodyH - c.bottom;
    const byRing = input.width - 2 * c.side - 2 * l; // 링(반지름 = 포스터 반 + lift)이 화면 양옆 안에
    return { l, crown, avail, h: Math.max(MIN_POSTER, Math.min(avail, byRing, c.maxFrac * input.height)) };
  };
  // lift는 포스터가 클수록 작아진다. 두 번 고쳐 쓰면 1px 안으로 모인다
  let f = fit(input.height * 0.4);
  f = fit(f.h);
  f = fit(f.h);
  const posterH = Math.round(f.h);
  if (input.name !== undefined) return nameFrame(input, input.name, c, compact, posterH);
  if (input.photo?.cell === "wide") return wideFrame(input, input.photo.aspect, c, compact, posterH);
  // 남는 높이는 덩어리 위아래로 반씩(세로 가운데)
  const posterTop = Math.round(input.navH + Math.max(0, f.avail - posterH) / 2 + f.crown);
  const posterW = Math.round(posterH * POSTER_ASPECT);
  return {
    compact,
    posterTop,
    posterH,
    posterW,
    ringR: posterH / 2 + f.l,
    trophyH: c.trophyH,
    kickerBottom: posterTop - c.kickerToPoster,
    bodyTop: posterTop + posterH + c.posterToBody,
    stageH: posterH,
    // 액자 안(3:4 칸 가운데) 사진의 아랫변
    artBottom: input.photo === undefined ? posterTop + posterH : Math.round(posterTop + posterH / 2 + posterW / input.photo.aspect / 2),
  };
}

type Layout = (typeof LAYOUT)[keyof typeof LAYOUT];

/** 'wide' 사진 칸: 칸 = 사진 비율, 폭은 3:4 포스터 폭 × WIDE_PHOTO_SCALE(링이 화면 양옆 안에 들어오게 줄인다).
 *  링 중심 = 칸 가운데, 반지름 = 칸 위 모서리·머리말 양 끝 + 띄움. 무대 크기는 3:4 포스터와 같게 두어(stageH) 벽·단이 그대로다 */
function wideFrame(input: ResultFrameInput, aspect: number, c: Layout, compact: boolean, stageH: number): ResultFrame {
  /** 칸 폭 w일 때 링 반지름: 칸 위 모서리, 머리말 양 끝 모서리, 머리말 줄 위 띄움 중 큰 값 */
  const ringOf = (w: number) => {
    const h = w / aspect;
    return Math.max(Math.hypot(w / 2, h / 2), Math.hypot(input.kickerW / 2, h / 2 + c.kickerToPoster + c.kicker), h / 2 + c.kickerToPoster + c.kicker) + c.ringToKicker;
  };
  let w = stageH * POSTER_ASPECT * WIDE_PHOTO_SCALE;
  const maxR = input.width / 2 - c.side;
  // 화면 양옆에 걸리는 좁은 화면은 칸 위 모서리 항(칸 폭에 비례)이 링을 정하므로 비율대로 한 번 줄이면 맞는다
  const r0 = ringOf(w);
  if (r0 > maxR) w *= (maxR - c.ringToKicker) / (r0 - c.ringToKicker);
  const posterW = Math.round(w);
  const posterH = Math.round(w / aspect);
  const ringR = ringOf(w);
  const crown = c.topGap + c.trophyH * (1 - TROPHY_SINK);
  // 칸 아래 꼬리말 줄(3:4 칸에서는 칸 안 액자 아래에 들어갔다)만큼 글자 덩어리를 내린다
  const total = crown + ringR - posterH / 2 + posterH + WIDE_CAPTION + c.posterToBody + input.bodyH + c.bottom;
  const posterTop = Math.round(input.navH + Math.max(0, input.height - input.navH - total) / 2 + crown + ringR - posterH / 2);
  return {
    compact,
    posterTop,
    posterH,
    posterW,
    ringR,
    trophyH: c.trophyH,
    kickerBottom: posterTop - c.kickerToPoster,
    bodyTop: posterTop + posterH + WIDE_CAPTION + c.posterToBody,
    stageH,
    artBottom: posterTop + posterH,
  };
}

/** 그림 없는 우승작: 링 꼭대기 트로피 → 링 안 머리말 → 링 가운데 이름 → 목록 → 버튼. 링은 이름(과 머리말 양 끝)을 감싸는 만큼만.
 *  무대 크기(카메라 거리)는 그림이 있을 때와 같은 포스터 높이(posterH)로 두어 벽·단이 그대로 보이고, 그 보이지 않는 포스터의 가운데가 링 중심이다 */
function nameFrame(input: ResultFrameInput, name: { w: number; h: number }, c: Layout, compact: boolean, posterH: number): ResultFrame {
  const above = c.kickerToPoster + c.kicker; // 이름 윗변 → 머리말 윗변
  // 링 끝(중심보다 RING_END_DROP × 반지름 아래)이 이름 아랫변 + NAME_RING_CLEAR 아래에 오도록 링 중심을 이름 가운데보다 dy 내린다
  // (끝이 이름 가운데 높이라 두 줄 이름의 둘째 줄이 링 끝에 걸렸다, 결과 3차 심사 2의 4). dy가 커지면 링도 커져 두 번 고쳐 쓴다
  const ringFor = (dy: number) =>
    Math.min(
      Math.max(Math.hypot(name.w / 2, name.h / 2 + dy), Math.hypot(input.kickerW / 2, name.h / 2 + dy + above), name.h / 2 + dy + above) + c.ringToKicker,
      input.width / 2 - c.side,
    );
  let dy = 0;
  let ringR = ringFor(dy);
  for (let i = 0; i < 3; i++) {
    dy = Math.max(0, name.h / 2 + NAME_RING_CLEAR - ringR * RING_END_DROP);
    ringR = ringFor(dy);
  }
  const crown = c.topGap + c.trophyH * (1 - TROPHY_SINK); // nav 아래 → 링 꼭대기
  const total = crown + ringR - dy - name.h / 2 + input.bodyH + c.bottom;
  // 남는 높이: 데스크톱은 위아래 반씩, 모바일은 아래가 비어 보여(결과 3차 심사 2의 4) 위에 더 준다
  const share = compact ? COMPACT_NAME_SHARE : 0.5;
  const center = Math.round(input.navH + Math.max(0, input.height - input.navH - total) * share + crown + ringR);
  const bodyTop = center - Math.round(dy + name.h / 2);
  return {
    compact,
    posterTop: center - posterH / 2,
    posterH,
    posterW: Math.round(posterH * POSTER_ASPECT),
    ringR,
    trophyH: c.trophyH,
    kickerBottom: bodyTop - c.kickerToPoster,
    bodyTop,
    stageH: posterH,
    artBottom: bodyTop,
  };
}

/** 그림 없는 우승작: 링 끝이 이름 아랫변에서 이만큼 아래 */
export const NAME_RING_CLEAR = 8;
/** 그림 없는 우승작, 모바일: 남는 높이 중 덩어리 위로 가는 몫 */
export const COMPACT_NAME_SHARE = 0.62;

export interface RestRow {
  label: string;
  ids: string[];
}

/** 준우승·3위 목록: 같은 순위(공동 3위 둘)는 한 줄로 묶는다. 순서는 받은 그대로 */
export function restRows(rest: readonly Placement[]): RestRow[] {
  const rows: RestRow[] = [];
  for (const p of rest) {
    const label = placementLabel(p.rank);
    const last = rows.at(-1);
    if (last !== undefined && last.label === label) last.ids.push(p.id);
    else rows.push({ label, ids: [p.id] });
  }
  return rows;
}

/** 모바일 목록: 같은 순위 이름들을 "A · B" 한 줄로 두면 넘치는지(넘치면 각자 한 줄로 쌓는다. 줄 끝에 "·"가 매달렸다, 결과 3차 심사 2의 6).
 *  폭은 글자 단위로 어림한다(한글·한자·가나 1, 그 밖 0.55, 사이 " · " 1.5). 기준 REST_LINE_UNITS = 375px 화면 이름 칸(약 260px) ÷ 14px */
export const REST_LINE_UNITS = 18;
const WIDE_CHAR = /[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;

export function stackRestNames(names: readonly string[], max = REST_LINE_UNITS): boolean {
  if (names.length < 2) return false;
  let units = 1.5 * (names.length - 1);
  for (const name of names) for (const ch of name) units += WIDE_CHAR.test(ch) ? 1 : 0.55;
  return units > max;
}

export interface RevealCues {
  /** 이름이 뜨는 무대 시각(초) */
  name: number;
  /** 목록·버튼이 뜨는 시각(= 연출 끝) */
  cta: number;
}

/** 이름은 우승작 그림이 나타난 뒤에(시계만 보면 그림이 늦게 올 때 이름이 먼저 떴다, 결과 3차 심사 2의 5). 기다림 한도는 NAME_ART_LIMIT초 */
export const NAME_ART_LIMIT = 4.5;
/** 그림이 나타나기 시작하고 이름까지 */
export const NAME_AFTER_ART = 0.5;

/** base: 그림이 제때 왔을 때의 시각. art: 'none' = 그림 없는 우승작(또는 못 읽음), null = 아직 안 옴, 수 = 그림이 나타나기 시작한 무대 시각(0 이하 = 연출 시작 전).
 *  동작 줄이기(base.cta 0)는 그대로 */
export function revealCues(base: RevealCues, art: number | null | "none"): RevealCues {
  if (base.cta === 0 || art === "none") return base;
  const at = art === null ? NAME_ART_LIMIT : Math.min(NAME_ART_LIMIT, art + NAME_AFTER_ART);
  const name = Math.max(base.name, at);
  return { name, cta: name + (base.cta - base.name) };
}

// ── 결승 이음(2026-12-15 사용자 선택 '가'): 결승에서 고른 카드 그림이 끊기지 않고 결과 포스터 자리로 커진다 ──
// 결과 화면이 그 그림(DOM)을 카드 자리에서 포스터 자리로 옮기고, 닿은 뒤에 3D 포스터를 켜고, 다 켜지면 DOM 그림을 흐린다.

/** 화면 좌표 상자(CSS px) */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 결승에서 넘겨받는 그림. 포스터·현장 사진만(그림 없는 게임은 링이 이름을 감싸 옮길 그림이 없다) */
export interface Handoff {
  /** 우승작 id(결과 화면의 우승작과 같을 때만 쓴다) */
  id: string;
  kind: "poster" | "photo";
  /** 카드 그림 밝기 상한(--lift) */
  lift: number;
  /** 고른 카드 그림의 화면 자리 */
  from: Box;
  /** 넘긴 때(performance.now, ms) */
  at: number;
}

/** 넘긴 뒤 이 시간 안에 결과가 받아야 쓴다(새로고침·되돌리기 뒤의 옛 그림을 쓰지 않게) */
export const HANDOFF_FRESH_MS = 4000;
/** 카드 자리에서 포스터 자리로 옮기는 시간(초) */
export const HANDOFF_MOVE_S = 1.1;
/** 3D 포스터가 켜지는 무대 시각(초)과 길이. 옮기기가 거의 끝난 뒤(그 전에 켜면 다 큰 회색 포스터가 움직이는 그림 뒤로 비쳤다) */
export const HANDOFF_LIT_AT = 1.15;
export const HANDOFF_LIT_S = 0.15;
/** DOM 그림이 흐려지는 시간(초)과, 3D 포스터가 다 켜진 뒤 흐리기 시작하기까지의 여유 */
export const HANDOFF_FADE_S = 0.8;
const HANDOFF_FADE_GAP = 0.6;
/** 늦게 온 그림이 무대에서 나타나는 시간(createStage HERO_LATE_FADE와 같은 값) */
export const HERO_LATE_FADE_S = 0.6;
/** 카드의 현장 사진은 4:3 썸네일의 16:9 띠를 1.334배로 키워 3:4 칸을 채운다(awards.module.css .match .artShot img) */
export const PHOTO_CARD_SCALE = 1.334;
/** 결과 사진 칸(PHOTO_ASPECT)에 같은 썸네일을 cover로 채울 때: 16:9 띠의 좌우를 PHOTO_TRIM.x만큼 잘라 무대 사진 창(orbit photoWindow)과 맞춘다 */
export function photoResultScale(trimX: number): number {
  return 1 / (1 - 2 * trimX);
}

/** 넘겨받은 그림을 이 우승작에 쓸 수 있는가 */
export function usableHandoff(h: Handoff | null, winnerId: string, now: number): Handoff | null {
  if (h === null || h.id !== winnerId) return null;
  return now - h.at >= 0 && now - h.at <= HANDOFF_FRESH_MS ? h : null;
}

/** 도착 상자: 결과 포스터 자리(무대 맨 위·가운데 기준 frame 값을 화면 좌표로) */
export function handoffTarget(frame: Pick<ResultFrame, "posterTop" | "posterW" | "posterH">, stage: { left: number; top: number; width: number }): Box {
  return { left: stage.left + (stage.width - frame.posterW) / 2, top: stage.top + frame.posterTop, width: frame.posterW, height: frame.posterH };
}

/** DOM 그림을 흐리기 시작하는 무대 시각(초). art: 'none' = 그림을 못 읽음(바로 흐림), null = 아직 안 옴(기다림),
 *  수 = 3D 그림이 나타나기 시작한 무대 시각(0 이하 = 연출 시작 전에 이미 있음) */
export function handoffFadeAt(art: number | null | "none"): number | null {
  if (art === "none") return HANDOFF_MOVE_S;
  if (art === null) return null;
  const lit = Math.max(HANDOFF_LIT_AT + HANDOFF_LIT_S, art > 0 ? art + HERO_LATE_FADE_S : 0);
  return lit + HANDOFF_FADE_GAP;
}
