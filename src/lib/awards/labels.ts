// 어워즈 화면 문구. UI는 이 함수들만 쓴다(문구를 컴포넌트에 흩지 않는다).
import { thirdPlaceAvailable } from "./options.ts";
import type { Division, Placement, Progress, SizeOption } from "./types.ts";

export const PAGE_TITLE = "2026 야시로 게임 어워즈";
/** /awards/rankings 제목(새 문구, 사용자 확인 전) */
/** 순위 페이지 제목. 입장 화면 링크(RESULTS_LINK_LABEL)와 같은 말이다. "지금까지의 심사 결과"는 내 결과인지 모두의 결과인지
 *  헷갈려 바꿨다(2026-11-27, 처음 온 사람이 바로 알아듣는 문구) */
export const RANKINGS_PAGE_TITLE = "모두의 심사 결과";

/** 시상식 패러디 부문 상 이름(영문 의전 라벨, Cinzel). 한글 부문 이름은 entries.ts DIVISION_LABEL */
export const DIVISION_AWARD: Record<Division, string> = { alltime: "Best Game of All Time", "2026": "Best Game of 2026" };

// ── 입장 화면(시상식 입장 → 심사위원 위촉). 문구는 사용자 확인(2026-11-26) ──
export const START_LABEL = "심사 시작하기";
/** 위촉장(설정 모달) 안의 출발 버튼. "심사 시작하기"를 누르면 위촉장이 열리고 여기서 시작한다(2026-11-27 사용자 요청) */
export const CONFIRM_START_LABEL = "시작하기";
export const RESULTS_LINK_LABEL = RANKINGS_PAGE_TITLE;

// ── 선정 부문 발표(/awards/picks). 문구는 2026-12-29 사용자 선택(조사 work/awards/research/buttons/research.md) ──
/** 부문 넘기기. KRDS 단계 안내 구조: 「다음」, 마지막 단계만 「마치기」 */
export const PICKS_NEXT_LABEL = "다음";
export const PICKS_FINISH_LABEL = "마치기";
/** 정리 화면에서 처음부터 다시 보기. 유튜브 한국어 플레이어 글자 그대로(붙여 씀) */
export const PICKS_REPLAY_LABEL = "다시보기";
/** 결과 화면에서 발표로 들어가는 버튼. 스포티파이 「Wrapped 연말결산」 구조(영문 이름 + 연말결산) */
export const PICKS_LINK_LABEL = "야시로 Recap 연말결산";
/** 결과 화면 제목. 주인공은 내가 고른 결과다(모두의 결과는 RANKINGS_PAGE_TITLE) */
export const RESULT_TITLE = "내가 고른 우승작";
/** "처음으로" 확인 대화상자. 내부 용어("대진") 대신 무엇을 잃는지 말한다. 기본 포커스는 계속 고르기(안전한 쪽) */
export const RESTART_CONFIRM = {
  text: "지금까지 고른 게 모두 사라져요. 처음으로 돌아갈까요?",
  confirm: "처음으로",
  cancel: "계속 고르기",
} as const;

/** 대결 화면 누적 진행: "15판 중 3판". "전체 3/15"는 무엇의 수인지 알기 어려웠다 */
export function overallLabel(done: number, total: number): string {
  return `${total}판 중 ${done}판`;
}

/** 대결 화면 아래 진행 줄(막대 + "7/15"). 숫자와 막대는 같은 기준(지금 판)이다: 7번째 판이면 "7/15"이고 막대도 7/15만큼 찬다.
 *  3차에서 숫자는 지금 판, 막대는 끝낸 판이라 한 칸 어긋났다. 끝난 상태(done = total)는 total에 멈춘다 */
export function matchMeter(done: number, total: number): { text: string; fraction: number } {
  const n = Math.min(done + 1, total);
  return { text: `${n}/${total}`, fraction: total > 0 ? n / total : 0 };
}

/** 대결 카드 이름 아래 날짜: "첫 플레이 2026.06.16"(/games와 같은 말). 날짜가 없으면 "날짜 기록 없음" */
export function firstPlayedLabel(iso: string | null): string {
  return iso === null ? "날짜 기록 없음" : `첫 플레이 ${iso.replaceAll("-", ".")}`;
}
export const JUDGE_TITLE = "2026 야시로 게임 어워즈 심사위원";
/** 제목 위 영문 의전 라벨(Cinzel) */
export const CEREMONY_EYEBROW = "The 2026 Yasiro Game Awards";
/** 시작 버튼 위 영문 라벨(Cinzel) */
export const JUDGE_SEAT_LABEL = "Judge's Seat";
/** 입장 → 첫 대결 사이 부문 카드: [영문 라벨(Cinzel), 한글 부문명] */
export const CATEGORY_CARD: Record<Division, [string, string]> = {
  "2026": ["Best Game of 2026", "올해의 게임 부문"],
  alltime: ["All-Time", "역대 최고의 게임 부문"],
};

/** 입장 자막. [보통 글자, 강조 글자]. n = 올해(2026 부문) 후보 수. 마지막 줄이 화면에 남는다
 *  ("오늘 밤, 수상작을 고르는 사람은 — 당신입니다"(2026-11-26)와 "그중 단 한 편만 이 트로피를 받습니다"(2026-11-27)는
 *  오글거리고 주제와 맞지 않아 사용자 요청으로 뺐다) */
export function ceremonyLines(n: number): [string, string][] {
  return [["올해 야시로가 탐험한 게임, ", `${n}편`]];
}

/** "4강", "512강" */
export function sizeLabel(option: SizeOption): string {
  return `${option.size}강`;
}

/** 선택한 대진 아래 한 줄 설명. n = 후보 수 */
export function fitText(option: SizeOption, n: number): string {
  switch (option.fit) {
    case "draw":
      return `${n}개 중 ${option.size}개를 무작위로 뽑아요.`;
    case "exact":
      return `후보 ${n}개가 모두 나와요.`;
    case "byes":
      return `후보 ${n}개가 모두 나오고, ${option.extra}자리는 부전승이에요.`;
  }
}

/** 3·4위전을 못 하는 이유. 할 수 있으면 null */
export function thirdPlaceNote(size: number, n: number): string | null {
  if (thirdPlaceAvailable(size, n)) return null;
  return size <= 2 ? "결승 한 판이라 3·4위전이 없어요." : "준결승에 부전승이 있어 3·4위전을 할 수 없어요.";
}

/** 진행 표시. 결승·3·4위전은 이름만, 나머지는 "16강 3/8" */
export function progressLabel(p: Progress): string {
  return p.matchCount === 1 && (p.label === "결승" || p.label === "3·4위전") ? p.label : `${p.label} ${p.matchNo}/${p.matchCount}`;
}

export function placementLabel(rank: Placement["rank"]): string {
  switch (rank) {
    case "champion":
      return "우승";
    case "runnerUp":
      return "준우승";
    case "third":
      return "3위";
    case "fourth":
      return "4위";
    case "jointThird":
      return "공동 3위";
  }
}

/** 화면 낭독용: "16강 3/8 · A 대 B" */
export function matchAnnouncement(p: Progress, a: string, b: string): string {
  return `${progressLabel(p)} · ${a} 대 ${b}`;
}

/** 결과 요약: "올타임 부문 · 16강 · 전체 15판" */
export function resultSummary(divisionLabel: string, size: number, totalMatchCount: number): string {
  return `${divisionLabel} · ${size}강 · 전체 ${totalMatchCount}판`;
}
