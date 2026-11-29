// 오프닝(시작하기 → 첫 판) 진행 손잡이. AwardsApp이 하나 만들고, 입장 무대(AwardsStage)가 키트를 붙이고,
// 대결 화면(MatchScreen)이 카드 자리를 알려 준다. 안무는 stage/opening/O4-04.ts.
// 흐름: 시작하기 → whenReady(키트 준비, 최대 4초) → start(): 오프닝 시계 출발 → 대진 도착 → pair·카드 자리 → ready →
//   handoffAt에 onHandoff(DOM 카드가 겹쳐 나타남) → +0.6초 onDone(입장 무대 내림).
// 대진이 늦으면 매크로 drift 끝에서 시계가 느려졌다가(멈추지 않음) 준비되면 제 빠르기로 돌아간다.
import type { OpeningKit } from './stage/opening';
import type { CardRect, OpeningRun } from './stage/opening/O4-04';

/** O4-04 시각(초). 안무 모듈을 동적으로 읽기 전에도 쓰려고 여기 둔다(O4-04.ts O4_04와 같은 값) */
export const OPENING_TIMES = { handoffAt: 13.1, holdAt: 11.0, freezeAt: 11.65, doneAfter: 0.6 } as const;

type Choreo = (t: number, kit: OpeningKit, run: OpeningRun) => void;

export class OpeningController {
  kit: OpeningKit | null = null;
  run: OpeningRun = { pair: null, rects: null, ready: false };
  /** 무대가 멈춰 있으면(대기 움직임 멈춤) 다시 돌린다 */
  resumeStage: (() => void) | null = null;
  onHandoff: (() => void) | null = null;
  onDone: (() => void) | null = null;
  private choreo: Choreo | null = null;
  private kitReady = false;
  private waiters: ((ok: boolean) => void)[] = [];
  private phase: 'idle' | 'running' | 'handed' | 'done' = 'idle';

  /** 이음·끝 알림을 받는다. 돌려준 함수로 해제 */
  listen(onHandoff: () => void, onDone: () => void) {
    this.onHandoff = onHandoff;
    this.onDone = onDone;
    return () => {
      this.onHandoff = null;
      this.onDone = null;
    };
  }

  /** 무대가 키트를 만들었을 때 */
  attach(kit: OpeningKit, choreo: Choreo, resumeStage: () => void) {
    this.kit = kit;
    this.choreo = choreo;
    this.resumeStage = resumeStage;
    this.kitReady = false;
    kit.choreograph = null;
    void kit.ready.then(() => {
      if (this.kit !== kit) return;
      this.kitReady = true;
      for (const w of this.waiters.splice(0)) w(true);
    });
  }

  /** 무대가 내려갈 때 */
  detach(kit: OpeningKit) {
    if (this.kit !== kit) return;
    this.kit = null;
    this.choreo = null;
    this.kitReady = false;
    for (const w of this.waiters.splice(0)) w(false);
  }

  get available() {
    return this.kit !== null;
  }

  /** 키트가 준비될 때까지(최대 ms). 키트가 없으면 바로 false */
  whenReady(ms: number): Promise<boolean> {
    if (!this.kit) return Promise.resolve(false);
    if (this.kitReady) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        window.clearTimeout(timer);
        resolve(ok);
      };
      const timer = window.setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== done);
        resolve(false);
      }, ms);
      this.waiters.push(done);
    });
  }

  start() {
    const kit = this.kit;
    const choreo = this.choreo;
    if (!kit || !choreo) return false;
    this.run = { pair: null, rects: null, ready: false };
    this.phase = 'running';
    const T = OPENING_TIMES;
    kit.rate = (t) => {
      if (this.run.ready || t < T.holdAt) return 1;
      return t < T.freezeAt ? 0.2 : 0.03;
    };
    kit.choreograph = (t, k) => {
      choreo(t, k, this.run);
      if (this.phase === 'running' && t >= T.handoffAt) {
        this.phase = 'handed';
        window.setTimeout(() => this.onHandoff?.(), 0);
      }
      if (this.phase === 'handed' && t >= T.handoffAt + T.doneAfter) {
        this.phase = 'done';
        window.setTimeout(() => this.onDone?.(), 0);
      }
    };
    kit.begin();
    this.resumeStage?.();
    return true;
  }

  /** 대진이 오면: 첫 판 두 편의 포스터 인덱스 */
  setPair(pair: [number, number]) {
    this.run.pair = pair;
    this.syncReady();
  }

  /** 대결 화면이 마운트되면: 두 카드 그림 상자(캔버스 = 화면 좌표) */
  setRects(a: CardRect, b: CardRect, vw: number, vh: number) {
    this.run.rects = { a, b, vw, vh };
    this.syncReady();
  }

  private syncReady() {
    this.run.ready = this.run.pair !== null && this.run.rects !== null;
  }

  /** 대진 실패 등: 오프닝을 멈추고 입장 무대로 되돌린다 */
  stop() {
    this.phase = 'idle';
    if (!this.kit) return;
    this.kit.choreograph = null;
    this.kit.rate = null;
    this.kit.stop();
  }
}

export type OpeningPhase = 'off' | 'waiting' | 'running' | 'handoff';
