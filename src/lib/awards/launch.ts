// 출발 연출 C안(카메라 여행, 2026-11-29 시안 v3). '시작하기' 뒤 3D 무대 안의 카메라·조명·재질만으로 첫 판까지 간다.
// ① 클릭한 프레임에 글자를 모두 내리고 객석 조명이 내려간다 → ② 트로피 표면 매크로(곡면이 화면을 채우고 테 → 반사선 1 → 반사선 2 → 역광)
// → ③ 한 번에 물러나 트로피 전체 → 제자리에서 고개를 벽으로(트로피·링이 함께 화면 밖) → 벽을 따라 두 칸
// → ④ 정지 0.6초 전 두 칸 둘레 빛 웅덩이만 남고, 정지 → ⑤ 3D 두 칸이 DOM 카드로 바뀌고 글자가 올라온다(무대는 뒤에 어둡게 남았다가 물러난다).
// 시간표·시계·배치 계산만 여기(순수). 무대(createStage)와 화면(AwardsApp·SetupScreen)이 같은 값을 쓴다.

export type LaunchKind = 'full' | 'short';

/** 같은 브라우저에서 출발을 한 번 끝까지 봤는가(두 번째부터 짧은 판) */
export const LAUNCH_SEEN_KEY = 'yasiro-awards-launch-seen';

export interface LaunchTimeline {
  /** 객석 조명이 내려가는 동안 장면은 그대로. 이 시각에 매크로로 컷(짧은 판은 매크로 없음: -1) */
  macroAt: number;
  /** 매크로 비트: 테 → 반사선 1 → 반사선 2 → 역광이 켜지는 시각(짧은 판은 없음). 컷 뒤 0.6초는 밝기가 내려가기만 한다 */
  beats: readonly number[];
  /** 물러나기 시작(여기서부터 도착까지 카메라는 한 줄로 움직인다). 대진 응답이 아직이면 시계가 여기서 기다린다 */
  pullAt: number;
  /** 무대 조명이 오르기 시작(트로피 전체가 화면에 들어온 뒤. 머리가 화면을 채운 채 밝아지지 않게) */
  lightsAt: number;
  /** 벽·두 칸 스포트라이트가 오르기 시작(트로피가 화면을 떠나기 전에 먼저) */
  gatherAt: number;
  /** 초점이 트로피에서 포스터로 넘어가는 구간 */
  focusAt: number;
  focusEnd: number;
  /** 두 칸 둘레 빛 웅덩이만 남고 나머지 벽이 어둠으로 물러난다(정지 0.6초 전) */
  poolAt: number;
  /** 카메라 정지(두 칸이 카드 자리에 맞음) */
  arriveAt: number;
  /** 정지 뒤: 3D 두 칸이 DOM 카드로 바뀌고 Nav·제목·이름이 올라온다(무대는 대결 화면 뒤에 어둡게 남는다) */
  handoffAt: number;
  /** 대결 화면 뒤에 남은 무대가 천천히 물러난다 */
  fadeAt: number;
  /** 막을 내린다 */
  endAt: number;
  /** 건너뛰기 버튼이 보이는 시각 */
  skipAt: number;
}

/** 대결 화면 글자가 올라오는 시간(CSS와 같은 값) */
export const HANDOFF_FADE = 0.8;
/** 뒤에 남은 무대가 물러나는 시간(CSS와 같은 값) */
export const STAGE_FADE = 1.2;

// 출발 3차 D3-03(추첨 케이지): 트로피가 가라앉고 금 와이어 케이지가 올라와 돌다가 멈추고 두 장을 배출한다.
// 필드는 기존 이름을 빌려 쓴다: pullAt = 대기(응답이 늦으면 회전하며 기다림), gatherAt = 대진 16장 점등, poolAt = 배출 시작.
const CAGE_TL: LaunchTimeline = {
  macroAt: -1,
  beats: [],
  pullAt: 2.6,
  lightsAt: 1.0,
  gatherAt: 2.6,
  focusAt: 3.2,
  focusEnd: 3.8,
  poolAt: 3.85,
  arriveAt: 5.6,
  handoffAt: 5.7,
  fadeAt: 6.3,
  endAt: 7.5,
  skipAt: 1,
};
export const LAUNCH_TIMELINES: Record<LaunchKind, LaunchTimeline> = { full: CAGE_TL, short: CAGE_TL };

/** 케이지 연출 시각(초). t=0 '시작하기' */
export const CAGE = {
  /** 트로피가 가라앉고 케이지가 올라오는 구간 */
  riseFrom: 0,
  riseTo: 1.0,
  /** 회전이 붙는 구간(가속) */
  spinFrom: 0.55,
  spinFull: 1.3,
  /** 대진 16장 점등·나머지 회색으로 가라앉음 */
  pickFrom: 2.6,
  pickTo: 3.3,
  /** 감속 정지 */
  decelFrom: 3.2,
  decelTo: 3.8,
  /** 배출 문 열림 */
  doorFrom: 3.55,
  doorTo: 3.85,
  /** 두 장 배출: k번째 장 시작 = dropAt + k * dropGap */
  dropAt: 3.85,
  dropGap: 0.18,
  fall: 0.18,
  slide: 0.8,
  flip: 0.3,
  settle: 0.25,
  /** 두 장이 받침에 선 시각(= 타임라인 arriveAt) */
  arriveAt: 5.6,
  /** 회전 속도(rad/s) */
  speed: 2.6,
} as const;

/** ∫0^x smootherstep */
function smootherInt(x: number): number {
  const k = Math.min(1, Math.max(0, x));
  return k * k * k * k * (k * k - 3 * k + 2.5);
}

/** 회전 진행 시간(가속·감속을 적분한 '전속력 초'). raw - t(대기로 밀린 시간)만큼 전속력으로 더 돈다 */
export function cageSpinTime(t: number, raw: number = t): number {
  const ra = CAGE.spinFull - CAGE.spinFrom;
  const de = CAGE.decelTo - CAGE.decelFrom;
  const xr = span(t, CAGE.spinFrom, CAGE.spinFull);
  const xd = span(t, CAGE.decelFrom, CAGE.decelTo);
  return ra * smootherInt(xr) + Math.max(0, Math.min(t, CAGE.decelFrom) - CAGE.spinFull) + de * (xd - smootherInt(xd)) + Math.max(0, raw - t);
}

function hash(i: number, k: number): number {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export interface CagePose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

/**
 * 케이지 안 카드 i의 자리(케이지 중심 기준, 회전하지 않는 좌표). angle = 드럼 각(rad), sink = 회색 카드가 바닥에 가라앉은 정도(0~1),
 * lift = 대진 카드가 위쪽 띠로 떠오른 정도(0~1), r = 케이지 반지름. 카드가 살 밖으로 나가지 않게 반지름 r - margin 안에 둔다
 */
export function cageTumble(i: number, angle: number, sink: number, lift: number, r: number, margin = 0.85): CagePose {
  const a = hash(i, 1);
  const b = hash(i, 2);
  const c = hash(i, 3);
  const d = hash(i, 4);
  const inner = r - margin;
  const rad = inner * (0.35 + 0.65 * a);
  // 드럼과 함께 끌려 올라갔다가(앞쪽) 떨어진다: 카드마다 다른 속도로 x축을 돈다 + 중력 쪽으로 처짐
  const th = angle * (0.55 + 0.6 * b) + c * Math.PI * 2;
  let x = (d * 2 - 1) * inner * 0.7 + Math.sin(angle * 0.9 + i) * 0.25;
  let y = Math.cos(th) * rad - 0.25 * inner * (1 + Math.cos(th)) * 0.5;
  let z = Math.sin(th) * rad;
  // 대진 카드: 가운데 높이 띠로(살 사이로 잘 보이게)
  const ly = 0.2 * inner + Math.sin(angle * 0.7 + i * 1.7) * 0.35 * inner;
  y += (ly - y) * lift * 0.6;
  // 회색 카드: 바닥 더미
  const px = (d * 2 - 1) * inner * 0.55;
  const pz = (c * 2 - 1) * inner * 0.35;
  const py = -inner * 0.82 + 0.3 * a;
  x += (px - x) * sink;
  y += (py - y) * sink;
  z += (pz - z) * sink;
  const len = Math.hypot(x, y, z);
  if (len > inner) {
    x *= inner / len;
    y *= inner / len;
    z *= inner / len;
  }
  const spinK = 1 - sink;
  return {
    x,
    y,
    z,
    rx: (angle * (1.1 + b) + a * 6) * spinK + (-Math.PI / 2 + (a - 0.5) * 0.5) * sink,
    ry: (angle * (0.7 * c - 0.35) + d * 6) * spinK + d * 6 * sink,
    rz: (angle * 0.5 * (a - 0.5) + b * 6) * spinK + (b - 0.5) * 0.4 * sink,
  };
}

/** 대결 화면 뒤에 남은 무대가 물러나는 시간(초). CSS --launch-fade */
export function launchFade(kind: LaunchKind): number {
  const tl = LAUNCH_TIMELINES[kind];
  return Math.round((tl.endAt - tl.fadeAt) * 100) / 100;
}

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

export type LaunchPhase = 'cover' | 'macro' | 'travel' | 'handoff' | 'fade' | 'done';

export function launchPhase(t: number, tl: LaunchTimeline): LaunchPhase {
  if (t >= tl.endAt) return 'done';
  if (t >= tl.fadeAt) return 'fade';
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

/**
 * 매크로 빛 예산(v4). 어두운 광택 금: 깊은 그늘 위에 가는 반사선만. 띠 조명 세기는 strip(실제 광원 세기)에 곱하는 몫,
 * env는 반사 환경 배율. 비트마다 한 단씩 오르기만 한다(켜진 빛은 꺼지지 않는다).
 * v3는 띠 80·환경 0.66까지 올라 화면 왼쪽 절반이 하얗게 탔다(t10 0.93). 반사선은 작은 면적만 밝게, 화면 평균은 낮게
 */
export const MACRO_LIGHT = {
  /** 띠 조명 세기(RectAreaLight intensity) */
  strip: 0.32,
  /** 반사 환경: 컷 순간 거의 0(어둠에서 시작) + 비트마다 더하는 값 */
  envBase: 0.005,
  envSteps: [0.008, 0.01, 0.01, 0.018] as readonly number[],
  /** 넓은 조명판 몫(띠 세기에 곱한다) */
  sheen: 0.09,
  /** 넷째 비트 역광(점광원 세기) */
  back: 0.35,
} as const;

export interface MacroLevels {
  /** 띠 조명 셋: 테(곡면 경계) · 반사선 1 · 반사선 2. 0~1 */
  rim: number;
  line1: number;
  line2: number;
  /** 넓은 조명판(곡면 전체의 낮은 결) 0~1 */
  sheen: number;
  /** 반사 환경 배율 */
  env: number;
  /** 역광 세기 */
  back: number;
}

/** 매크로 시각 t(무대 경과, 초)의 빛. 비트 0 테 → 1 반사선 1 → 2 반사선 2 → 3 역광. 모든 값이 t에 대해 줄지 않는다 */
export function macroLevels(t: number, tl: LaunchTimeline): MacroLevels {
  const b = [0, 1, 2, 3].map((k) => beatLevel(t, tl, k));
  const env = MACRO_LIGHT.envSteps.reduce((sum, w, k) => sum + w * b[k], MACRO_LIGHT.envBase);
  return { rim: b[0], line1: 0.8 * b[1], line2: 0.7 * b[2], sheen: MACRO_LIGHT.sheen * (0.3 * b[0] + 0.2 * b[1] + 0.2 * b[2] + 0.3 * b[3]), env, back: MACRO_LIGHT.back * b[3] };
}

/**
 * 두 칸 둘레 빛 웅덩이: 스포트라이트 바깥 빛이 이웃 칸에 번져 거리(칸 단위)에 따라 떨어진다.
 * floor = 멀리 있는 칸이 남기는 몫(어둠 속에서도 색은 그대로, 빛만 낮다), sigma = 번지는 폭(칸)
 */
export function poolFalloff(dx: number, dy: number, sigma: number, floor: number): number {
  const k = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
  return floor + (1 - floor) * k;
}

/** 벽 칸에 그릴 게임: 첫 판 두 게임(banned)이면 stride칸씩 건너 다른 게임으로(같은 그림이 벽에 또 나오지 않게) */
export function avoidItems(item: number, banned: readonly number[], n: number, stride = 5): number {
  if (item < 0 || n <= banned.length || !banned.includes(item)) return item;
  for (let j = 1; j < n; j++) {
    const c = (item + stride * j) % n;
    if (!banned.includes(c)) return c;
    if (c === item) break; // stride가 n과 서로소가 아니면 한 바퀴가 짧다
  }
  let k = (item + 1) % n;
  while (banned.includes(k)) k = (k + 1) % n;
  return k;
}

/**
 * 시각 → 경로 매개변수(0~1). knots는 (시각, 매개변수) 쌍(둘 다 늘어나는 순). 사이를 단조 3차 에르미트(Fritsch–Carlson)로 잇는다:
 * 속도가 끊기지 않고, 양 끝은 속도 0(출발·정지가 부드럽다), 중간 매듭에서 멈추지 않는다.
 * 매듭으로 "어느 시각에 경로의 어느 점"을 정한다(넓은 화면 뒤 고개를 돌리는 동안 카메라가 거의 서 있게).
 */
export function knotProgress(t: number, knots: readonly (readonly [number, number])[]): number {
  const n = knots.length;
  if (n === 0) return 0;
  if (t <= knots[0][0]) return knots[0][1];
  if (t >= knots[n - 1][0]) return knots[n - 1][1];
  const d: number[] = [];
  for (let k = 0; k < n - 1; k++) d.push((knots[k + 1][1] - knots[k][1]) / (knots[k + 1][0] - knots[k][0]));
  const m: number[] = knots.map((_, k) => (k === 0 || k === n - 1 ? 0 : d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2));
  for (let k = 0; k < n - 1; k++) {
    if (d[k] === 0) {
      m[k] = 0;
      m[k + 1] = 0;
      continue;
    }
    const a = m[k] / d[k];
    const b = m[k + 1] / d[k];
    const r = a * a + b * b;
    if (r > 9) {
      const s = 3 / Math.sqrt(r);
      m[k] = s * a * d[k];
      m[k + 1] = s * b * d[k];
    }
  }
  let k = 0;
  while (t > knots[k + 1][0]) k++;
  const h = knots[k + 1][0] - knots[k][0];
  const x = (t - knots[k][0]) / h;
  const x2 = x * x;
  const x3 = x2 * x;
  return (
    (2 * x3 - 3 * x2 + 1) * knots[k][1] + (x3 - 2 * x2 + x) * h * m[k] + (-2 * x3 + 3 * x2) * knots[k + 1][1] + (x3 - x2) * h * m[k + 1]
  );
}

/** 카메라 경로 매듭(6점 경로의 각 점에 닿는 시각). 첫 방문: 매크로 끝 → 물러남 → 트로피 전체(넓은 화면) → 제자리에서 고개 돌림 → 벽 앞 → 두 칸 */
export function travelKnots(tl: LaunchTimeline, kind: LaunchKind): [number, number][] {
  const a = tl.pullAt;
  const z = tl.arriveAt;
  if (kind === 'full') {
    return [
      [a, 0],
      [a + 1.2, 0.2],
      [a + 2.3, 0.4],
      [a + 4.0, 0.6],
      [a + 4.0 + (z - a - 4.0) * 0.45, 0.8],
      [z, 1],
    ];
  }
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => [a + (z - a) * u, u] as [number, number]);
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
