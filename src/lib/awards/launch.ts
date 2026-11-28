// 심사 시작 연출(출발 A안, 2026-11-28 임시) 시간표와 곡선. 시간은 모두 이 파일 하나에 둔다(초, '시작하기'를 누른 순간이 0).
// 흐름: 위촉장이 닫히고 빛줄기가 먼저 꺼진다 → 카메라가 올라와 링을 정면으로 마주한다 → 무대 불이 내려가고 트로피 머리 빛 한 점만 남는다 →
// 2D 링(LaunchRing)이 3D 아치를 이어받아 아래 틈을 닫는다(정원) → 링 안에 부문 이름 → 대진이 오면 링이 VS 자리로 조여지고 두 카드가 떠오른다.
// 3D는 카메라·조명만 맡고, 조임은 2D가 한다(3D 굵기 보정·1px 맞물림·조임 중 멈춤 위험을 없애려고, 심사 pick.md 접붙이기 1).
// 효과는 awards.module.css, 무대는 stage/createStage.ts, 상태 전이는 AwardsApp.tsx가 이 값을 읽는다.

export type LaunchKind = "full" | "short";

export interface LaunchPlan {
  /** 위촉장이 흐려지며 닫히는 시간. 무대는 그 뒤에 움직인다(닫힘과 상태 변경이 겹치면 닫힘이 한 프레임에 끊겼다) */
  dialogOut: number;
  /** 빛줄기가 꺼지는 시각(dialogOut부터, 카메라·링보다 먼저) */
  beamOff: number;
  /** 카메라 이동 구간 */
  camFrom: number;
  camTo: number;
  /** 무대 불이 내려가는 구간(벽·트로피 몸). camTo에 벽 30%·몸 30%, lightsOut에 0 */
  lightsOut: number;
  /** 2D 링이 3D 아치 위에 겹쳐 나타나는 시각(3D 아치는 이때부터 ringSwap초에 사라진다) */
  ringIn: number;
  ringSwap: number;
  /** 아래 틈이 닫히는 시간(ringIn부터) */
  closeDur: number;
  /** 링을 한 바퀴 훑는 빛 한 점(닫힌 뒤). 0이면 훑지 않는다 */
  sweepDur: number;
  /** 부문 이름이 뜨는 시각 */
  titleIn: number;
  /** 조임을 시작할 수 있는 가장 이른 시각(대진이 늦으면 그만큼 늦어진다) */
  squeezeAt: number;
  /** 조임 길이(링 정면 지름 → VS 40px) */
  squeeze: number;
  /** 아래부터는 조임 시작 기준(초) */
  cardsAfter: number;
  cardsDur: number;
  headAfter: number;
  toolsAfter: number;
  /** 무대(canvas)가 빠지는 구간: 조임과 함께 트로피 머리 빛도 걷힌다 */
  stageOutAfter: number;
  stageOutDur: number;
  /** 2D 링이 VS 자리에 닿아 DOM 링에 넘기는 시각(0.15초 교대) */
  handOffAfter: number;
  /** 무대 언마운트 */
  unmountAfter: number;
  /** 첫 판을 누를 수 있는 시각 */
  readyAfter: number;
}

const FULL: LaunchPlan = {
  dialogOut: 0.25,
  beamOff: 0.7,
  camFrom: 0.25,
  camTo: 1.4,
  lightsOut: 2.0,
  ringIn: 1.4,
  ringSwap: 0.25,
  closeDur: 0.3,
  sweepDur: 0.5,
  titleIn: 1.6,
  squeezeAt: 2.2,
  squeeze: 0.8,
  cardsAfter: 0.35,
  cardsDur: 0.5,
  headAfter: 0.5,
  toolsAfter: 0.85,
  stageOutAfter: 0.05,
  stageOutDur: 0.5,
  handOffAfter: 0.8,
  unmountAfter: 1.0,
  readyAfter: 1.2,
};

/** 같은 세션 두 번째 출발부터(결과 → 다시 하기 → 시작하기). 훑기 없이 짧게 */
const SHORT: LaunchPlan = {
  ...FULL,
  beamOff: 0.55,
  camFrom: 0.25,
  camTo: 0.8,
  lightsOut: 1.1,
  ringIn: 0.8,
  ringSwap: 0.2,
  closeDur: 0.2,
  sweepDur: 0,
  titleIn: 0.9,
  squeezeAt: 1.3,
  squeeze: 0.7,
  cardsAfter: 0.25,
  headAfter: 0.4,
  toolsAfter: 0.7,
  handOffAfter: 0.7,
  unmountAfter: 0.9,
  readyAfter: 0.95,
};

export const LAUNCH_PLANS: Record<LaunchKind, LaunchPlan> = { full: FULL, short: SHORT };

/** 대진 응답 뒤 첫 판 그림 두 장을 기다리는 상한(초). 넘으면 그림 없이 조인다 */
export const DECODE_CAP = 0.4;
/** 조임을 기다린 지 이만큼 지나면 "대진을 뽑는 중…"을 보인다(초) */
export const WAIT_NOTICE_AFTER = 1.2;
/** 대결 화면을 (보이지 않게) 미리 붙이는 가장 이른 시각: 카메라가 선 뒤. 마운트 멈춤이 카메라 이동을 끊지 않게 */
export const MOUNT_NOT_BEFORE = (plan: LaunchPlan) => plan.camTo;
/** 대결 화면을 붙인 뒤 조임까지 최소 간격(초). 늦게 온 대진은 붙이는 멈춤이 조임 첫 프레임을 끊지 않게 한 박자 둔다 */
export const MOUNT_SETTLE = 0.2;
/** 응답이 이만큼 늦으면 실패로 보고 무대를 되돌린다(초) */
export const DRAW_GIVE_UP = 8;
/** 실패해 심사위원석으로 돌아가는 시간(초) */
export const RETURN_DUR = 1.2;

/** 출발 연출 종류: 이 세션에서 출발을 본 적이 있으면 짧게(새로고침하면 다시 길게) */
export function launchKind(seenThisSession: boolean): LaunchKind {
  return seenThisSession ? "short" : "full";
}

export interface LaunchSchedule {
  /** 대결 화면을 붙이는 시각 */
  mountAt: number;
  /** 조임 시작 */
  squeezeAt: number;
  /** 무대 언마운트 */
  unmountAt: number;
  /** 첫 판을 누를 수 있는 시각 */
  readyAt: number;
}

/** 대진과 첫 판 그림이 준비된 시각(readyAt, 초)으로 나머지 시각을 정한다 */
export function launchSchedule(plan: LaunchPlan, readyAt: number): LaunchSchedule {
  const mountAt = Math.max(MOUNT_NOT_BEFORE(plan), readyAt);
  const squeezeAt = Math.max(plan.squeezeAt, mountAt + MOUNT_SETTLE);
  return {
    mountAt,
    squeezeAt,
    unmountAt: squeezeAt + plan.unmountAfter,
    readyAt: squeezeAt + plan.readyAfter,
  };
}

/** 대진 응답 시각(drawAt)과 그림 decode가 끝난 시각(decodedAt, 모르면 null)으로 준비 시각을 정한다. decode는 DECODE_CAP까지만 기다린다 */
export function readyTime(drawAt: number, decodedAt: number | null): number {
  const cap = drawAt + DECODE_CAP;
  return decodedAt === null ? cap : Math.min(cap, Math.max(drawAt, decodedAt));
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0→1 사이를 부드럽게(양끝 속도 0) */
export function easeInOutCubic(x: number): number {
  const k = clamp01(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** 카메라 진행(0~1). 출발은 천천히, 링을 정면으로 마주하고 선다 */
export function cameraProgress(plan: LaunchPlan, t: number): number {
  return easeInOutCubic((t - plan.camFrom) / (plan.camTo - plan.camFrom));
}

export interface StageLights {
  /** 빛줄기 */
  beam: number;
  /** 벽 포스터·금가루·안개 */
  wall: number;
  /** 트로피 몸(키·보조·림·역광·환경 반사·단 금선) */
  body: number;
  /** 3D 아치(2D 링이 이어받으면 0) */
  halo: number;
}

/** 무대 불 배율(평소 = 1). 실패해 되돌아갈 때(back = 되돌기 시작한 시각, 없으면 null)는 RETURN_DUR초에 평소로 돌아온다 */
export function stageLights(plan: LaunchPlan, t: number, back: number | null = null): StageLights {
  const beam = 1 - easeInOutCubic((t - plan.dialogOut) / (plan.beamOff - plan.dialogOut));
  const approach = cameraProgress(plan, t);
  const out = easeInOutCubic((t - plan.camTo) / (plan.lightsOut - plan.camTo));
  const wall = lerp(1, 0.3, approach) * (1 - out);
  const body = lerp(1, 0.3, approach) * (1 - out);
  const halo = 1 - easeInOutCubic((t - plan.ringIn) / plan.ringSwap);
  const lights = { beam, wall, body, halo };
  if (back === null) return lights;
  const r = easeInOutCubic((t - back) / RETURN_DUR);
  const from = stageLights(plan, back);
  return {
    beam: lerp(from.beam, 1, r),
    wall: lerp(from.wall, 1, r),
    body: lerp(from.body, 1, r),
    halo: lerp(from.halo, 1, r),
  };
}

/** 링이 정면에서 차지할 지름(px): 화면 높이 70%, 폭 77%를 넘지 않는다 */
export function frontRingPx(viewW: number, viewH: number): number {
  return Math.round(Math.min(viewH * 0.7, viewW * 0.77));
}

/** 반지름 radius(월드)인 링이 세로 시야각 fovDeg, 화면 높이 viewH에서 지름 ringPx로 보이는 거리 */
export function frontDistance(radius: number, fovDeg: number, viewH: number, ringPx: number): number {
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  return (radius * viewH) / (ringPx * tanHalf);
}

export interface Circle {
  x: number;
  y: number;
  d: number;
}

/** 조임 끝 자리: VS 링이 보이면 그 자리·크기, 안 보이면(모바일: 카드 틈) 두 카드 사이 가운데의 점(d 0) */
export function squeezeTarget(vs: Circle | null, gap: { x: number; y: number } | null, fallback: Circle): Circle {
  if (vs !== null && vs.d > 0) return vs;
  if (gap !== null) return { x: gap.x, y: gap.y, d: 0 };
  return { ...fallback, d: 0 };
}

/** 대기 문구를 보일지: 조임을 기다린 지(지금 t, 조임 가능 시각 plan.squeezeAt) WAIT_NOTICE_AFTER초가 지났고 아직 준비되지 않음 */
export function showWaitNotice(plan: LaunchPlan, t: number, ready: boolean): boolean {
  return !ready && t >= plan.squeezeAt + WAIT_NOTICE_AFTER;
}

/** CSS로 넘길 시각(ms 정수). 기준 시각(from)보다 앞이면 음수(이미 진행된 만큼 애니메이션이 앞서 시작한다) */
export function cssDelay(at: number, from: number): string {
  return `${Math.round((at - from) * 1000)}ms`;
}
