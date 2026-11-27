import { useEffect, useRef, useState, type Ref } from 'react';
import { Undo2 } from 'lucide-react';
import { DIVISION_LABEL } from '@/lib/awards/entries';
import {
  CATEGORY_CARD,
  DIVISION_AWARD,
  matchAnnouncement,
  overallLabel,
  PAGE_TITLE,
  progressLabel,
  RESTART_CONFIRM,
} from '@/lib/awards/labels';
import { CHOSEN_MS } from '@/lib/awards/hold';
import { cardMedia } from '@/lib/awards/media';
import { currentMatch, progress } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import AwardCard from './AwardCard';
import HighlightPlayer from './HighlightPlayer';
import styles from './awards.module.css';

// 대결 화면: 진행 표시 + 두 카드(항상 가로 2열) + 되돌리기·처음으로.
export default function MatchScreen({
  run,
  byId,
  headingRef,
  onPick,
  onUndo,
  onRestart,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  headingRef: Ref<HTMLHeadingElement>;
  onPick: (winnerId: string, expectedIndex: number) => void;
  onUndo: () => void;
  onRestart: () => void;
}) {
  const match = currentMatch(run)!;
  const p = progress(run);
  const a = byId.get(match.a)!;
  const b = byId.get(match.b)!;
  const label = progressLabel(p);

  // 부문 카드: 대결 화면에 처음 들어올 때(첫 판) 약 1.6초 보이고 사라진다. 누르면 바로 닫힌다. 장식이라 aria-hidden(부문은 머리말에 있다)
  const [card, setCard] = useState(() => run.picks.length === 0);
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

  return (
    <div className={styles.wrap}>
      <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>
      <div className={styles.fromBlack} aria-hidden="true" />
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
        <p className={styles.kicker}>Nominees · {DIVISION_AWARD[run.division]}</p>
        {/* 라운드 아래 금선이 곧 전체 진행 막대다(따로 한 줄을 차지하지 않는다) */}
        <div className={styles.roundBlock}>
          <h2 ref={headingRef} tabIndex={-1} className={styles.round}>
            {label}
          </h2>
          <div className={styles.bar} aria-hidden="true">
            <div className={styles.barFill} style={{ width: `${(p.done / p.total) * 100}%` }} />
          </div>
        </div>
      </header>
      <p className={styles.srOnly} aria-live="polite">
        {matchAnnouncement(p, a.name, b.name)}
      </p>

      {activeEntry !== null && activeClip?.kind === 'clip' && (
        <HighlightPlayer
          key={activeEntry.id}
          name={activeEntry.name}
          videoId={activeClip.videoId}
          startSec={activeClip.startSec}
          onClose={closePlayer}
        />
      )}

      {/* 안내·진행 줄, 카드, 되돌리기·처음으로가 같은 폭(카드열)을 쓴다 */}
      <div className={styles.matchBody}>
        <div className={styles.matchMeta}>
          <p className={styles.hint}>더 마음에 드는 게임을 꾹 눌러 고르세요.</p>
          <p className={styles.overall}>
            {DIVISION_LABEL[run.division]} · <span className={styles.num}>{overallLabel(p.done, p.total)}</span>
          </p>
        </div>
        <div className={`${styles.versus} ${styles.versusIn}`} data-chosen={chosen !== null || undefined}>
          <span className={styles.spot} aria-hidden="true" />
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
          <span className={styles.vs} aria-hidden="true">
            VS
          </span>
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
        </div>

        <div className={styles.tools}>
          <button type="button" className={styles.toolBtn} disabled={run.picks.length === 0 || chosen !== null} onClick={undo}>
            <Undo2 size={15} strokeWidth={1.8} aria-hidden="true" />
            되돌리기
          </button>
          <button type="button" className={styles.toolBtn} disabled={chosen !== null} onClick={restart}>
            처음으로
          </button>
        </div>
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
