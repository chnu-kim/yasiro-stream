import { useEffect, useRef, useState, type Ref } from 'react';
import Link from 'next/link';
import { FastForward, Pause, Play } from 'lucide-react';
import Button from '@/components/Button';
import { rankingsHref } from '@/lib/awards/entries';
import { DIVISION_AWARD, placementLabel, RESULT_TITLE, RESULTS_LINK_LABEL } from '@/lib/awards/labels';
import { placements } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import { canRetrySubmit, submitStatusText, type SubmitStatus } from '@/lib/awards/client';
import AwardsStage from './AwardsStage';
import type { StageIntro } from './stage/createStage';
import styles from './awards.module.css';

// 결과 화면: 입장 때의 무대로 돌아온다(2026-11-27 결정 A). 흑백 포스터 벽 앞, 트로피 옆 단 위에 내가 고른 우승작 포스터가 서 있고
// 빛이 들어오며 색이 돌아온다(물체는 서 있고 빛만 움직인다). 월드컵을 여러 판 하므로 짧게: 무대는 재방문과 같은 짧은 연출,
// 이름(위, 입장 제목 자리)은 1.1초, 버튼은 1.7초. 아무 데나 누르거나 아무 키나 누르면 바로 끝 모습. 동작 줄이기면 처음부터 끝 모습.
// 모두의 집계는 순위 페이지가 맡고, 여기서는 제출 상태를 한 줄로만 알린다.
const CUES: Record<StageIntro, { name: number; cta: number }> = {
  full: { name: 1.1, cta: 1.7 },
  short: { name: 1.1, cta: 1.7 },
  none: { name: 0, cta: 0 },
};

export default function ResultScreen({
  run,
  byId,
  nominees,
  headingRef,
  submit,
  onRetry,
  onRestart,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  /** 무대 벽에 거는 후보(입장 화면과 같은 목록) */
  nominees: readonly AwardEntry[];
  headingRef: Ref<HTMLHeadingElement>;
  submit: SubmitStatus | null;
  onRetry: () => void;
  onRestart: () => void;
}) {
  const [champion, ...rest] = placements(run)!;
  const winner = byId.get(champion.id)!;

  const [intro] = useState<StageIntro>(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'short'));
  const cues = CUES[intro];
  const [elapsed, setElapsed] = useState(-1);
  const [skipKey, setSkipKey] = useState(0);
  const startedAt = useRef<number | null>(null);
  const onReady = () => {
    if (startedAt.current !== null) return;
    startedAt.current = performance.now();
    setElapsed(0);
  };
  useEffect(() => {
    if (elapsed < 0 || elapsed >= cues.cta) return;
    const next = elapsed < cues.name ? cues.name : cues.cta;
    const wait = Math.max(0, next * 1000 - (performance.now() - (startedAt.current ?? 0)));
    const t = window.setTimeout(() => setElapsed(next), wait);
    return () => window.clearTimeout(t);
  }, [elapsed, cues]);
  const finished = elapsed >= cues.cta;
  const skip = () => {
    if (finished) return;
    setElapsed(cues.cta);
    setSkipKey((k) => k + 1);
  };
  const skipRef = useRef(skip);
  useEffect(() => {
    skipRef.current = skip;
  });
  useEffect(() => {
    if (finished) return;
    const onKey = () => skipRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished]);
  const [paused, setPaused] = useState(false);

  return (
    <section
      className={styles.ceremony}
      data-ceremony=""
      data-playing={!finished || undefined}
      data-finished={finished || undefined}
      onPointerDown={finished ? undefined : skip}
    >
      <AwardsStage entries={nominees} intro={intro} launching={false} skipKey={skipKey} paused={paused} onReady={onReady} hero={winner} />

      <button
        type="button"
        className={styles.stageControl}
        aria-label={finished ? (paused ? '움직임 재생' : '움직임 멈춤') : '연출 건너뛰기'}
        title={finished ? (paused ? '움직임 재생' : '움직임 멈춤') : '연출 건너뛰기'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => (finished ? setPaused((p) => !p) : skip())}
      >
        {finished ? paused ? <Play size={18} strokeWidth={1.8} aria-hidden="true" /> : <Pause size={18} strokeWidth={1.8} aria-hidden="true" /> : <FastForward size={18} strokeWidth={1.8} aria-hidden="true" />}
      </button>

      {/* 위: 입장 화면 제목 자리에 우승작 이름(같은 금박 명조). 아래는 나머지 순위와 버튼만 */}
      <header className={styles.ceremonyTop} data-show={elapsed >= 0 || undefined}>
        <p className={styles.kicker}>{DIVISION_AWARD[run.division]}</p>
        <h2 ref={headingRef} tabIndex={-1} className={styles.resultLabel}>
          {RESULT_TITLE}
        </h2>
        <p className={`${styles.ceremonyTitle} ${styles.resultName}`} data-show={elapsed >= cues.name || undefined}>
          <span className={styles.titleShade} aria-hidden="true">
            {winner.name}
          </span>
          <span className={styles.titleFill}>{winner.name}</span>
        </p>
      </header>

      <div className={styles.ceremonyBottom}>

        <div className={styles.cta} data-show={finished || undefined} inert={!finished}>
          {rest.length > 0 && (
            <ul className={styles.resultRest}>
              {rest.map((pl) => (
                <li key={pl.id}>
                  <span className={styles.resultRestLabel}>{placementLabel(pl.rank)}</span> {byId.get(pl.id)!.name}
                </li>
              ))}
            </ul>
          )}
          <div className={styles.ctaRow}>
            {submit !== null && canRetrySubmit(submit) && (
              <Button variant="secondary" size="lg" onClick={onRetry}>
                다시 보내기
              </Button>
            )}
            <Button variant="primary" size="lg" className={styles.ctaButton} onClick={onRestart}>
              다시 하기
            </Button>
            <Link href={rankingsHref(run.division)} className={styles.ctaSecondary}>
              {RESULTS_LINK_LABEL}
            </Link>
          </div>
          <p className={styles.resultNote} aria-live="polite">
            {finished && submit !== null ? submitStatusText(submit) : ''}
          </p>
        </div>
      </div>

      <p className={styles.srOnly} role="status">
        {finished ? `우승: ${winner.name}` : ''}
      </p>
      <div className={styles.vignette} aria-hidden="true" />
    </section>
  );
}
