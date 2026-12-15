import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Undo2 } from 'lucide-react';
import { DIVISION_LABEL } from '@/lib/awards/entries';
import {
  CATEGORY_CARD,
  DIVISION_AWARD,
  matchAnnouncement,
  matchMeter,
  overallLabel,
  PAGE_TITLE,
  progressLabel,
  RESTART_CONFIRM,
} from '@/lib/awards/labels';
import { chosenPlan, CHOSEN_EXIT_MS, LOSER_FADE_MS, ROUND_BEAT_MS, ROUND_CARD_AT_MS, startsRound } from '@/lib/awards/hold';
import { cardMedia, preloadUrl } from '@/lib/awards/media';
import { upcomingIds } from '@/lib/awards/preload';
import { currentMatch, pick as advance, progress } from '@/lib/awards/tournament';
import type { Handoff } from '@/lib/awards/result';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import { measureBrightness } from './artBrightness';
import AwardCard from './AwardCard';
import HighlightPlayer from './HighlightPlayer';
import styles from './awards.module.css';
import { putHandoff } from './handoff';

/** 카드 그림(AwardArt)의 <img>와 종류. 포스터·현장 사진이 다 읽혔을 때만(그림 없는 카드는 넘길 그림이 없다) */
function cardArt(versus: HTMLElement | null, index: number) {
  const cover = versus?.querySelectorAll<HTMLElement>('[data-card-art]')[index];
  const art = cover?.firstElementChild as HTMLElement | null | undefined;
  const img = art?.querySelector('img');
  if (cover === undefined || art == null || img == null || !img.complete || img.naturalWidth === 0) return null;
  const kind = art.dataset.kind === 'photo' ? 'photo' : art.dataset.kind === undefined ? 'poster' : null;
  return kind === null ? null : { cover, art, img, kind } as const;
}

/** 결승에서 고른 순간: 넘길 그림을 복제해 미리 디코딩해 둔다(결과 화면이 붙는 프레임에 바로 그리게.
 *  넘길 때 복제하면 결과 화면이 붙는 멈춤 동안 현장 사진이 약 0.2초 빈 판이었다, 로컬 녹화) */
function warmHandoffImg(versus: HTMLElement | null, index: number): HTMLImageElement | null {
  const found = cardArt(versus, index);
  if (found === null) return null;
  const img = found.img.cloneNode() as HTMLImageElement;
  img.removeAttribute('class');
  img.removeAttribute('style');
  img.decoding = 'sync';
  void img.decode().catch(() => undefined);
  return img;
}

/** 넘길 때: 가운데로 옮겨 선 카드 그림의 화면 자리·밝기 + 미리 디코딩한 그림 */
function cardHandoff(versus: HTMLElement | null, id: string, index: number, img: HTMLImageElement | null): { handoff: Handoff; img: HTMLImageElement } | null {
  const found = cardArt(versus, index);
  if (found === null || img === null) return null;
  const r = found.cover.getBoundingClientRect();
  const lift = Number.parseFloat(found.art.style.getPropertyValue('--lift')) || 1;
  return { handoff: { id, kind: found.kind, lift, from: { left: r.left, top: r.top, width: r.width, height: r.height }, at: performance.now() }, img };
}

// 대결 화면(3차 시안 v2): 머리말(영문 줄 · 라운드 · 안내) + 두 카드(항상 가로 2열, 사이에 VS 링과 빛 한 점)
// + 되돌리기 · 전체 진행 · 처음으로(화면 아래 한 줄, 모바일은 엄지 영역). 사이트 푸터를 숨긴다(data-hide-footer). nav 흐림은 awards/layout.tsx가 맡는다.
export default function MatchScreen({
  run,
  byId,
  headingRef,
  onPick,
  onUndo,
  onRestart,
  entering = false,
  onCards,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  headingRef: Ref<HTMLHeadingElement>;
  onPick: (winnerId: string, expectedIndex: number) => void;
  onUndo: () => void;
  onRestart: () => void;
  /** 오프닝 무대 위에 숨은 채 먼저 얹혀 있다(false가 되면 첫 판이 나타난다). 부문 카드·암전 열림은 쓰지 않는다 */
  entering?: boolean;
  /** 숨어 있는 동안 카드 그림 자리(px)를 무대에 알린다(무대의 두 판이 그 자리로 날아온다) */
  onCards?: (rects: { x: number; y: number; w: number; h: number; lift?: () => number }[]) => void;
}) {
  const match = currentMatch(run)!;
  const p = progress(run);
  const a = byId.get(match.a)!;
  const b = byId.get(match.b)!;
  const label = progressLabel(p);
  const meter = matchMeter(p.done, p.total);

  // 부문 카드: 대결 화면에 처음 들어올 때(첫 판) 약 1.6초 보이고 사라진다. 누르면 바로 닫힌다. 장식이라 aria-hidden(부문은 머리말에 있다)
  // 오프닝으로 들어온 대결 화면(무대가 첫 판을 넘겨준다): 부문 카드·암전 열림·후보 등장 애니메이션 없음
  const [viaOpening] = useState(entering);
  // 오프닝으로 들어온 첫 판의 차례 등장(data-intro): 숨어 있을 때부터 켜 두고 나타난 뒤 끈다(다음 판부터는 바로 보인다)
  const [intro, setIntro] = useState(entering);
  const [card, setCard] = useState(() => run.picks.length === 0 && !entering);
  useEffect(() => {
    if (!card) return;
    const t = window.setTimeout(() => setCard(false), 1600);
    return () => window.clearTimeout(t);
  }, [card]);
  const [cardEyebrow, cardTitle] = CATEGORY_CARD[run.division];

  // 재생 중인 카드. 판(pickIndex)이 바뀌면 active가 null이 되어 플레이어가 언마운트된다(재생 정지)
  const [playing, setPlaying] = useState<{ pickIndex: number; id: string } | null>(null);
  const playRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const active =
    playing !== null && playing.pickIndex === match.pickIndex && (playing.id === a.id || playing.id === b.id) ? playing.id : null;
  const activeEntry = active === null ? null : active === a.id ? a : b;
  const activeClip = activeEntry === null ? null : cardMedia(activeEntry);

  const togglePlay = (id: string) => {
    if (chosen !== null || beatOn) return;
    setPlaying(active === id ? null : { pickIndex: match.pickIndex, id });
  };
  const closePlayer = () => {
    const id = active;
    setPlaying(null);
    if (id !== null) playRefs.current[id]?.focus();
  };
  // 고른 순간: 진 쪽이 꺼진 뒤 고른 카드가 가로 가운데로 옮겨 서고, 다음 판으로 넘어가기 직전 꺼진다(CSS .card[data-state='chosen']).
  // 판(pickIndex)이 바뀌면 chosen은 자연히 풀린다. 그 사이 다른 입력은 받지 않는다
  // moveMs·exitAtMs는 그 CSS의 시계(--move-ms·--exit-delay), more는 다음 판 여부(결승은 꺼지지 않고 결과로 이어진다), roundChange는 다음 판이 새 라운드인지(머리말도 같이 꺼진다)
  const [chosenAt, setChosenAt] = useState<{ pickIndex: number; id: string; moveMs: number; exitAtMs: number; more: boolean; roundChange: boolean } | null>(null);
  const chosenHere = chosenAt !== null && chosenAt.pickIndex === match.pickIndex ? chosenAt : null;
  const chosen = chosenHere === null ? null : chosenHere.id;
  const chosenTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (chosenTimer.current !== null) window.clearTimeout(chosenTimer.current);
    },
    [],
  );
  // 라운드 박자(시안 나): 라운드가 바뀌는 첫 판은 카드보다 먼저 기존 라운드 라벨만 ROUND_BEAT_MS 동안 보인다.
  // 고르는 순간 다음 판을 미리 계산해 정하고(순수), 판이 넘어가는 같은 틱에 켠다. 카드·머리말은 같은 틱부터 CSS 지연(--beat-in-ms)으로 숨어 있다가 라벨이 꺼지는 끝에 살짝 겹쳐 뜬다
  // (타이머가 아니라 CSS 시계. 교차 페이드라 빈 프레임이 없고, 라벨과 카드가 둘 다 또렷한 프레임은 없다). over는 입력 잠금을 푸는 시각이다
  const [beat, setBeat] = useState<{ pickIndex: number; label: string; over: boolean } | null>(null);
  const beatHere = beat !== null && beat.pickIndex === match.pickIndex;
  const beatOn = beatHere && !beat.over;
  useEffect(() => {
    if (!beatOn) return;
    const t = window.setTimeout(() => setBeat((b) => (b === null ? b : { ...b, over: true })), ROUND_BEAT_MS);
    return () => window.clearTimeout(t);
  }, [beatOn]);
  const pick = (id: string) => {
    // 처음으로 확인창이 열려 있는 동안은 고르지 않는다(뒤에서 진행 중이던 누르기가 끝나도)
    if (chosen !== null || beatOn || chosenTimer.current !== null || confirmRef.current?.open) return;
    setPlaying(null);
    // beat는 여기서 끄지 않는다: data-late가 빠지면 이미 뜬 카드의 등장 애니메이션 이름이 바뀌어 다시 재생된다. 판이 넘어가는 틱에 바꾼다
    const pickIndex = match.pickIndex;
    const next = advance(run, id, pickIndex);
    const nextMatch = currentMatch(next);
    const nextLabel = nextMatch === null ? null : progress(next).label;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const beatNext = !reduced && nextMatch !== null && nextLabel !== null && startsRound(p.label, nextLabel) ? { pickIndex: nextMatch.pickIndex, label: nextLabel, over: false } : null;
    const plan = chosenPlan(nextMatch === null, reduced, beatNext !== null);
    const { ms } = plan;
    setChosenAt({ pickIndex, id, moveMs: plan.moveMs, exitAtMs: plan.exitAtMs, more: nextMatch !== null, roundChange: beatNext !== null });
    const handImg = nextMatch === null && !reduced ? warmHandoffImg(versusRef.current, id === a.id ? 0 : 1) : null;
    chosenTimer.current = window.setTimeout(() => {
      chosenTimer.current = null;
      // 결승: 고른 카드 그림을 결과 화면에 넘긴다(그 그림이 결과 포스터 자리로 커진다). 동작 줄이기면 넘기지 않는다
      if (nextMatch === null) putHandoff(cardHandoff(versusRef.current, id, id === a.id ? 0 : 1, handImg));
      setBeat(beatNext);
      onPick(id, pickIndex);
      // 다음 판으로 넘어갔으니 이 선택은 끝났다(되돌려 같은 판으로 돌아와도 선택이 되살아나 잠기지 않게)
      setChosenAt(null);
    }, ms);
  };
  // 다음 판 그림 미리 풀기: 지금 판의 두 결과 각각에서 다음에 뜰 후보의 정지 그림을 decode해 둔다(새 판이 뜰 때 그림이 늦게 차지 않게).
  // 같은 주소·referrerPolicy라 카드의 <img>가 메모리 캐시를 쓴다. 다음 판까지 참조를 들고 있는다
  const preloaded = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    const imgs: HTMLImageElement[] = [];
    for (const id of upcomingIds(run)) {
      const entry = byId.get(id);
      const url = entry === undefined ? null : preloadUrl(entry);
      if (url === null) continue;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = url;
      img.decode().catch(() => {});
      imgs.push(img);
      void measureBrightness(url);
    }
    preloaded.current = imgs;
  }, [run, byId]);
  // 숨어 있는 동안 카드 그림 자리를 잰다(카드 안 등장 애니메이션이 끝난 뒤)
  const versusRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef(onCards);
  useEffect(() => {
    cardsRef.current = onCards;
  });
  useEffect(() => {
    if (!entering) return;
    const measure = () => {
      const els = versusRef.current?.querySelectorAll<HTMLElement>('[data-card-art]') ?? [];
      cardsRef.current?.(
        [...els].map((el) => {
          const r = el.getBoundingClientRect();
          // 그림 밝기 상한(--lift, AwardArt)은 그림을 잰 뒤 바뀌므로 무대가 그릴 때마다 읽는다(내려오는 판도 같은 밝기)
          const lift = () => Number.parseFloat(el.querySelector<HTMLElement>('[style*="--lift"]')?.style.getPropertyValue('--lift') ?? '') || 1;
          return { x: r.left, y: r.top, w: r.width, h: r.height, lift };
        }),
      );
    };
    const t = window.setTimeout(measure, 650);
    // 숨어 있는 몇 초 사이에 글꼴이 늦게 들어오면 머리말 높이가 바뀌어 카드가 1px 안팎 움직였다(무대 판이 옛 자리에 앉음) → 다시 잰다
    const again = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(again);
      window.removeEventListener('resize', measure);
    };
  }, [entering]);
  // 나타난 뒤 0.5초는 고르지 못한다(카드가 겹쳐 나타나는 동안 잘못 누르지 않게)
  const [arriving, setArriving] = useState(false);
  const wasEntering = useRef(entering);
  useEffect(() => {
    const was = wasEntering.current;
    wasEntering.current = entering;
    if (!was || entering) return;
    setArriving(true);
    // 오프닝으로 들어온 첫 판: 글자가 차례로 나타나는 동안(약 1.2초, awards.module.css data-arriving) 고르지 못한다
    // 차례 등장(data-intro)은 여기서 끄지 않는다: 끄면 .play의 openingArrive가 빠지며 기본 cardIn(backwards, opacity 0.4)이
    // 새로 시작돼 재생 단추가 1.2초 뒤 한 번 더 깜빡였다. 다음 판으로 넘어갈 때 끈다(아래)
    const t = window.setTimeout(() => setArriving(false), 1200);
    return () => window.clearTimeout(t);
  }, [entering]);
  const cardKey = match.pickIndex;
  // 첫 판을 벗어나면 차례 등장을 끈다(다음 판 카드·재생 단추는 기본 cardIn으로 뜬다. 되돌려 첫 판으로 와도 다시 켜지 않는다).
  // effect가 아니라 렌더 중에 고쳐 새 판의 첫 커밋부터 data-intro가 없다(react.dev "Adjusting some state when a prop changes")
  const [firstKey] = useState(cardKey);
  if (intro && cardKey !== firstKey) setIntro(false);
  const cardState = (id: string) => (chosen === null ? undefined : chosen === id ? 'chosen' : 'passed');
  const undo = () => {
    // 선택 타이머가 이미 등록됐으면(버튼 잠금이 화면에 반영되기 전 틈) 되돌리지 않는다
    if (chosenTimer.current !== null) return;
    setPlaying(null);
    setBeat(null);
    onUndo();
  };
  // 처음으로: 고른 게 있으면 페이지 안 확인 대화상자(위촉장과 같은 모양)를 연다. 브라우저 기본 confirm은 무대와 어긋난다
  const confirmRef = useRef<HTMLDialogElement>(null);
  const doRestart = () => {
    confirmRef.current?.close();
    setPlaying(null);
    onRestart();
  };
  const restart = () => {
    if (chosenTimer.current !== null) return;
    if (run.picks.length === 0) return doRestart();
    setPlaying(null);
    confirmRef.current?.showModal();
  };

  return (
    <div
      className={styles.match}
      data-screen="match"
      data-hide-footer=""
      data-entering={entering || undefined}
      data-arrive={(viaOpening && !entering) || undefined}
      data-arriving={arriving || undefined}
      data-intro={intro || undefined}
      data-beat={beatOn || undefined}
      data-late={beatHere || undefined}
      data-round-out={chosenHere?.roundChange || undefined}
      style={
        chosenHere === null
          ? beatHere
            ? ({ ['--beat-ms' as string]: `${ROUND_BEAT_MS}ms`, ['--beat-in-ms' as string]: `${ROUND_CARD_AT_MS}ms` } as CSSProperties)
            : undefined
          : ({
              ['--move-ms' as string]: `${chosenHere.moveMs}ms`,
              ['--exit-delay' as string]: `${chosenHere.exitAtMs}ms`,
              ['--exit-ms' as string]: `${CHOSEN_EXIT_MS}ms`,
              ['--loser-ms' as string]: `${LOSER_FADE_MS}ms`,
            } as CSSProperties)
      }
    >
      <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>
      {!viaOpening && <div className={styles.fromBlack} aria-hidden="true" />}
      {card && (
        <div className={styles.categoryCard} aria-hidden="true" onPointerDown={() => setCard(false)}>
          <svg className={styles.categoryRing} viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="92" />
            <circle cx="100" cy="100" r="80" />
          </svg>
          <p className={styles.kicker}>{cardEyebrow}</p>
          <p className={styles.categoryTitle}>{cardTitle}</p>
        </div>
      )}
      <header className={styles.matchHeader}>
        <p className={styles.matchTitle}>{cardTitle}</p>
        <p className={styles.matchKicker}>Nominees · {DIVISION_AWARD[run.division]}</p>
        <h2 ref={headingRef} tabIndex={-1} className={styles.round}>
          {label}
        </h2>
        <p className={styles.srOnly}>
          {DIVISION_LABEL[run.division]} · {overallLabel(p.done, p.total)}
        </p>
        <p className={styles.hint}>더 마음에 드는 게임을 꾹 눌러 고르세요.</p>
      </header>
      <p className={styles.srOnly} aria-live="polite">
        {matchAnnouncement(p, a.name, b.name)}
      </p>

      <div
        ref={versusRef}
        className={viaOpening ? styles.versus : `${styles.versus} ${styles.versusIn}`}
        data-chosen={chosen !== null || undefined}
        data-more={chosenHere?.more || undefined}
        data-playing={activeEntry !== null || undefined}
      >
        <AwardCard
          entry={a}
          matchKey={cardKey}
          armDelayMs={beatHere ? ROUND_CARD_AT_MS : 0}
          state={cardState(a.id)}
          playing={active === a.id}
          playRef={(el) => {
            playRefs.current[a.id] = el;
          }}
          onPick={() => pick(a.id)}
          onPlay={() => togglePlay(a.id)}
        />
        <AwardCard
          entry={b}
          matchKey={cardKey}
          armDelayMs={beatHere ? ROUND_CARD_AT_MS : 0}
          state={cardState(b.id)}
          playing={active === b.id}
          playRef={(el) => {
            playRefs.current[b.id] = el;
          }}
          onPick={() => pick(b.id)}
          onPlay={() => togglePlay(b.id)}
        />
        {/* 라운드 박자: 라벨은 카드 블록의 세로 가운데에 선다(모바일은 카드가 화면 위쪽이라 화면 가운데에 두면 카드 자리 아래로 떨어진다) */}
        {beatHere && (
          <p key={`beat-${beat.pickIndex}`} className={styles.roundBeat} aria-hidden="true">
            {beat.label}
          </p>
        )}
        {/* 판마다 새로 붙여 가운데에서 시작한다(고른 쪽으로 기운 채 다음 판이 뜨지 않게) */}
        <span key={match.pickIndex} className={styles.glow} aria-hidden="true" />
        <span className={styles.vs} aria-hidden="true" />
        {activeEntry !== null && activeClip?.kind === 'clip' && (
          <HighlightPlayer
            key={activeEntry.id}
            name={activeEntry.name}
            videoId={activeClip.videoId}
            startSec={activeClip.startSec}
            onClose={closePlayer}
          />
        )}
      </div>

      <div className={styles.tools}>
        <button type="button" className={styles.toolBtn} disabled={run.picks.length === 0 || chosen !== null} data-locked={chosen !== null || undefined} data-idle={run.picks.length === 0 || undefined} onClick={undo}>
          <Undo2 size={15} strokeWidth={1.8} aria-hidden="true" />
          되돌리기
        </button>
        {/* 진행 표시는 하나: 아래 가운데 가는 막대 + 지금 판 번호 "9/15"(둘 다 지금 판 기준, labels.ts matchMeter). 글자 설명은 머리말의 화면 낭독기용 줄 */}
        <div className={styles.progress} aria-hidden="true">
          <div className={styles.bar}>
            <div className={styles.barFill} style={{ width: `${meter.fraction * 100}%` }} />
          </div>
          <span>{meter.text}</span>
        </div>
        <button type="button" className={styles.toolBtn} disabled={chosen !== null} data-locked={chosen !== null || undefined} onClick={restart}>
          처음으로
        </button>
      </div>

      <dialog ref={confirmRef} className={`${styles.judgeDialog} ${styles.confirmDialog}`} aria-labelledby="restart-title">
        <div className={styles.judgeCard}>
          <p id="restart-title" className={styles.confirmText}>
            {RESTART_CONFIRM.text}
          </p>
          <div className={styles.judgeActions}>
            <button type="button" className={styles.judgeCancel} autoFocus onClick={() => confirmRef.current?.close()}>
              {RESTART_CONFIRM.cancel}
            </button>
            <button type="button" className={styles.confirmGo} onClick={doRestart}>
              {RESTART_CONFIRM.confirm}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
