import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import Link from 'next/link';
import Button from '@/components/Button';
import { rankingsHref } from '@/lib/awards/entries';
import { DIVISION_AWARD, placementLabel, RESULT_TITLE, RESULTS_LINK_LABEL } from '@/lib/awards/labels';
import { championPath, placements } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import { canRetrySubmit, submitStatusText, type SubmitStatus } from '@/lib/awards/client';
import Poster from '../games/Poster';
import RankThumb from './RankThumb';
import styles from './awards.module.css';

// 결과 화면: 주인공은 "방금 내가 고른 결과"다(모두의 집계는 순위 페이지가 맡는다, 2026-11-27).
// 어둠 한 박자 → 우승작이 이겨 온 길(첫 판 → 결승)이 위에서 아래로 금선으로 이어짐 → 아래 링이 그려지며 그 안에 포스터 →
// 빛이 한 번 훑으며 이름 → 정지, 아래로 준우승·3·4위와 행동. 번쩍임·색종이 없음. 물체는 서 있고 빛만 움직인다.
// 화면 어디든 누르거나 키를 누르면 바로 끝 모습으로 건너뛴다. 모션 줄이기면 처음부터 끝 모습(CSS).
// 시간표는 CSS 변수로 넘기고, 끝나는 시각(doneAt)에 done으로 바꿔 우승을 낭독한다.
const T0 = 0.6;
const PATH_BUDGET = 2.4;
const STEP_MAX = 0.4;
const NAME_AFTER_RING = 1.1;
const NAME = 0.9;

export default function ResultScreen({
  run,
  byId,
  headingRef,
  submit,
  onRetry,
  onRestart,
}: {
  run: TournamentState;
  byId: ReadonlyMap<string, AwardEntry>;
  headingRef: Ref<HTMLHeadingElement>;
  submit: SubmitStatus | null;
  onRetry: () => void;
  onRestart: () => void;
}) {
  const list = placements(run)!;
  const path = championPath(run)!;
  const [champion, ...rest] = list;
  const winner = byId.get(champion.id)!;

  const n = path.length;
  const step = Math.min(STEP_MAX, PATH_BUDGET / n);
  const tRing = T0 + n * step + 0.1;
  const doneAt = tRing + NAME_AFTER_RING + NAME;

  const [done, setDone] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const skip = () => {
    if (done) return;
    setSkipped(true);
    setDone(true);
  };
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => setDone(true), reduce ? 0 : doneAt * 1000);
    return () => window.clearTimeout(t);
  }, [doneAt]);
  // 연출 중에는 아무 키나 건너뛰기(끝난 뒤에는 버튼의 키 입력을 가로채지 않는다)
  const skipRef = useRef(skip);
  useEffect(() => {
    skipRef.current = skip;
  });
  useEffect(() => {
    if (done) return;
    const onKey = () => skipRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);

  const vars = {
    '--t0': `${T0}s`,
    '--step': `${step}s`,
    '--n': n,
    '--t-ring': `${tRing}s`,
    '--t-name': `${tRing + NAME_AFTER_RING}s`,
    '--t-rest': `${doneAt + 0.2}s`,
  } as CSSProperties;

  return (
    <div className={styles.wrap} onPointerDown={skip}>
      <div className={styles.winnerStage} data-skip={skipped || undefined} style={vars}>
        <span className={styles.winnerPool} aria-hidden="true" />
        <header className={styles.winnerHead}>
          <p className={styles.kicker}>{DIVISION_AWARD[run.division]}</p>
          <h2 ref={headingRef} tabIndex={-1} className={styles.winnerTitle}>
            {RESULT_TITLE}
          </h2>
        </header>

        {/* 우승까지의 길: 첫 판 → 결승을 위에서 아래로. 금선이 위에서 내려와 아래 링으로 이어진다 */}
        <ol className={styles.path} aria-label="우승까지 이긴 상대">
          {path.map((m, i) => (
            <li key={m.label} className={styles.pathStep} style={{ '--i': i } as CSSProperties}>
              <span className={styles.pathLabel}>{m.label}</span>
              <span className={styles.pathDot} aria-hidden="true" />
              <span className={styles.pathOpp}>
                <span aria-hidden="true">vs </span>
                <span className={styles.srOnly}>상대 </span>
                {byId.get(m.opponent)!.name}
              </span>
            </li>
          ))}
        </ol>

        <div className={styles.winnerRing} aria-hidden="true">
          <svg viewBox="0 0 200 200" className={styles.winnerRingSvg}>
            <circle cx="100" cy="100" r="97" pathLength={1} />
            <circle cx="100" cy="100" r="91" pathLength={1} />
          </svg>
          <div className={styles.winnerCover}>
            <Poster game={winner} eager showNo={false} stamp={false} stampTopWhenEmpty />
          </div>
        </div>
        <p className={styles.winnerName}>{winner.name}</p>

      </div>

      <p className={styles.srOnly} role="status">
        {done ? `우승: ${winner.name}` : ''}
      </p>

      <div className={styles.winnerRest} data-skip={skipped || undefined} style={vars}>
        {rest.length > 0 && (
          <ol className={styles.restList}>
            {rest.map((pl) => {
              const e = byId.get(pl.id)!;
              return (
                <li key={pl.id} className={styles.restItem}>
                  <RankThumb entry={e} />
                  <span className={styles.restText}>
                    <span className={styles.restLabel}>{placementLabel(pl.rank)}</span>
                    <span className={styles.restName}>{e.name}</span>
                  </span>
                </li>
              );
            })}
          </ol>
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
        <p className={styles.winnerNote} aria-live="polite">
          {done && submit !== null ? submitStatusText(submit) : ''}
        </p>
      </div>
    </div>
  );
}
