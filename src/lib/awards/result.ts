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
}

/** 모든 값은 무대 맨 위 기준 CSS px */
export interface ResultFrame {
  compact: boolean;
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
  // trophyH: 리포트 3-3 남은 문제 5(64px은 첨탑 장식으로 읽힘 → 80~96 / 모바일 64). ringToKicker: 링과 글자 사이 12~16px 이상
  wide: { trophyH: 84, topGap: 6, ringToKicker: 16, kicker: 14, kickerToPoster: 18, posterToBody: 24, bottom: 40, maxFrac: 0.56, side: 24 },
  short: { trophyH: 64, topGap: 4, ringToKicker: 14, kicker: 14, kickerToPoster: 16, posterToBody: 18, bottom: 36, maxFrac: 0.56, side: 24 },
  compact: { trophyH: 64, topGap: 6, ringToKicker: 12, kicker: 12, kickerToPoster: 14, posterToBody: 20, bottom: 44, maxFrac: 0.5, side: 6 },
} as const;

export function resultFrame(input: ResultFrameInput): ResultFrame {
  const compact = input.width <= COMPACT_MAX;
  const c = compact ? LAYOUT.compact : input.height <= SHORT_MAX ? LAYOUT.short : LAYOUT.wide;
  /** 포스터 윗변 → 링 꼭대기(px). 기본은 머리말 한 줄 + 사이 띄움이고, 머리말 양 끝 모서리가 링 안쪽으로 ringToKicker 이상 떨어지게
   *  링을 키운다(링은 둥글어서 머리말 가운데보다 양 끝에서 먼저 닿는다) */
  const lift = (h: number) =>
    Math.max(c.ringToKicker + c.kicker + c.kickerToPoster, Math.hypot(input.kickerW / 2, h / 2 + c.kickerToPoster + c.kicker) + c.ringToKicker - h / 2);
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
  // 남는 높이는 덩어리 위아래로 반씩(세로 가운데)
  const posterTop = Math.round(input.navH + Math.max(0, f.avail - posterH) / 2 + f.crown);
  return {
    compact,
    posterTop,
    posterH,
    posterW: Math.round(posterH * POSTER_ASPECT),
    ringR: posterH / 2 + f.l,
    trophyH: c.trophyH,
    kickerBottom: posterTop - c.kickerToPoster,
    bodyTop: posterTop + posterH + c.posterToBody,
  };
}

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
