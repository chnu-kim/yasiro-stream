// 출발 연출 C안(카메라 여행, 2026-11-29 시안 v2). '시작하기' 뒤 3D 무대 안의 카메라·조명·재질만으로 첫 판까지 간다.
// ① 객석 조명이 내려간다 → ② 트로피 표면 매크로(어둠에서 테 → 반사선 1 → 반사선 2 → 실루엣, 1초에 하나씩)
// → ③ 한 번에 물러나며 옆으로 흘러 벽으로(넓은 화면에서 멈추지 않는다) → ④ 두 칸에 조명이 모이고 카메라가 카드 자리에서 멈춘다
// → ⑤ 멈추기 0.3초 전부터 대결 화면(DOM)이 0.8초에 걸쳐 올라오고, VS 링이 마지막 한 비트.
// 시간표·시계·배치 계산만 여기(순수). 무대(createStage)와 화면(AwardsApp·SetupScreen)이 같은 값을 쓴다.

export type LaunchKind = 'full' | 'short';

/** 같은 브라우저에서 출발을 한 번 끝까지 봤는가(두 번째부터 짧은 판) */
export const LAUNCH_SEEN_KEY = 'yasiro-awards-launch-seen';

export interface LaunchTimeline {
  /** 객석 조명이 내려가는 동안 장면은 그대로. 이 시각에 매크로로 컷(짧은 판은 매크로 없음: -1) */
  macroAt: number;
  /** 매크로 비트: 테 → 반사선 1 → 반사선 2 → 실루엣이 켜지는 시각(짧은 판은 없음) */
  beats: readonly number[];
  /** 물러나기 시작(여기서부터 도착까지 카메라는 한 줄로 움직인다). 대진 응답이 아직이면 시계가 여기서 기다린다 */
  pullAt: number;
  /** 두 칸에 조명이 모이기 시작(나머지 벽은 0.25로 물러난다) */
  gatherAt: number;
  /** 초점이 트로피에서 포스터로 넘어가는 구간 */
  focusAt: number;
  focusEnd: number;
  /** 대결 화면(DOM)이 올라오기 시작. 카메라 정지 0.3초 전 */
  handoffAt: number;
  /** 카메라 정지(두 칸이 카드 자리에 맞음) */
  arriveAt: number;
  /** 막을 내린다(DOM 0.8초 + VS 링 한 비트 뒤) */
  endAt: number;
  /** 건너뛰기 버튼이 보이는 시각 */
  skipAt: number;
}

/** 대결 화면이 올라오는 시간(CSS와 같은 값) */
export const HANDOFF_FADE = 0.8;

export const LAUNCH_TIMELINES: Record<LaunchKind, LaunchTimeline> = {
  // 약 12초. 같은 화면 4초 이하: 암전 0.7 → 매크로 3.7(1초마다 새 빛) → 물러남·벽 6.4(트로피 → 링 → 벽 → 두 칸, 모양이 계속 바뀐다)
  full: {
    macroAt: 0.7,
    beats: [0.9, 1.9, 2.9, 3.9],
    pullAt: 4.4,
    gatherAt: 8.2,
    focusAt: 8.4,
    focusEnd: 9.4,
    handoffAt: 10.5,
    arriveAt: 10.8,
    endAt: 12.0,
    skipAt: 2,
  },
  // 재방문 약 2.9초: 매크로 없이 지금 자리에서 트로피 오른쪽으로 크게 돌아 두 칸으로
  short: {
    macroAt: -1,
    beats: [],
    pullAt: 0,
    gatherAt: 0.4,
    focusAt: 0,
    focusEnd: 0,
    handoffAt: 1.5,
    arriveAt: 1.8,
    endAt: 2.9,
    skipAt: 2,
  },
};

export function launchKind(seen: boolean): LaunchKind {
  return seen ? 'short' : 'full';
}

/**
 * 무대 경과 시간(raw) → 연출 시각. 대진 응답(pairAt, 받은 무대 경과 시각)이 pullAt 전에 오면 그대로,
 * 늦으면 pullAt에서 기다렸다가 받은 순간부터 이어 간다. 아직 없으면 pullAt에 머문다.
 */
export function launchClock(raw: number, pairAt: number | null, tl: LaunchTimeline): number {
  const hold = tl.pullAt;
  if (pairAt === null) return Math.min(raw, hold);
  if (pairAt <= hold || raw <= hold) return raw;
  return Math.max(hold, raw - (pairAt - hold));
}

export type LaunchPhase = 'cover' | 'macro' | 'travel' | 'handoff' | 'done';

export function launchPhase(t: number, tl: LaunchTimeline): LaunchPhase {
  if (t >= tl.endAt) return 'done';
  if (t >= tl.handoffAt) return 'handoff';
  if (t >= tl.pullAt) return 'travel';
  if (tl.macroAt >= 0 && t >= tl.macroAt) return 'macro';
  return 'cover';
}

/** 0~1 구간 진행(밖은 0·1로 자른다) */
export function span(t: number, from: number, to: number): number {
  if (to <= from) return t >= to ? 1 : 0;
  return Math.min(1, Math.max(0, (t - from) / (to - from)));
}

/** 양 끝에서 속도·가속도가 0인 5차 곡선 */
export function smootherstep(x: number): number {
  const k = Math.min(1, Math.max(0, x));
  return k * k * k * (k * (k * 6 - 15) + 10);
}

/** 카메라 진행: 출발은 부드럽게, 끝은 길게 내려앉는다(마지막 구간이 smootherstep보다 길다. 급정거 없이) */
export function glide(x: number): number {
  return smootherstep(Math.pow(Math.min(1, Math.max(0, x)), 0.75));
}

/** 매크로 비트 k번째 빛의 세기(0~1): 켜지는 데 0.5초, 한 번 켜지면 꺼지지 않는다(밝기는 오르기만) */
export function beatLevel(t: number, tl: LaunchTimeline, k: number): number {
  const at = tl.beats[k];
  return at === undefined ? 0 : smootherstep(span(t, at, at + 0.5));
}

/** 3차 베지어 한 축 */
export function bezier(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const v = 1 - u;
  return v * v * v * p0 + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * p3;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * 카드 자리(px, 무대 캔버스 기준)에 3D 포스터(높이 tileH)가 꼭 맞으려면 카메라 앞 어디에 두어야 하나.
 * 카메라는 수평으로 정면을 본다. 반환: 카메라에서 앞으로 거리(distance), 오른쪽·위로 비킨 거리(right, up, 월드 단위).
 */
export function cardPlacement(rect: Rect, view: { width: number; height: number }, fovDeg: number, tileH: number): { distance: number; right: number; up: number } {
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const distance = (tileH * view.height) / (2 * rect.height * tanHalf);
  const perPx = (2 * distance * tanHalf) / view.height; // 그 거리에서 화면 1px의 월드 길이
  const cx = rect.left + rect.width / 2 - view.width / 2;
  const cy = view.height / 2 - (rect.top + rect.height / 2);
  return { distance, right: cx * perPx, up: cy * perPx };
}

export interface PairTile {
  /** 두 칸 가운데에서 오른쪽·위로 비킨 거리(월드) */
  dx: number;
  dy: number;
  /** 칸 크기(월드) */
  w: number;
  h: number;
}

/**
 * 첫 판 두 칸을 벽 안에 처음부터 대결 카드와 같은 간격·크기로 놓는다(벽에서 끌어내지 않는다).
 * 카드 a의 높이를 tileH로 두고 같은 비율로 나머지를 정한다. 같은 평면을 정면에서 보면 비율이 그대로 화면에 옮겨진다.
 */
export function pairLayout(a: Rect, b: Rect, tileH: number): [PairTile, PairTile] {
  const k = tileH / a.height;
  const mx = (a.left + a.width / 2 + b.left + b.width / 2) / 2;
  const my = (a.top + a.height / 2 + b.top + b.height / 2) / 2;
  const one = (r: Rect): PairTile => ({
    dx: (r.left + r.width / 2 - mx) * k,
    dy: (my - (r.top + r.height / 2)) * k,
    w: r.width * k,
    h: r.height * k,
  });
  return [one(a), one(b)];
}

/** 두 칸 한가운데(px) */
export function pairCenter(a: Rect, b: Rect): Rect {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  const right = Math.max(a.left + a.width, b.left + b.width);
  const bottom = Math.max(a.top + a.height, b.top + b.height);
  return { left, top, width: right - left, height: bottom - top };
}

/** 벽(보이는 칸 수 cols, 전체 각 span rad)에서 첫 판 자리: 가운데에서 오른쪽으로 angle rad(소수 칸). 세트 끝이 보이지 않는 벽 폭 안 */
export function pairColumn(cols: number, spanRad: number, angle: number): number {
  return (cols - 1) / 2 + (angle * cols) / spanRad;
}
