// 출발 3차 D3-04 '대진표가 바닥에 박힌다' 거친 시안의 순수 계산: 바닥 대진판 배치, 시간표, 끝 카메라.
// 3D 무대(src/app/awards/stage/d3-04.ts)는 이 값만 읽는다.

export interface FloorCard {
  /** 표시 칸 번호(0부터, 짝 p = 칸 2p·2p+1) */
  slot: number;
  /** 카드 가로 가운데 */
  x: number;
  /** 경첩(포스터 아래 변) z. 앞줄은 포스터 위 변이 −z, 뒷줄(flip)은 +z 쪽 */
  z: number;
  flip: boolean;
}

export interface FloorSeg {
  /** 0 = 16강(짝 잇기), 1 = 8강 …, rounds = 우승 받침으로 가는 줄 */
  round: number;
  /** 라운드 안 번호(0부터) */
  match: number;
  kind: 'stub' | 'join';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface FloorLayout {
  cards: FloorCard[];
  segs: FloorSeg[];
  champion: { x: number; z: number };
  rounds: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** 첫 판 짝 번호 */
  firstPair: number;
}

export interface FloorOpts {
  sides: 1 | 2;
  cardW: number;
  cardH: number;
  /** 짝 안 두 카드 사이 */
  gap: number;
  /** 짝과 짝 사이 */
  pairGap: number;
  /** 라운드 한 단 깊이 */
  level: number;
}

type P = { x: number; z: number };

/** n(2의 거듭제곱, 2~16) 칸 대진판. sides 1 = 한 줄(우승 받침은 뒤쪽), 2 = 앞뒤 두 줄(받침은 가운데) */
export function bracketFloorLayout(n: number, o: FloorOpts): FloorLayout {
  const rounds = Math.round(Math.log2(n));
  const sides = n < 8 ? 1 : o.sides;
  const perRow = n / sides;
  const pairs = perRow / 2;
  const pairW = 2 * o.cardW + o.gap;
  const rowW = pairs * pairW + (pairs - 1) * o.pairGap;
  const leafX = (i: number) => {
    const p = Math.floor(i / 2);
    const left = -rowW / 2 + p * (pairW + o.pairGap);
    return left + (i % 2 === 0 ? o.cardW / 2 : o.cardW * 1.5 + o.gap);
  };
  const cards: FloorCard[] = [];
  const segs: FloorSeg[] = [];
  const matchCount = new Array<number>(rounds + 1).fill(0);
  const climb = (leaves: P[], dir: 1 | -1, maxRounds: number): P => {
    let nodes = leaves;
    let r = 0;
    while (nodes.length > 1 && r < maxRounds) {
      const next: P[] = [];
      const z = nodes[0].z + dir * o.level;
      for (let i = 0; i < nodes.length; i += 2) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const m = matchCount[r]++;
        segs.push({ round: r, match: m, kind: 'stub', x1: a.x, z1: a.z, x2: a.x, z2: z });
        segs.push({ round: r, match: m, kind: 'stub', x1: b.x, z1: b.z, x2: b.x, z2: z });
        segs.push({ round: r, match: m, kind: 'join', x1: a.x, z1: z, x2: b.x, z2: z });
        next.push({ x: (a.x + b.x) / 2, z });
      }
      nodes = next;
      r++;
    }
    return nodes[0];
  };

  let champion: P;
  if (sides === 1) {
    const near = o.cardH + rounds * o.level;
    const leaves: P[] = [];
    for (let i = 0; i < n; i++) {
      cards.push({ slot: i, x: leafX(i), z: near, flip: false });
      leaves.push({ x: leafX(i), z: near - o.cardH });
    }
    const root = climb(leaves, -1, rounds);
    champion = { x: root.x, z: root.z - o.level };
    segs.push({ round: rounds, match: 0, kind: 'stub', x1: root.x, z1: root.z, x2: champion.x, z2: champion.z });
  } else {
    // 앞줄(포스터 위 변이 가운데를 향함)과 뒷줄이 각자 준결승까지 오르고, 결승 두 줄이 가운데 받침에서 만난다
    const near = o.cardH + (rounds - 1) * o.level + o.level;
    const front: P[] = [];
    const back: P[] = [];
    for (let i = 0; i < perRow; i++) {
      cards.push({ slot: i, x: leafX(i), z: near, flip: false });
      front.push({ x: leafX(i), z: near - o.cardH });
    }
    for (let i = 0; i < perRow; i++) {
      cards.push({ slot: perRow + i, x: leafX(i), z: -near, flip: true });
      back.push({ x: leafX(i), z: -near + o.cardH });
    }
    const fr = climb(front, -1, rounds - 1);
    const br = climb(back, 1, rounds - 1);
    const fin = rounds - 1;
    segs.push({ round: fin, match: 0, kind: 'stub', x1: fr.x, z1: fr.z, x2: fr.x, z2: 0 });
    segs.push({ round: fin, match: 0, kind: 'stub', x1: br.x, z1: br.z, x2: br.x, z2: 0 });
    champion = { x: 0, z: 0 };
  }
  const xs = cards.map((c) => c.x);
  const zs = [...cards.map((c) => c.z), ...cards.map((c) => (c.flip ? c.z + o.cardH : c.z - o.cardH)), champion.z];
  return {
    cards,
    segs,
    champion,
    rounds,
    bounds: { minX: Math.min(...xs) - o.cardW / 2, maxX: Math.max(...xs) + o.cardW / 2, minZ: Math.min(...zs), maxZ: Math.max(...zs) },
    firstPair: sides === 1 ? Math.max(0, Math.floor(pairs / 2) - 1) : Math.max(0, Math.floor(pairs / 2) - 1),
  };
}

/** 시간표(초, t=0은 '시작하기' 뒤 첫 프레임) */
export const D304 = {
  /** 대진 응답·그림을 기다리는 자리 */
  hold: 0.3,
  dropStart: 0.3,
  dropEvery: 0.2,
  dropDur: 0.5,
  quarter: 2.05,
  semi: 3.0,
  final: 3.3,
  champion: 3.45,
  stand: 3.6,
  standDur: 1.1,
  descendDur: 1.6,
  handoff: 5.3,
} as const;

/** 줄 조각 하나의 켜지는 시각과 길이 */
export function segTiming(seg: FloorSeg, rounds: number, landAt: (pair: number) => number): { start: number; dur: number } {
  const T = D304;
  if (seg.round === 0 && rounds > 1) {
    const land = landAt(seg.match);
    return seg.kind === 'stub' ? { start: land, dur: 0.12 } : { start: land + 0.1, dur: 0.16 };
  }
  if (seg.round >= rounds) return { start: T.champion, dur: 0.18 };
  const fromTop = rounds - 1 - seg.round; // 0 결승, 1 준결승, 2 8강 …
  const base = fromTop === 0 ? T.final : fromTop === 1 ? T.semi : T.quarter;
  const step = fromTop >= 2 ? 0.12 : 0.06;
  const dur = fromTop >= 2 ? 0.3 : 0.16;
  const s = base + seg.match * step;
  return seg.kind === 'stub' ? { start: s, dur } : { start: s + dur * 0.9, dur };
}

/** 대결 화면 카드 그림 칸 크기 비율(awards.module.css .match의 --ch·--cw·--gap 식을 옮김). 끝에서 실제 칸을 재서 다시 맞춘다 */
export function matchCardShape(vw: number, vh: number): { aspect: number; gapRatio: number } {
  if (vw <= 640) {
    const cw = (vw - 24 - 8) / 2;
    const ch = Math.min((cw * 5.6) / 3, vh - 330);
    return { aspect: ch / cw, gapRatio: 8 / cw };
  }
  const ch = Math.min(440, Math.max(260, vh - 64 - 292));
  return { aspect: 4 / 3, gapRatio: 76 / ((ch * 3) / 4) };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 정면(−z)을 보는 카메라가 바닥(floorY)에 선 두 카드(가운데 x, 폭 w)를 화면 칸 a·b에 맞춰 보게 하는 자리.
 *  카드 면은 z = plane. 반환: 카메라 자리와 화면 1px당 월드 길이(k의 역수) */
export function solveFinalCamera(args: {
  vw: number;
  vh: number;
  fovDeg: number;
  a: Rect;
  b: Rect;
  cardW: number;
  cardH: number;
  centerX: number;
  floorY: number;
  plane: number;
}): { x: number; y: number; z: number; pxPerUnit: number } {
  const k = (args.a.w + args.b.w) / 2 / args.cardW;
  const d = args.vh / (2 * Math.tan((args.fovDeg * Math.PI) / 360) * k);
  const mx = (args.a.x + args.a.w / 2 + args.b.x + args.b.w / 2) / 2;
  const my = (args.a.y + args.a.h / 2 + args.b.y + args.b.h / 2) / 2;
  const hWorld = (args.a.h + args.b.h) / 2 / k;
  return {
    x: args.centerX - (mx - args.vw / 2) / k,
    y: args.floorY + hWorld / 2 + (my - args.vh / 2) / k,
    z: args.plane + d,
    pxPerUnit: k,
  };
}
