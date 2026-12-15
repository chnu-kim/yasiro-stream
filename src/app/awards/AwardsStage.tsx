'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';
import NomineeOrbit from './NomineeOrbit';
import type { ResultFrame } from '@/lib/awards/result';
import type { Stage, StageContext, StageIntro, StageItem } from './stage/createStage';
import type { OpeningKit } from './stage/opening';
import type { OpeningRun } from './stage/opening/O5app';
import styles from './awards.module.css';

// 입장 화면 배경의 3D 무대(Three.js). 장면 모듈은 여기서만 동적 import한다(three는 /awards 번들에만).
// WebGL을 못 쓰거나 불러오기에 실패하면 CSS 궤도(NomineeOrbit)로 대신하고, 그때도 onReady를 불러 자막이 진행되게 한다.
// skipKey가 바뀌면 입장 연출을 건너뛰고, paused면 대기 움직임을 멈춘다(WCAG 2.2.2). 진행 중에 동작 줄이기가 켜지면 완성 장면으로 멈춘다.
// onOpening을 주면 오프닝 키트(트로피 근접·올해 92편, stage/opening)를 같은 무대에 얹는다. 키트 준비(12~15초)는 입장 연출 동안 지나가고,
// 준비되면 셰이더를 미리 만든 뒤 손잡이(OpeningApi)를 건넨다. 입장 동안 키트는 숨어 있다(입장 장면은 그대로).
// 장식이라 aria-hidden이고 버튼·모달은 그대로 HTML이다.
const MAX = 200; // 벽 띠가 흐르며 올해 한 게임(그림 있는 후보 전부)을 차례로 보인다. 96이면 운영 133편 중 37편이 빠졌다(11-27). 모바일은 createStage가 24개로 줄인다

/** 오프닝(시작하기 → 첫 판) 손잡이 */
export interface OpeningApi {
  /** 시작하기 순간부터 오프닝을 돌린다 */
  begin(): void;
  /** 첫 판 두 편(대진이 오면) */
  setPair(ids: [string, string]): void;
  /** 대결 화면 카드 그림 자리(px, 화면 기준) */
  setCards(rects: { x: number; y: number; w: number; h: number; lift?: () => number }[]): void;
  /** 오프닝 시계(초). 대진이 늦으면 와이드에서 느려진다 */
  time(): number;
  handoffAt: number;
  pickableAt: number;
  /** 대결 화면을 숨긴 채 얹는 오프닝 시각(초). 화면이 검은 동안이라 마운트 멈춤이 보이지 않는다 */
  mountAt: number;
  /** 들어가기 검은 막(SetupScreen의 data-opening-veil 대화상자): 다 덮인 때(위촉장을 닫는다)·다 걷힌 때(막을 닫는다), 초 */
  veil: { black: number; end: number };
  /** 대진 실패: 입장 대기 장면으로 */
  abort(): void;
}

/** 결과 무대 미리 만들기(결승 대결 동안). 결과 화면이 붙는 순간 무대를 새로 만들면 화면이 약 0.5초 멈추고 검게 비었다
 *  (2026-12-15 운영 녹화). 우승작 없이 화면 밖에서 만들어 그림·셰이더 예열까지 끝내 두고, 결과 화면의 AwardsStage가 캔버스째 넘겨받아
 *  우승작만 넣는다. 한 번에 하나, 쓰지 않으면 dropResultStage로 정리한다 */
interface Prebuilt {
  canvas: HTMLCanvasElement;
  host: HTMLDivElement;
  stage: Promise<Stage | null>;
  /** 넘겨받은 쪽이 채운다(무대 콜백은 만들 때 정해지므로 여기를 거친다) */
  cb: { onReady?: () => void; onHeroImage?: (ok: boolean, at?: number) => void };
  disposed: boolean;
}
let prebuilt: Prebuilt | null = null;

function stageItems(entries: readonly AwardEntry[]): StageItem[] {
  return orbitItems(entries, MAX).map((it) => ({ id: it.id, url: stageTextureUrl(it.url) }));
}

/** 결과 장면 우승작 그림(무대 텍스처 주소·현장 사진 여부). 그림 없는 게임은 null */
function heroStageItem(entry: AwardEntry): StageItem | null {
  const it = orbitItems([entry], 1)[0];
  return it === undefined ? null : { id: it.id, url: stageTextureUrl(it.url), photo: stillMedia(entry).kind === 'photo' };
}

/** 결과 화면과 같은 연출 방식(ResultScreen: 동작 줄이기면 완성 장면, 아니면 짧은 연출) */
function resultIntro(): StageIntro {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'short';
}

export function prebuildResultStage(entries: readonly AwardEntry[], finalists: readonly AwardEntry[] = []): void {
  if (prebuilt !== null) return;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  // 결과 화면 무대 자리(.ceremony: 화면 전체, 최소 높이 560px)와 같은 크기로, 보이지 않게
  host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:max(100dvh,560px);opacity:0;pointer-events:none;z-index:-1;overflow:hidden';
  const canvas = document.createElement('canvas');
  canvas.className = styles.stageCanvas;
  host.appendChild(canvas);
  document.body.appendChild(host);
  const cb: Prebuilt['cb'] = {};
  const self: Prebuilt = {
    canvas,
    host,
    cb,
    disposed: false,
    stage: import('./stage/createStage')
      .then(({ createStage }) => {
        if (self.disposed) return null;
        return createStage(canvas, {
          items: stageItems(entries),
          intro: resultIntro(),
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          compact: window.matchMedia('(max-width: 640px)').matches,
          awaitHero: true,
          heroCandidates: finalists.map(heroStageItem).filter((it) => it !== null),
          onReady: () => cb.onReady?.(),
          onHeroImage: (ok, at) => cb.onHeroImage?.(ok, at),
        });
      })
      .catch(() => null),
  };
  prebuilt = self;
}

function killPrebuilt(p: Prebuilt): void {
  p.disposed = true;
  void p.stage.then((st) => st?.dispose());
  p.host.remove();
}

/** 넘겨받은 무대의 캔버스를 host로 옮기고 콜백을 잇는다 */
function adoptPrebuilt(p: Prebuilt, host: HTMLElement, cb: Prebuilt['cb']): void {
  host.appendChild(p.canvas);
  p.host.remove();
  p.cb.onReady = cb.onReady;
  p.cb.onHeroImage = cb.onHeroImage;
}

/** 미리 만든 결과 무대를 버린다(처음으로 돌아감 등) */
export function dropResultStage(): void {
  const p = prebuilt;
  if (p === null) return;
  prebuilt = null;
  killPrebuilt(p);
}

/** 결과 화면이 미리 만든 무대를 가져간다(없으면 null) */
function takeResultStage(): Prebuilt | null {
  const p = prebuilt;
  prebuilt = null;
  return p;
}

export default function AwardsStage({
  entries,
  intro,
  launching,
  skipKey,
  paused,
  onReady,
  hero,
  heroHandoff = false,
  heroFrame,
  onHeroImage,
  onOpening,
}: {
  entries: readonly AwardEntry[];
  intro: StageIntro;
  launching: boolean;
  skipKey: number;
  paused: boolean;
  onReady: () => void;
  /** 결과 화면: 내가 고른 우승작(단 가운데 포스터, 링 꼭대기 트로피). 없으면 입장 장면 */
  hero?: AwardEntry;
  /** 결과 화면: 결승 카드 그림이 포스터 자리로 커져 오는 중(ResultScreen이 넘겨받음). 무대는 닿을 때까지 포스터를 켜지 않는다 */
  heroHandoff?: boolean;
  /** 결과 화면 배치(ResultScreen이 글자 높이를 재서 정한다). 무대는 포스터를 이 자리에 맞춘다 */
  heroFrame?: ResultFrame | null;
  /** 우승작 그림: 못 읽으면 (false), 읽으면 (true, 나타나기 시작한 무대 시각). 무대를 못 띄우면 (false) */
  onHeroImage?: (ok: boolean, at?: number) => void;
  /** 주면 오프닝 키트를 얹고, 준비되면 손잡이를 건넨다(입장 화면에서만). 무대가 없어지면 null */
  onOpening?: (api: OpeningApi | null) => void;
}) {
  const heroItem = useMemo(() => {
    if (hero === undefined) return undefined;
    const it = heroStageItem(hero);
    return it === null ? null : { ...it, ...(heroHandoff ? { handoff: true } : {}) };
  }, [hero, heroHandoff]);
  // 결과 장면: 우승작은 벽에 걸지 않는다(주인공이 벽에 한 번 더 나왔다, 결과 3차 심사 1의 6)
  const heroId = hero?.id;
  const items = useMemo(
    () => orbitItems(heroId === undefined ? entries : entries.filter((e) => e.id !== heroId), MAX).map((it) => ({ id: it.id, url: stageTextureUrl(it.url) })),
    [entries, heroId],
  );
  // 오프닝 92편: 올해 후보 전부(그림 없는 게임은 이름 칸)
  const posters = useMemo(
    () =>
      entries.map((e) => {
        const m = stillMedia(e);
        return { id: e.id, name: e.name, no: e.no, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url) };
      }),
    [entries],
  );
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const readyRef = useRef(onReady);
  const heroImageRef = useRef(onHeroImage);
  const frameRef = useRef(heroFrame);
  const openingRef = useRef(onOpening);
  const postersRef = useRef(posters);
  const heroItemRef = useRef(heroItem);
  useEffect(() => {
    heroItemRef.current = heroItem;
    readyRef.current = onReady;
    heroImageRef.current = onHeroImage;
    frameRef.current = heroFrame;
    openingRef.current = onOpening;
    postersRef.current = posters;
  });
  // 첫 값만 쓴다(연출 방식이 중간에 바뀌어 장면을 다시 만들지 않게)
  const [introMode] = useState(intro);
  // 결과 화면: 결승 동안 미리 만든 무대가 있으면 캔버스째 넘겨받는다(한 번만. 다시 마운트되면 새로 만든다)
  const [adopted] = useState(() => (hero === undefined ? null : takeResultStage()));
  const hostRef = useRef<HTMLDivElement>(null);
  const adoptUsed = useRef(false);
  const [withOpening] = useState(() => onOpening !== undefined && hero === undefined);

  // 넘겨받은 결과 무대: 캔버스를 이 자리로 옮기고 우승작을 넣는다. 정리는 한 틱 미룬다
  // (개발 모드의 effect 두 번 실행에서 넘겨받은 무대를 버리지 않게: 바로 다시 붙으면 취소된다)
  const killTimer = useRef(0);
  useEffect(() => {
    if (adopted === null) return;
    const host = hostRef.current;
    if (host === null) return;
    window.clearTimeout(killTimer.current);
    if (!adoptUsed.current) {
      adoptUsed.current = true;
      adoptPrebuilt(adopted, host, { onReady: () => readyRef.current(), onHeroImage: (ok, at) => heroImageRef.current?.(ok, at) });
      void adopted.stage.then((st) => {
        if (adopted.disposed) return;
        if (st === null) {
          setFailed(true);
          heroImageRef.current?.(false);
          readyRef.current();
          return;
        }
        stageRef.current = st;
        if (frameRef.current) st.setHeroFrame(frameRef.current);
        st.setHero(heroItemRef.current ?? null);
      });
    }
    return () => {
      killTimer.current = window.setTimeout(() => {
        killPrebuilt(adopted);
        stageRef.current = null;
      }, 0);
    };
  }, [adopted]);

  useEffect(() => {
    if (adopted !== null) return;
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let disposed = false;
    Promise.all([import('./stage/createStage'), withOpening ? Promise.all([import('./stage/opening'), import('./stage/opening/O5app')]) : null])
      .then(([{ createStage }, op]) => {
        if (disposed) return;
        const extend = op
          ? (ctx: StageContext) => {
              const [kitMod, mod] = op;
              const o4 = { mod, O: mod.makeO5App() };
              const list = postersRef.current;
              const k = kitMod.createOpeningKit(ctx, { posters: list });
              // 입장 동안: 입장 장면 그대로(판은 늦게 읽혀도 매 프레임 숨긴다)
              k.choreograph = (_t, kk) => o4.O.idle(kk);
              void k.ready.then(() => o4.O.prepare(k)).then(() => {
                if (disposed) return;
                o4.O.setup(k);
                // 개발 확인용(셰이더 수·시계)
                if (process.env.NODE_ENV !== 'production') (window as unknown as { __awardsKit?: OpeningKit }).__awardsKit = k;
                warm(k, o4, () => {
                  if (!disposed) openingRef.current?.(makeApi(k, o4, list, () => stageRef.current));
                });
              });
              return k;
            }
          : undefined;
        stageRef.current = createStage(canvas, {
          items,
          intro: introMode,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          compact: window.matchMedia('(max-width: 640px)').matches,
          onReady: () => readyRef.current(),
          onHeroImage: (ok, at) => heroImageRef.current?.(ok, at),
          heroFrame: frameRef.current ?? null,
          ...(heroItem === undefined ? {} : { hero: heroItem }),
          ...(extend ? { extend } : {}),
        });
      })
      .catch(() => {
        if (disposed) return;
        setFailed(true);
        heroImageRef.current?.(false);
        readyRef.current();
      });
    return () => {
      disposed = true;
      openingRef.current?.(null);
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, [adopted, items, introMode, heroItem, withOpening]);

  useEffect(() => {
    stageRef.current?.setLaunch(launching);
  }, [launching]);

  useEffect(() => {
    if (heroFrame) stageRef.current?.setHeroFrame(heroFrame);
  }, [heroFrame]);

  useEffect(() => {
    if (skipKey > 0) stageRef.current?.skipIntro();
  }, [skipKey]);

  useEffect(() => {
    stageRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => stageRef.current?.setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (failed) {
    return (
      <div className={styles.stageFallback} aria-hidden="true">
        <NomineeOrbit entries={entries} launching={launching} />
      </div>
    );
  }
  if (adopted !== null) return <div ref={hostRef} className={styles.stageCanvas} aria-hidden="true" />;
  return <canvas ref={canvasRef} className={styles.stageCanvas} aria-hidden="true" />;
}

type O4 = { mod: typeof import('./stage/opening/O5app'); O: import('./stage/opening/O5app').O5AppOpening };

/** 오프닝 셰이더 미리 만들기: 매크로(심도)·92편·카드 이음 장면을 한 번씩 그린 뒤 같은 프레임 안에서 원래 장면을 다시 그린다
 *  (마지막 그림만 화면에 나가므로 보이지 않는다). 첫 매크로 프레임에서 심도 패스 셰이더를 만들며 멈추던 것을 막는다 */
function warm(k: OpeningKit, o4: O4, done: () => void) {
  requestAnimationFrame(() => {
    const cam = k.ctx.camera;
    const pos = cam.position.clone();
    const q = cam.quaternion.clone();
    const fov = cam.fov;
    const prev = k.choreograph;
    const run: OpeningRun = { pair: [0, 1], cards: null };
    try {
      k.manual = true;
      k.choreograph = (tt, kk) => o4.O.choreograph(tt, kk, run);
      for (const t of o4.O.warmTimes) {
        k.time = t;
        k.update(0, 1 / 60);
        k.ctx.renderNow();
      }
    } catch {
      // 예열 실패는 첫 프레임이 조금 늦을 뿐
    }
    k.manual = false;
    k.choreograph = prev;
    k.update(k.ctx.now(), 0);
    k.camera.path = null;
    k.camera.last = null;
    cam.position.copy(pos);
    cam.quaternion.copy(q);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    k.ctx.renderNow();
    done();
  });
}

function makeApi(k: OpeningKit, o4: O4, posters: readonly { id: string }[], stage: () => { setPaused(on: boolean): void } | null): OpeningApi {
  const O = o4.O;
  /** 대결 배경이 가라앉아 무대 시계를 멈췄는가 */
  let rested = false;
  const run: OpeningRun = { pair: null, cards: null };
  let eff = 0;
  let running = false;
  /** 대진(카드 자리)이 늦으면 와이드에서 시계를 늦춘다(두 판이 날아오기 직전에서 기다림). 카드가 오면 그 자리에서 이어 간다 */
  // 이음·고르기·대기·멈춤 시각은 기기(화면 비율)마다 다르다(O5app timesFor). 시작할 때 다시 잰다
  let tm = O.timesFor(k);
  let shift = 0;
  let grainEl: HTMLElement | null = null;
  return {
    get handoffAt() {
      return tm.handoffAt;
    },
    get pickableAt() {
      return tm.pickableAt;
    },
    mountAt: O.mountAt,
    veil: { black: O.times.veilBlack, end: O.times.veilEnd },
    begin() {
      o4.mod.beginO5App(k);
      tm = O.timesFor(k);
      run.pair = null;
      run.cards = null;
      shift = 0;
      eff = 0;
      k.manual = false;
      k.start(k.ctx.now());
      running = true;
      // 들어가기 검은 막: 무대 시계로 매 프레임 불투명도를 정한다(캔버스와 같은 프레임에 맞물린다)
      const veilEl = document.querySelector<HTMLElement>('[data-opening-veil]');
      let veilLast = -1;
      // 필름 그레인·비네트: 판이 내려오기 전에 객석과 함께 꺼진다(O5app grain)
      grainEl = document.querySelector<HTMLElement>('[data-film-grain]');
      let grainLast = -1;
      rested = false;
      k.choreograph = (t, kk) => {
        if (!run.cards && t - shift > tm.holdAt) {
          // 기다리는 동안 10배 느리게(최대 holdSlip초 더 간다. holdAt은 이만큼 판 출발 앞에 있다)
          const over = t - tm.holdAt;
          const slow = Math.min(tm.holdSlip, over * 0.1);
          shift = over - slow;
        }
        eff = t - shift;
        O.choreograph(eff, kk, run);
        if (veilEl && eff <= O.times.veilEnd + 0.1) {
          const v = Math.round(O.veil(eff) * 1000) / 1000;
          if (v !== veilLast) veilEl.style.opacity = String(v);
          veilLast = v;
        }
        if (grainEl) {
          const gv = Math.round(O.grain(eff, kk) * 1000) / 1000;
          if (gv !== grainLast) grainEl.style.opacity = gv >= 1 ? '' : String(gv);
          grainLast = gv;
        }
        // 대결 배경이 다 가라앉으면 무대 시계를 멈춘다(정지 장면을 계속 그리지 않게. 창 크기가 바뀌면 무대가 다시 그린다)
        if (!rested && eff >= tm.restAt) {
          rested = true;
          window.setTimeout(() => stage()?.setPaused(true), 0);
        }
      };
    },
    setPair(ids) {
      const a = posters.findIndex((p) => p.id === ids[0]);
      const b = posters.findIndex((p) => p.id === ids[1]);
      run.pair = a >= 0 && b >= 0 ? [a, b] : null;
    },
    setCards(rects) {
      if (rects.length < 2) return;
      const cam = O.handoffCamera(k);
      const view = { w: window.innerWidth, h: window.innerHeight };
      run.cards = [o4.mod.cardSlot(rects[0], view, cam), o4.mod.cardSlot(rects[1], view, cam)];
      run.boxes = [
        { w: rects[0].w, h: rects[0].h, y: rects[0].y },
        { w: rects[1].w, h: rects[1].h, y: rects[1].y },
      ];
      run.lifts = () => [rects[0].lift?.() ?? 1, rects[1].lift?.() ?? 1];
    },
    time: () => (running ? eff : 0),
    abort() {
      running = false;
      if (grainEl) grainEl.style.opacity = '';
      grainEl = null;
      k.choreograph = (_t, kk) => O.idle(kk);
      if (rested) {
        rested = false;
        stage()?.setPaused(false);
      }
    },
  };
}
