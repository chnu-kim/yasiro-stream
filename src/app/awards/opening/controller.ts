// 오프닝 진행기: 키트 위에서 등록부 안무(Opening)를 실제 앱 흐름에 맞춰 돌린다(무대 AwardsStage가 만든다).
// - 입장 동안은 dormant(키트 숨김, 입장 장면 그대로)
// - start(): 그 순간 무대 카메라에서 출발. 오프닝 시계는 이 진행기가 dt로 올린다(키트 manual)
// - 키트가 아직 준비 중이면 needKitAt에서 시계를 멈춰 기다리고, KIT_WAIT_MAX를 넘으면 onFallback(지금 출발 경로로)
// - 대진(pair)이나 카드 자리(cards)가 없으면 needPairAt부터 시계를 아주 느리게(와이드가 천천히 다가간다)
// - handoffAt에 onHandoff(DOM 카드가 겹쳐 나타나고 캔버스는 물러난다)
import * as THREE from 'three';
import type { OpeningKit, PosterItem } from '../stage/opening';
import { cardSlots, type Opening, type OpeningRun } from './registry';

/** 키트를 기다리는 최대 시간(초). 넘으면 지금 출발 경로로 돌아간다 */
const KIT_WAIT_MAX = 6;
/** 대진을 기다리는 동안 시계 배율 */
const PAIR_WAIT_RATE = 0.12;

export interface OpeningCallbacks {
  onHandoff(): void;
  onFallback(): void;
}

export interface OpeningController {
  readonly running: boolean;
  /** 키트가 준비됐나 */
  readonly ready: boolean;
  start(callbacks: OpeningCallbacks): void;
  /** 첫 판 두 편(게임 id) */
  setPair(ids: readonly [string, string]): void;
  /** 대결 화면 카드 그림 사각형(뷰포트 px) */
  setCards(rects: readonly [DOMRectReadOnly, DOMRectReadOnly]): void;
  /** 대진 실패 등: 입장 대기 장면으로 */
  abort(): void;
  /** 지금 오프닝 시계(초) */
  readonly time: number;
}

export function createOpeningController(op: Opening, kit: OpeningKit, posters: readonly PosterItem[], canvas: HTMLCanvasElement): OpeningController {
  let state: 'dormant' | 'running' | 'ended' = 'dormant';
  let clock = 0;
  let waited = 0;
  let lastNow = 0;
  let kitReady = false;
  let pairSettled = false;
  let handedOff = false;
  let rects: readonly [DOMRectReadOnly, DOMRectReadOnly] | null = null;
  let cbs: OpeningCallbacks | null = null;
  const run: OpeningRun = { pair: null, cards: null, portrait: kit.portrait, from: { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34 } };
  void kit.ready.then(() => {
    kitReady = true;
    // 녹화·확인 도구가 기다리는 표시(화면에는 영향 없음)
    document.documentElement.dataset.awardsOpening = 'ready';
  });
  kit.manual = true;
  kit.choreograph = (_t, k) => {
    if (state !== 'running') op.dormant(k);
    else op.choreograph(clock, k, run);
  };

  const computeCards = () => {
    if (!rects || run.cards) return;
    const cr = canvas.getBoundingClientRect();
    const shift = (r: DOMRectReadOnly) => ({ x: r.x - cr.x, y: r.y - cr.y, width: r.width, height: r.height });
    run.cards = cardSlots(op.path(kit, run), op.handoffAt, [shift(rects[0]), shift(rects[1])], { width: cr.width, height: cr.height }, kit.camera.portraitFov);
  };

  // 무대가 매 프레임 부르는 키트 update 앞에서 오프닝 시계를 올린다(카메라 경로가 같은 시각을 읽게)
  const baseUpdate = kit.update.bind(kit);
  kit.update = (t, dt) => {
    if (state === 'running') {
      let rate = 1;
      if (!kitReady && clock >= op.needKitAt) {
        rate = 0;
        // 프레임이 느려도(dt는 0.05로 잘린다) 실제 시간으로 잰다
        const now = performance.now() / 1000;
        if (waited === 0) waited = now;
        if (now - waited > KIT_WAIT_MAX) {
          state = 'ended';
          cbs?.onFallback();
        }
      } else if (!pairSettled && clock >= op.needPairAt) rate = PAIR_WAIT_RATE;
      else if (pairSettled && run.pair && !run.cards && clock >= op.needPairAt) rate = PAIR_WAIT_RATE;
      // 오프닝 시계는 실제 시간을 따른다(무대 dt는 0.05로 잘려, 무거운 프레임이 이어지면 연출이 늘어졌다). 한 프레임 최대 0.1초.
      // 정지 프레임(dt 1)은 움직이지 않는다
      const now = performance.now();
      const step = lastNow === 0 || dt >= 0.5 ? 0 : Math.min((now - lastNow) / 1000, 0.1);
      lastNow = dt >= 0.5 ? 0 : now;
      clock += step * rate;
      if (run.pair && !run.cards) computeCards();
      if (!handedOff && clock >= op.handoffAt && (pairSettled || rects)) {
        handedOff = true;
        cbs?.onHandoff();
      }
    }
    kit.time = clock;
    baseUpdate(t, dt);
  };

  return {
    get running() {
      return state === 'running';
    },
    get ready() {
      return kitReady;
    },
    get time() {
      return clock;
    },
    start(callbacks) {
      cbs = callbacks;
      const cam = kit.ctx.camera;
      run.portrait = kit.portrait;
      run.from.pos.copy(cam.position);
      run.from.look.copy(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(19.8).add(cam.position));
      run.from.fov = cam.fov;
      run.pair = null;
      run.cards = null;
      clock = 0;
      waited = 0;
      lastNow = 0;
      pairSettled = false;
      handedOff = false;
      rects = null;
      state = 'running';
    },
    setPair(ids) {
      const a = posters.findIndex((p) => p.id === ids[0]);
      const b = posters.findIndex((p) => p.id === ids[1]);
      // 포스터 자리는 객석이 보이기 전까지만 바꾼다(그 뒤면 지금 자리에서 날아온다)
      run.pair = a >= 0 && b >= 0 && a !== b ? [a, b] : null;
      pairSettled = true;
      computeCards();
    },
    setCards(r) {
      rects = r;
      run.cards = null;
      computeCards();
    },
    abort() {
      state = 'dormant';
      kit.camera.path = null;
    },
  };
}
