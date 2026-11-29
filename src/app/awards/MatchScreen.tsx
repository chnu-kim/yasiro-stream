import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react';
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
import { CHOSEN_MS } from '@/lib/awards/hold';
import { cardMedia, preloadUrl } from '@/lib/awards/media';
import { upcomingIds } from '@/lib/awards/preload';
import { currentMatch, progress } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import { measureBrightness } from './artBrightness';
import AwardCard from './AwardCard';
import HighlightPlayer from './HighlightPlayer';
import styles from './awards.module.css';

// 대결 화면(3차 시안 v2): 머리말(영문 줄 · 라운드 · 안내) + 두 카드(항상 가로 2열, 사이에 VS 링과 빛 한 점)
// + 되돌리기 · 전체 진행 · 처음으로(화면 아래 한 줄, 모바일은 엄지 영역). 사이트 푸터를 숨긴다(data-hide-footer). nav 흐림은 awards/layout.tsx가 맡는다.
export default function MatchScreen({
  run,
  byId,
  headingRef,
  onPick,
  onUndo,
  onRestart,
  entering,
  onCards,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  headingRef: Ref<HTMLHeadingElement>;
  onPick: (winnerId: string, expectedIndex: number) => void;
  onUndo: () => void;
  onRestart: () => void;
  /** 오프닝(4차)에서 넘어올 때: hidden = 무대 밑에 마운트돼 카드 자리만 잰다, reveal = 무대가 걷히며 나타난다. 없으면 기존 입장(부문 카드·암전) */
  entering?: 'hidden' | 'reveal';
  /** 두 카드 그림 상자(화면 비율). 무대가 첫 판 두 장을 이 자리로 옮긴다 */
  onCards?: (cards: [{ cx: number; cy: number; w: number; h: number }, { cx: number; cy: number; w: number; h: number }] | null) => void;
}) {
  const match = currentMatch(run)!;
  const p = progress(run);
  const a = byId.get(match.a)!;
  const b = byId.get(match.b)!;
  const label = progressLabel(p);
  const meter = matchMeter(p.done, p.total);

  // 부문 카드: 대결 화면에 처음 들어올 때(첫 판) 약 1.6초 보이고 사라진다. 누르면 바로 닫힌다. 장식이라 aria-hidden(부문은 머리말에 있다)
  const [card, setCard] = useState(() => run.picks.length === 0 && entering === undefined);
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

  const togglePlay = (id: string) => setPlaying(active === id ? null : { pickIndex: match.pickIndex, id });
  const closePlayer = () => {
    const id = active;
    setPlaying(null);
    if (id !== null) playRefs.current[id]?.focus();
  };
  // 고른 순간: 고른 카드에 빛이 남고 다른 카드는 어두워진 채 CHOSEN_MS 머문 뒤 다음 판으로 넘어간다.
  // 판(pickIndex)이 바뀌면 chosen은 자연히 풀린다. 머무는 동안 다른 입력은 받지 않는다
  const [chosenAt, setChosenAt] = useState<{ pickIndex: number; id: string } | null>(null);
  const chosen = chosenAt !== null && chosenAt.pickIndex === match.pickIndex ? chosenAt.id : null;
  const chosenTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (chosenTimer.current !== null) window.clearTimeout(chosenTimer.current);
    },
    [],
  );
  const pick = (id: string) => {
    if (chosen !== null) return;
    setPlaying(null);
    const pickIndex = match.pickIndex;
    setChosenAt({ pickIndex, id });
    chosenTimer.current = window.setTimeout(() => {
      chosenTimer.current = null;
      onPick(id, pickIndex);
    }, CHOSEN_MS);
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
  const cardState = (id: string) => (chosen === null ? undefined : chosen === id ? 'chosen' : 'passed');
  const undo = () => {
    setPlaying(null);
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
    if (run.picks.length === 0) return doRestart();
    setPlaying(null);
    confirmRef.current?.showModal();
  };

  // 오프닝 이음: 숨어 있는 동안 매 프레임 두 카드 그림 상자를 재서 무대에 넘긴다. 카드 등장 애니메이션(transform)이 도는 중에 한 번만
  // 재면 판이 커지고 위로 어긋났다(d3: 7% 크고 70px 위). 값이 바뀔 때만 넘긴다
  const rootRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef(onCards);
  useEffect(() => {
    cardsRef.current = onCards;
  });
  const measuring = entering === 'hidden';
  useLayoutEffect(() => {
    if (!measuring) return;
    let raf = 0;
    let last = '';
    const measure = () => {
      const arts = rootRef.current?.querySelectorAll<HTMLElement>('[data-card-art]');
      if (arts && arts.length >= 2) {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const r = [...arts].slice(0, 2).map((el) => {
          const b = el.getBoundingClientRect();
          return { cx: (b.left + b.width / 2) / W, cy: (b.top + b.height / 2) / H, w: b.width / W, h: b.height / H };
        });
        const key = r.map((x) => `${x.cx.toFixed(4)},${x.cy.toFixed(4)},${x.w.toFixed(4)},${x.h.toFixed(4)}`).join('|');
        if (key !== last) {
          last = key;
          cardsRef.current?.([r[0], r[1]]);
        }
      }
      raf = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(raf);
  }, [measuring]);

  return (
    <div
      ref={rootRef}
      className={styles.match}
      data-screen="match"
      data-hide-footer=""
      data-entering={entering === 'hidden' || undefined}
      data-entered={entering === 'reveal' || undefined}
    >
      <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>
      {entering === undefined && <div className={styles.fromBlack} aria-hidden="true" />}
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
        className={entering === undefined ? `${styles.versus} ${styles.versusIn}` : styles.versus}
        data-chosen={chosen !== null || undefined}
        data-playing={activeEntry !== null || undefined}
      >
        <AwardCard
          entry={a}
          matchKey={match.pickIndex}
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
          matchKey={match.pickIndex}
          state={cardState(b.id)}
          playing={active === b.id}
          playRef={(el) => {
            playRefs.current[b.id] = el;
          }}
          onPick={() => pick(b.id)}
          onPlay={() => togglePlay(b.id)}
        />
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
        <button type="button" className={styles.toolBtn} disabled={run.picks.length === 0 || chosen !== null} onClick={undo}>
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
        <button type="button" className={styles.toolBtn} disabled={chosen !== null} onClick={restart}>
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
