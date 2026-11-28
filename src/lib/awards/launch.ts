// 출발 연출 C안(카메라 여행, 2026-11-29 시안 v1). '시작하기' 뒤 3D 무대 안의 카메라·조명·재질만으로 첫 판까지 간다.
// ① 트로피 표면 매크로(정체 모를 금 곡면) → ② 한 컷으로 물러남(트로피 → 링 → 포스터 벽) → ③ 벽을 따라 낮게 첫 판 두 칸으로
// → ④ 두 칸만 색, 나머지는 어둠, 정지 → ⑤ 3D 두 포스터가 대결 카드 자리와 맞는 순간 대결 화면(DOM)으로 넘긴다.
// 시간표·시계·배치 계산만 여기(순수). 무대(createStage)와 화면(AwardsApp·SetupScreen)이 같은 값을 쓴다.

export type LaunchKind = 'full' | 'short';

/** 같은 브라우저에서 출발을 한 번 끝까지 봤는가(두 번째부터 짧은 판) */
export const LAUNCH_SEEN_KEY = 'yasiro-awards-launch-seen';

export interface LaunchTimeline {
  /** 제목·버튼이 흐려지는 동안 장면은 그대로. 이 시각에 매크로로 컷(짧은 판은 매크로 없음: -1) */
  macroAt: number;
  /** 물러나기 시작. 대진 응답이 아직이면 시계가 여기서 기다린다(매크로는 계속 미끄러진다) */
  pullAt: number;
  /** 물러남 끝(넓은 화면, 벽 전체) */
  pullEnd: number;
  /** 벽을 따라 첫 판 두 칸으로 */
  wallAt: number;
  /** 카메라 도착(정지) */
  arriveAt: number;
  /** 두 칸에 빛이 모이기 시작(색·밝기), 나머지 벽은 물러난다 */
  gatherAt: number;
  /** 두 칸이 벽에서 나와 대결 카드 자리로 */
  liftAt: number;
  /** 두 칸이 카드 자리에 맞음(정지) */
  liftEnd: number;
  /** 대결 화면으로 넘김(무대 막이 걷히기 시작) */
  handoffAt: number;
  /** 넘김 끝. 무대 막을 내린다 */
  endAt: number;
  /** 건너뛰기 버튼이 보이는 시각 */
  skipAt: number;
}

export const LAUNCH_TIMELINES: Record<LaunchKind, LaunchTimeline> = {
  // 약 14초. 같은 화면 4초 이하: 매크로 3.8 → 물러남 3.4 → 벽 4.0(따라가기·모임) → 정지 0.8 → 넘김 0.6
  full: {
    macroAt: 0.6,
    pullAt: 4.4,
    pullEnd: 7.8,
    wallAt: 7.8,
    arriveAt: 11.8,
    gatherAt: 10.0,
    liftAt: 11.0,
    liftEnd: 12.6,
    handoffAt: 13.4,
    endAt: 14.0,
    skipAt: 2,
  },
  // 재방문 약 2.8초: 매크로·물러남 없이 지금 자리에서 두 칸으로 바로
  short: {
    macroAt: -1,
    pullAt: 0,
    pullEnd: 0,
    wallAt: 0.2,
    arriveAt: 1.9,
    gatherAt: 0.6,
    liftAt: 1.2,
    liftEnd: 2.1,
    handoffAt: 2.3,
    endAt: 2.8,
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

export type LaunchPhase = 'cover' | 'macro' | 'pull' | 'wall' | 'still' | 'handoff' | 'done';

export function launchPhase(t: number, tl: LaunchTimeline): LaunchPhase {
  if (t >= tl.endAt) return 'done';
  if (t >= tl.handoffAt) return 'handoff';
  if (t >= tl.arriveAt && t >= tl.liftEnd) return 'still';
  if (t >= tl.wallAt) return 'wall';
  if (t >= tl.pullAt && tl.pullEnd > tl.pullAt) return 'pull';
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

/** 벽(보이는 칸 수 cols)에서 첫 판 두 칸을 둘 자리: 오른쪽 끝에서 셋째·둘째 칸. 그 앞에 선 카메라 시야에 링·트로피가 들어오지 않는다 */
export function pairColumns(cols: number): [number, number] {
  return [cols - 3, cols - 2];
}
