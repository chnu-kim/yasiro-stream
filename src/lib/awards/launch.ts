// 출발 연출('시작하기' → 첫 판)의 시간표와 자리 계산(순수). 시간 숫자는 이 파일 하나가 정본이다.
// 흐름(B안, 임시): 무대 불이 내려가고 검은 막 → 트로피 머리 자리의 금 점 → 점이 링으로 열림 → 링 안 부문 이름
// → (대진 관문) 점이 링을 한 바퀴 돌며 후보를 내려놓음 → 첫 판 두 장만 남아 카드 자리로, 링은 VS 링으로 줄어듦 → 첫 판.
// 화면(DOM·타이머)은 src/app/awards/LaunchVeil.tsx, 무대 감광은 stage/createStage.ts가 맡는다.
import type { Bracket } from "./types.ts";

/** first = 이 페이지에서 처음 출발, again = 같은 페이지에서 다시 하기(짧은 판), resume = 새로고침으로 이어 하기 */
export type LaunchMode = "first" | "again" | "resume";

/** 시각은 '시작하기'(resume은 화면 시작) 기준 ms. 관문 뒤 구간은 길이(ms)다 */
export interface LaunchPlan {
  mode: LaunchMode;
  /** 입장 글자·위촉장이 흐려지는 길이 */
  fadeUi: number;
  /** 무대 감광(빛줄기·벽·링 먼저) 길이 */
  dim: number;
  /** 검은 막이 덮이기 시작 / 길이(0이면 처음부터 덮임) */
  veilAt: number;
  veilDur: number;
  /** 금 점이 떠오름(-1 = 점 없음) / 길이 */
  dotAt: number;
  dotDur: number;
  /** 점이 링 자리로 내려가기 시작(ringAt에 도착) */
  dotGoAt: number;
  /** 대결 화면을 막 아래에 붙이는 때. 막이 다 덮인 직후(붙이는 렌더가 길어도 링이 열리기 전에 끝나게. 점은 transform이라 멈추지 않는다) */
  mountAt: number;
  /** 점이 링으로 열림 / 길이 */
  ringAt: number;
  ringDur: number;
  /** 링 안 부문 이름 / 길이 */
  nameAt: number;
  nameDur: number;
  /** 후보 칸을 숨긴 채 미리 붙여 그려 두는 때(링·이름이 다 뜬 뒤 ~ 관문 사이 정적 구간. 붙이는 렌더가 길어도 멈춘 화면이라 티가 안 난다) */
  prepAt: number;
  /** 대진 관문: 이보다 일찍 공전을 시작하지 않는다 */
  gate: number;
  /** 관문에서 이만큼 넘게 기다리면 "대진을 뽑는 중…"을 보인다 */
  waitNote: number;
  /** 기다리는 동안 링 위를 도는 점의 한 바퀴 */
  waitLap: number;
  /** 공전 한 바퀴(0 = 공전 없음, 포스터 원도 없음) / 칸 하나가 놓이는 길이 */
  lap: number;
  slotDur: number;
  /** 다 놓인 뒤 정지 */
  gather: number;
  /** 첫 판 둘 말고 물러나는 길이 */
  retire: number;
  /** 두 장이 카드 자리로 날고 링이 VS 링으로 줄어드는 길이 */
  fly: number;
  /** 날기 시작 뒤 막이 걷히기 시작하는 때 / 길이 */
  veilOutAt: number;
  veilOutDur: number;
  /** 착지 뒤 카드 글자·머리말이 뜨는 길이, 가운데 빛이 켜지는 지연 */
  textDur: number;
  glowDelay: number;
  /** 첫 판 두 장 그림 decode를 기다리는 상한(대진 응답 기준) */
  decodeCap: number;
}

const BASE = {
  fadeUi: 180,
  dim: 500,
  waitNote: 1200,
  waitLap: 2400,
  slotDur: 180,
  retire: 200,
  fly: 550,
  veilOutAt: 100,
  veilOutDur: 400,
  textDur: 250,
  glowDelay: 250,
  decodeCap: 400,
} as const;

/** 같은 페이지에서 출발을 이미 본 적 있는가(seen)와 이어 하기(resumed)로 판을 고른다 */
export function launchMode(seen: boolean, resumed: boolean): LaunchMode {
  if (resumed) return "resume";
  return seen ? "again" : "first";
}

export function launchPlan(mode: LaunchMode): LaunchPlan {
  if (mode === "resume") {
    // 막 없이 검정에서 링+이름(0.8초) → 링이 VS 링으로 줄며 막 걷힘. 포스터 원 없음(이미 본 대진)
    return {
      ...BASE,
      mode,
      veilAt: 0,
      veilDur: 0,
      dotAt: -1,
      dotDur: 0,
      dotGoAt: 0,
      mountAt: 0,
      ringAt: 0,
      ringDur: 400,
      nameAt: 100,
      nameDur: 300,
      prepAt: 0,
      gate: 800,
      lap: 0,
      gather: 0,
      retire: 0,
      fly: 500,
    };
  }
  if (mode === "again") {
    // 짧은 판: 순서는 같고 머묾만 짧다(링 열림 0.4, 이름 0.3, 공전 0.5, 모임 0.1)
    return { ...BASE, mode, veilAt: 0, veilDur: 260, dotAt: 180, dotDur: 120, dotGoAt: 300, mountAt: 280, ringAt: 480, ringDur: 400, nameAt: 700, nameDur: 300, prepAt: 1000, gate: 1300, lap: 500, gather: 100 };
  }
  // 첫 출발(심사 1 반영): 막은 클릭 즉시 0.3초에 덮이고(위촉장은 막이 다 덮인 뒤 닫힌다), 금 점은 0.26초에 떠 0.38~0.6초에 내려온다.
  // 클릭 뒤 0.5초 안에 첫 움직임. 링 0.6~1.1초, 이름 0.9~1.3초, 관문 1.8초 → 착지 약 3.25초(지금 3.2초보다 줄이지 않는다)
  return { ...BASE, mode, veilAt: 0, veilDur: 300, dotAt: 260, dotDur: 120, dotGoAt: 380, mountAt: 320, ringAt: 600, ringDur: 500, nameAt: 900, nameDur: 400, prepAt: 1300, gate: 1800, lap: 700, gather: 200 };
}

/** 공전 시작 시각: 관문과 대진 도착 중 늦은 쪽 */
export function lapStartAt(plan: LaunchPlan, drawAt: number): number {
  return Math.max(plan.gate, drawAt);
}

/** 날기 시작 시각(나머지 칸이 물러나는 것도 이때). 포스터 원이 다 놓이고 멈춘 뒤. 첫 판 그림 decode가 늦으면 상한(대진 도착 + decodeCap)까지 기다린다.
 *  decodedAt null = 아직 안 끝남(상한까지 기다린다) */
export function flyStartAt(plan: LaunchPlan, lapStart: number, drawAt: number, decodedAt: number | null): number {
  const ready = decodedAt === null ? drawAt + plan.decodeCap : Math.min(decodedAt, drawAt + plan.decodeCap);
  return Math.max(lapStart + plan.lap + plan.gather, ready);
}

/** 착지(첫 판 누르기 가능) 시각 */
export function landAt(plan: LaunchPlan, flyStart: number): number {
  return flyStart + plan.fly;
}

/** 링 칸 수: 1라운드 게임 수(부전승 칸 제외), 최대 16. 4의 배수로 내려 첫 판이 9시·3시에 오게 한다(최소 2) */
export function slotCount(games: number): number {
  const n = Math.min(16, games);
  return n >= 4 ? n - (n % 4) : 2;
}

/** 칸 i의 각도(도). 12시가 0, 시계 방향 */
export function slotAngle(i: number, n: number): number {
  return n === 2 ? 90 + i * 180 : (i * 360) / n; // 두 칸이면 3시·9시
}

/** 칸 i의 중심(링 중심 기준, 반지름 r). 화면 좌표(y 아래가 +) */
export function slotPoint(i: number, n: number, r: number): { x: number; y: number } {
  const a = (slotAngle(i, n) * Math.PI) / 180;
  return { x: round2(Math.sin(a) * r), y: round2(-Math.cos(a) * r) };
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r; // -0을 0으로
}

/** 링에 놓을 후보: 첫 판 a는 9시, b는 3시. 나머지는 1라운드 순서대로 빈 칸을 시계 방향(12시부터)으로 채운다 */
export function ringEntries(bracket: Bracket, first: { a: string; b: string }): string[] {
  const games = bracket.slots.filter((s): s is string => s !== null);
  const n = slotCount(games.length);
  const out: (string | null)[] = Array.from({ length: n }, () => null);
  out[n === 2 ? 1 : (3 * n) / 4] = first.a;
  out[n === 2 ? 0 : n / 4] = first.b;
  const rest = games.filter((id) => id !== first.a && id !== first.b);
  let k = 0;
  // n ≤ 게임 수라 rest가 모자라지 않는다
  for (let i = 0; i < n; i++) if (out[i] === null) out[i] = rest[k++];
  return out as string[];
}

/** 기다리는 점(한 바퀴 waitLap, 12시에서 출발)이 elapsed ms 뒤 있는 자리에서 가장 가까운 칸. 공전은 그 칸부터 시작한다 */
export function lapStartSlot(elapsed: number, waitLap: number, n: number): number {
  if (elapsed <= 0) return 0;
  const turns = (elapsed % waitLap) / waitLap;
  return Math.round(turns * n) % n;
}

/** 칸 i가 놓이기 시작하는 때(공전 시작 기준 ms). 점이 그 칸을 지날 때 */
export function slotDelay(i: number, n: number, startSlot: number, lap: number): number {
  return (((i - startSlot) % n) + n) % n * (lap / n);
}

/** 링 지름·포스터 원 반지름·포스터 폭(px). 화면이 낮거나 좁으면 줄인다(데스크톱 360·236·44, 모바일 208·140·28) */
export function ringGeometry(width: number, height: number): { ring: number; orbit: number; poster: number } {
  if (width <= 640) {
    const s = Math.min(1, (width - 32) / 344);
    return { ring: Math.round(208 * s), orbit: Math.round(140 * s), poster: Math.round(28 * s) };
  }
  const s = Math.min(1, (height * 0.31) / 236);
  return { ring: Math.round(360 * s), orbit: Math.round(236 * s), poster: Math.round(44 * s) };
}
