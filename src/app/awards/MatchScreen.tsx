import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Undo2 } from 'lucide-react';
import { DIVISION_LABEL } from '@/lib/awards/entries';
import {
  DIVISION_AWARD,
  matchAnnouncement,
  matchMeter,
  overallLabel,
  PAGE_TITLE,
  progressLabel,
  RESTART_CONFIRM,
} from '@/lib/awards/labels';
import { CHOSEN_MS } from '@/lib/awards/hold';
import { cssDelay, LAUNCH_PLANS, type LaunchKind } from '@/lib/awards/launch';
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
  entering,
  onPick,
  onUndo,
  onRestart,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  headingRef: Ref<HTMLHeadingElement>;
  /** 출발 연출 중(무대 위에 붙어 있음): 2D 링이 조여지는 동안 카드·머리말·도구가 차례로 떠오르고 그때까지 inert. 시각은 출발 기준 초 */
  entering: { kind: LaunchKind; t0: number; squeezeAt: number } | null;
  onPick: (winnerId: string, expectedIndex: number) => void;
  onUndo: () => void;
  onRestart: () => void;
}) {
  const match = currentMatch(run)!;
  const p = progress(run);
  const a = byId.get(match.a)!;
  const b = byId.get(match.b)!;
  const label = progressLabel(p);
  const meter = matchMeter(p.done, p.total);

  // 출발 연출의 등장 지연: 붙은 순간(= 이 값이 처음 정해진 커밋)을 기준으로 조임 시작 + 계획 값. 부문 이름은 2D 링 안에 이미 나왔다
  const [enterStyle] = useState<CSSProperties | undefined>(() => {
    if (entering === null) return undefined;
    const plan = LAUNCH_PLANS[entering.kind];
    const now = (performance.now() - entering.t0) / 1000;
    const sq = entering.squeezeAt;
    return {
      '--enter-cards': cssDelay(sq + plan.cardsAfter, now),
      '--enter-cards-dur': `${plan.cardsDur}s`,
      '--enter-head': cssDelay(sq + plan.headAfter, now),
      '--enter-tools': cssDelay(sq + plan.toolsAfter, now),
      '--enter-vs': cssDelay(sq + plan.handOffAfter - 0.05, now),
    } as CSSProperties;
  });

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

  return (
    <div
      className={styles.match}
      data-screen="match"
      data-hide-footer=""
      data-entering={(entering !== null && enterStyle !== undefined) || undefined}
      style={entering === null ? undefined : enterStyle}
      inert={entering !== null}
    >
      <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>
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
        className={styles.versus}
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
        <span className={styles.vs} data-launch-anchor="vs" aria-hidden="true" />
        {/* 출발 링이 조여 드는 자리(VS 링 가운데). 모바일은 VS가 없어 이 점(두 카드 사이)으로 조인다 */}
        <span className={styles.vsAnchor} data-launch-anchor="gap" aria-hidden="true" />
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
