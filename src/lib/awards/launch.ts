// 출발 3차 D3-15 "포스터 열차"의 열차 움직임(순수 함수). 열차는 -x로 달려 와 선다.
// 각 칸의 x = 멈춘 자리 + trainCar(t, i).dx. 기관차는 i = -1, 화차는 0부터 뒤로.

export const TRAIN = {
  /** 출발 시계(초): 기관차가 남은 거리 d0에서 출발 */
  start: 0.6,
  /** 기관차가 서는 때 */
  stop: 4.1,
  /** 출발 때 기관차까지 남은 거리(m) */
  d0: 150,
  /** 감속 곡선 지수(클수록 끝에서 오래 천천히) */
  power: 2.2,
  /** 제동 뒤 연결기가 부딪히기 시작하는 때와 칸마다 늦어지는 시간 */
  waveAt: 3.55,
  waveStep: 0.045,
  /** 달리는 동안 연결기 하나가 늘어나 있는 길이(m). 부딪히면 0으로 줄며 흔들린다 */
  slack: 0.22,
} as const;

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);

/** 기관차가 멈출 자리까지 남은 거리(m). start 전 d0, stop 뒤 0, 그 사이 단조 감소 */
export function trainTravel(t: number): number {
  const u = clamp01((t - TRAIN.start) / (TRAIN.stop - TRAIN.start));
  return TRAIN.d0 * Math.pow(1 - u, TRAIN.power);
}

/** 연결기 j(기관차와 화차 0 사이가 0)의 늘어난 길이: 달리는 동안 slack, 부딪힌 뒤 감쇠 진동으로 0 */
export function couplerExt(t: number, j: number): number {
  const tj = TRAIN.waveAt + TRAIN.waveStep * j;
  if (t < tj) return TRAIN.slack;
  const tau = t - tj;
  return TRAIN.slack * Math.exp(-tau * 5.5) * Math.cos(tau * 19);
}

/** 칸 i(기관차 -1)의 멈춘 자리에서의 x 차이와 부딪힘 기울기(라디안, z축) */
export function trainCar(t: number, i: number): { dx: number; tilt: number } {
  let dx = trainTravel(t);
  for (let j = 0; j <= i; j++) dx += couplerExt(t, j);
  const tj = TRAIN.waveAt + TRAIN.waveStep * Math.max(i, 0);
  const tau = t - tj;
  const tilt = i < 0 || tau < 0 ? 0 : 0.035 * Math.exp(-tau * 6) * Math.sin(tau * 19);
  return { dx, tilt };
}
