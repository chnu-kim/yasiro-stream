// 어워즈 선정 부문(방송 기록으로 정하는 부문, D1 award_picks 0015·award_pick_means 0017): 부문별 후보 넷 → 수상작 → 숫자 한 줄.
// 발표 화면(/awards/picks)은 후보 넷을 흑백으로 세우고 수상작만 색으로 바꾼 뒤 숫자 한 줄을 보인다(2026-12-28 확정, 1차 시안 A).
// 화면 문구(부문 이름·설명 줄·숫자 줄 꼴)는 2026-12-28 사용자가 확정한 원문 그대로다. 고치기 전에 screen-copy 스킬을 거친다.

export const PICK_CATEGORIES = ["scream", "laugh", "swear", "most_played", "longest_stream"] as const;
export type PickCategory = (typeof PICK_CATEGORIES)[number];

/** 발표 순서대로의 부문 이름(큰 제목) */
export const PICK_TITLES: Record<PickCategory, string> = {
  scream: "비명",
  laugh: "웃음",
  swear: "욕",
  most_played: "가장 많이 한 게임",
  longest_stream: "한 방송 최장 플레이",
};

/** 제목 아래 설명 한 줄 */
export const PICK_DESCRIPTIONS: Record<PickCategory, string> = {
  scream: "2026년 방송에서 비명이 가장 많았던 게임",
  laugh: "2026년 방송에서 웃음이 가장 많았던 게임",
  swear: "2026년 방송에서 욕이 가장 많았던 게임",
  most_played: "2026년 방송에서 가장 자주 한 게임",
  longest_stream: "하루 동안 가장 오래 한 게임",
};

/** D1 award_picks 한 행. score: 횟수 부문은 시간당 횟수, most_played는 방송한 날 수(0016), longest_stream은 시간 */
export interface PickRow {
  category: PickCategory;
  gameId: string;
  place: number;
  score: number;
  hours: number;
  count: number | null;
  playedOn: string | null;
}

export interface PickNominee {
  id: string;
  name: string;
  winner: boolean;
  /** 숫자 한 줄(수상작 아래에만 보인다) */
  line: string;
}

export interface PickSection {
  category: PickCategory;
  title: string;
  description: string;
  /** 이름 가나다순(순위가 미리 드러나지 않게) */
  nominees: PickNominee[];
}

export function isPickCategory(v: unknown): v is PickCategory {
  return typeof v === "string" && (PICK_CATEGORIES as readonly string[]).includes(v);
}

/** 평균의 몇 배인지(소수 첫째 자리). 평균이 없거나 0 이하면 null */
export function ratioText(score: number, mean: number | undefined): string | null {
  if (mean === undefined || !(mean > 0)) return null;
  return (score / mean).toFixed(1);
}

/** "2026-12-17" → "12월 17일". 모양이 아니면 null */
export function monthDay(date: string | null): string | null {
  const m = date === null ? null : /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  return m === null ? null : `${Number(m[1])}월 ${Number(m[2])}일`;
}

/** 숫자 한 줄. 비명·웃음·욕 「시간당 약 40번 · 평균의 7.8배」, 가장 많이 한 게임 「45번 방송 (총 194시간)」,
 *  한 방송 최장 「12월 17일 약 13시간 · 평균의 3.7배」. 평균이 없으면 뒤쪽 비교를 뺀다 */
export function numberLine(row: PickRow, mean: number | undefined): string {
  const ratio = ratioText(row.score, mean);
  const vs = ratio === null ? "" : ` · 평균의 ${ratio}배`;
  if (row.category === "most_played") return `${Math.round(row.score)}번 방송 (총 ${Math.round(row.hours)}시간)`;
  if (row.category === "longest_stream") {
    const day = monthDay(row.playedOn);
    return `${day === null ? "" : `${day} `}약 ${Math.round(row.hours)}시간${vs}`;
  }
  return `시간당 약 ${Math.round(row.score)}번${vs}`;
}

/** 부문별 발표 묶음. 보이지 않는 게임(nameOf가 undefined: 숨김·삭제)은 뺀다. 수상작은 남은 후보 중 score가 가장 큰 게임이고
 *  같으면 공동이다. 후보가 하나도 없는 부문은 뺀다. 순서는 PICK_CATEGORIES */
export function buildPickSections(
  rows: readonly PickRow[],
  means: Partial<Record<PickCategory, number>>,
  nameOf: (id: string) => string | undefined,
): PickSection[] {
  const sections: PickSection[] = [];
  for (const category of PICK_CATEGORIES) {
    const shown = rows
      .filter((r) => r.category === category)
      .flatMap((r) => {
        const name = nameOf(r.gameId);
        return name === undefined ? [] : [{ row: r, name }];
      });
    if (shown.length === 0) continue;
    const top = Math.max(...shown.map((s) => s.row.score));
    const nominees = shown
      .map(({ row, name }) => ({ id: row.gameId, name, winner: row.score === top, line: numberLine(row, means[category]) }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
    sections.push({ category, title: PICK_TITLES[category], description: PICK_DESCRIPTIONS[category], nominees });
  }
  return sections;
}

/**
 * 발표 시간표(초, 부문 화면이 붙은 때부터). 어둡게 → 머리말 → 후보 넷 차례 → 클릭을 기다림.
 * 1등은 진행하는 사람이 화면을 눌러 연다(2026-12-29 사용자 결정, 후보가 다 선 뒤 멈춤). 그 뒤는 PICK_REVEAL
 */
export const PICK_CUES = {
  head: 0.3,
  /** 첫 후보 등장, 그 뒤 하나씩 pickStep 간격 */
  nominee: 1.4,
  /** 간격의 바탕(이름을 읽는 시간을 이 위에 더한다) */
  step: 0.35,
  /** 한국어 한 어절을 읽는 시간: 성인 65명 묵독 평균 202.3 어절/분(PMC5469923) → 60/202.3 ≈ 0.30초 */
  perWord: 0.3,
  /** 후보 하나가 떠오르는 길이 */
  enter: 0.8,
} as const;

/** 이름의 어절 수(띄어쓰기로 나눈 덩어리) */
export function wordCount(name: string): number {
  const t = name.trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

/**
 * 후보 사이 간격(초). 부문마다 같은 간격으로, 가장 긴 이름을 다 읽을 시간을 준다(2026-12-29 사용자 결정, 조사 work/awards/research/timing).
 * = step + 가장 긴 이름의 어절 수 × perWord. 예: 비명(가장 긴 이름 「우리, 찰떡일까?」 2어절) 0.95초
 */
export function pickStep(names: readonly string[]): number {
  const words = Math.max(0, ...names.map(wordCount));
  return Math.round((PICK_CUES.step + words * PICK_CUES.perWord) * 100) / 100;
}

/**
 * 누른 뒤 금빛 테두리 하나가 후보 위를 왼쪽부터 미끄러져 돈다: 멈춘 데서 점점 빨라졌다가 느려지며 수상작에서 멈춘다(2026-12-29 사용자 아이디어).
 * laps 바퀴 돈 뒤 수상작 자리까지, 수상작 자리와 상관없이 run초 동안(사용자: "0에서 점점 가속하다가 감속하며 1등에 머무르는, 약 5~8초").
 * 속도: 처음 accel 동안 0에서 최고 속도까지(smoothstep), cruise 동안 최고 속도, 나머지 동안 0까지 줄어든다. 위치는 그 적분(rouletteAt).
 * 칸마다 켜고 끄던 첫 방식은 빠를 때 포스터 서넛이 함께 깜빡여 "렉 걸린 것 같다"(2026-12-29 사용자)는 말을 들었다:
 * 빛이 포스터 사이를 지나가지 않아 옮겨 간다는 느낌이 없었다. 그래서 테두리 하나가 연속으로 움직인다.
 * 수상작에 닿은 뒤 hold초 머물고 금빛으로 켜진다(12-27 거절된 「도는 조명」과 달리 테두리만, 다른 후보에서 멈추는 척 없음)
 */
export const PICK_ROULETTE = {
  laps: 4,
  run: 5,
  accel: 0.3,
  cruise: 0.15,
  hold: 1.2,
  /** 금빛 뒤 숫자 줄과 다음 버튼까지 */
  numbers: 1.2,
} as const;

/** smoothstep(3x² − 2x³)을 0부터 x까지 적분한 값. x=1에서 0.5 */
function smoothArea(x: number): number {
  return x ** 3 - x ** 4 / 2;
}

/**
 * 누른 지 t초에 테두리가 간 거리(후보 칸 수, 0 ~ distance). 정수 k면 후보 k % count 위에 있다.
 * 0초와 run초에서 속도가 0이고, 그 사이에서 줄곧 앞으로만 간다
 */
export function rouletteAt(t: number, distance: number): number {
  const R = PICK_ROULETTE;
  const u = Math.min(Math.max(t / R.run, 0), 1);
  const a = R.accel;
  const b = R.accel + R.cruise;
  const total = a / 2 + R.cruise + (1 - b) / 2;
  const d = u < a ? a * smoothArea(u / a) : u < b ? a / 2 + (u - a) : a / 2 + R.cruise + (1 - b) * (0.5 - smoothArea((1 - u) / (1 - b)));
  return (distance * d) / total;
}

/**
 * 누른 뒤 시간표(초, 클릭부터). 테두리는 distance칸을 가서(laps 바퀴 + 수상작 자리) 수상작에 멈춘다.
 * winner에 수상작 금빛, done에 숫자 줄과 다음 버튼. 후보가 없으면 곧바로 금빛
 */
export function pickReveal(count: number, winner: number): { distance: number; winner: number; done: number } {
  if (count <= 0) return { distance: 0, winner: 0, done: PICK_ROULETTE.numbers };
  const distance = PICK_ROULETTE.laps * count + Math.min(Math.max(0, winner), count - 1);
  const land = PICK_ROULETTE.run + PICK_ROULETTE.hold;
  return { distance, winner: land, done: land + PICK_ROULETTE.numbers };
}

/** 무대(3D)를 기다리는 최대 시간(ms). 무대는 포스터를 최대 2.5초 읽고 셰이더를 예열한 뒤 준비를 알린다(createStage PRELOAD_MAX_MS) */
export const PICK_STAGE_WAIT_MS = 6000;

/** 클릭을 받기 시작하는 때: 마지막 후보도 같은 간격만큼 보여 준 뒤(떠오르기보다 짧지는 않게) */
export function pickReadyAt(count: number, step: number): number {
  return PICK_CUES.nominee + Math.max(0, count - 1) * step + Math.max(PICK_CUES.enter, step);
}
