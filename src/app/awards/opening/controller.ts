// 오프닝(시작하기 → 첫 판) 연결부: React 화면(AwardsApp·SetupScreen·MatchScreen)과 3D 무대(AwardsStage + 오프닝 키트)를 잇는다.
// three를 import하지 않는다(설정 화면 번들에 three가 들어가지 않게). 무대 쪽이 attach로 손잡이를 붙이고,
// 안무는 정해 둔 시각에 신호(mount·handoff·end)를 보낸다. 화면 쪽은 신호를 받아 대결 화면을 붙이고 무대를 걷는다.
import { stillMedia } from '@/lib/awards/media';
import { stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';

/** 대결 카드 그림 상자(뷰포트 px) */
export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(무대 포스터 판 순서). 부문이 달라 판에 없으면 null */
  pair: [number, number] | null;
  /** 대결 카드 그림 상자(왼쪽·오른쪽)와 그때 화면 크기. 대결 화면이 붙기 전에는 null */
  cards: { a: CardRect; b: CardRect; viewW: number; viewH: number } | null;
  /** 대진 응답이 왔는가(오지 않았으면 이음 전 마지막 장면을 늦춰 기다린다) */
  drawn: boolean;
}

export type OpeningSignal = 'mount' | 'handoff' | 'end';

interface StageHandle {
  /** 무대 시계로 오프닝을 출발시킨다 */
  start(): void;
  /** 실패·취소: 오프닝을 멈추고 입장 대기 장면으로 돌아간다 */
  abort(): void;
  /** 모든 상태를 한 번 그려 셰이더·텍스처를 미리 올린다(위촉장이 열려 무대가 흐려 있을 때) */
  prewarm(): void;
}

export class OpeningController {
  /** 오프닝 길이·이음 시각(초). 안무가 정한다 */
  length = 16.5;
  handoffAt = 16.5;
  ready = false;
  /** 지금 대결 화면을 붙여도 되는가(카메라가 거의 서 있는 때). 안무가 매 프레임 정한다 */
  mountOpen = false;
  /** 오프닝 시계(초). 안무가 적는다(확인용) */
  time = 0;
  phase: 'idle' | 'running' | 'done' = 'idle';
  run: OpeningRun = { pair: null, cards: null, drawn: false };
  private stage: StageHandle | null = null;
  private listeners = new Set<(s: OpeningSignal) => void>();
  private readyListeners = new Set<(ready: boolean) => void>();
  private sent = new Set<OpeningSignal>();
  private prewarmed = false;

  attach(handle: StageHandle) {
    this.stage = handle;
    this.phase = 'idle';
    this.sent.clear();
    this.prewarmed = false;
    this.run = { pair: null, cards: null, drawn: false };
  }

  detach() {
    this.stage = null;
    this.setReady(false);
  }

  setReady(on: boolean) {
    if (this.ready === on) return;
    this.ready = on;
    for (const l of this.readyListeners) l(on);
  }

  onReady(l: (ready: boolean) => void) {
    this.readyListeners.add(l);
    return () => void this.readyListeners.delete(l);
  }

  on(l: (s: OpeningSignal) => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  /** 안무가 부른다(신호마다 한 번) */
  signal(s: OpeningSignal) {
    if (this.sent.has(s)) return;
    this.sent.add(s);
    for (const l of this.listeners) l(s);
  }

  prewarm() {
    if (this.prewarmed || !this.ready || this.phase !== 'idle') return;
    this.prewarmed = true;
    this.stage?.prewarm();
  }

  /** 출발. 준비가 안 됐으면 false(부른 쪽이 기다리거나 옛 출발로 간다) */
  start(): boolean {
    if (!this.ready || this.stage === null || this.phase !== 'idle') return false;
    this.phase = 'running';
    this.mountOpen = true;
    this.sent.clear();
    this.run = { pair: null, cards: null, drawn: false };
    this.stage.start();
    return true;
  }

  abort() {
    if (this.phase !== 'running') return;
    this.phase = 'idle';
    this.stage?.abort();
  }

  /** 대진 응답: 첫 판 두 편의 포스터 인덱스(없으면 null) */
  setDrawn(pair: [number, number] | null) {
    this.run.pair = pair;
    this.run.drawn = true;
  }

  /** 대결 화면 카드 그림 상자 */
  setCards(a: CardRect, b: CardRect, viewW: number, viewH: number) {
    this.run.cards = { a, b, viewW, viewH };
  }

  finish() {
    this.phase = 'done';
  }
}

// ── 포스터 판 목록(무대 키트와 대결 화면이 같은 순서를 쓴다) ──

/** 2026년에 한 게임 전부(그림 없는 게임은 이름 칸). 순서 = 무대 포스터 인덱스 */
export function openingPosters(entries: readonly AwardEntry[]) {
  return entries
    .filter((e) => e.divisions.includes('2026'))
    .map((e) => {
      const m = stillMedia(e);
      return { id: e.id, name: e.name, no: e.no, kind: m.kind, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url) };
    });
}
