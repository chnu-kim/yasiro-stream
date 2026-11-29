import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { FastForward, Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { DIVISIONS, DIVISION_LABEL, divisionAvailable, rankingsHref } from '@/lib/awards/entries';
import { DRAW_LOADING_TEXT } from '@/lib/awards/client';
import {
  CEREMONY_EYEBROW,
  ceremonyLines,
  fitText,
  JUDGE_SEAT_LABEL,
  JUDGE_TITLE,
  PAGE_TITLE,
  CONFIRM_START_LABEL,
  RESULTS_LINK_LABEL,
  sizeLabel,
  START_LABEL,
  thirdPlaceNote,
} from '@/lib/awards/labels';
import { sizeOptions, thirdPlaceAvailable } from '@/lib/awards/options';
import type { AwardEntry, Division, SizeChoice } from '@/lib/awards/types';
import AwardsStage from './AwardsStage';
import type { StageIntro } from './stage/createStage';
import { launchFade, type LaunchPhase } from '@/lib/awards/launch';
import type { LaunchState } from './AwardsApp';
import styles from './awards.module.css';

// 입장 화면: 시상식장에 들어와 심사위원으로 위촉되는 흐름. 화면 전체가 3D 무대(AwardsStage)이고,
// 조명이 켜지면 제목 → 자막 한 줄(올해 후보 수) → "심사 시작하기"·"지금까지의 심사 결과" 버튼이 차례로 나온다.
// "심사 시작하기"를 누르면 심사위원 위촉장 모달(<dialog>)에서 부문·대진·3·4위전을 고르고 "시작하기"로 출발한다(2026-11-27 사용자 요청).
// 두 번째 방문부터는 짧은 연출(SEEN_KEY), 동작 줄이기면 완성된 장면. 건너뛰기: 첫 방문은 건너뛰기 버튼(2초 뒤 나타남)과 Esc만(무심코 눌러 오프닝을 놓치지 않게,
// 2026-11-27 사용자 결정), 재방문은 아무 곳이나 누르거나 아무 키나 눌러도 건너뛴다.
// 시작하면 이 화면이 막으로 남아(data-overlay) 무대 카메라가 첫 판 두 칸까지 가고, 대결 화면(아래에 먼저 붙음)으로 넘긴다(출발 연출 C안, AwardsApp).
const SEEN_KEY = 'yasiro-awards-intro-seen';

/** 연출 방식별 자막·버튼 시각(초, 무대 시계 출발 기준). 무대 시간표(stage/createStage STAGE_TIMELINES)와 맞물린다:
 *  제목 = title(6.2), 자막 한 줄은 그 뒤(7.2). captions[i] = i번째 줄이 나오는 시각, 마지막 줄은 남는다. 시간값은 판단 시작값 */
const CUES: Record<StageIntro, { title: number; captions: number[]; cta: number }> = {
  full: { title: 6.2, captions: [7.2], cta: 8.2 },
  short: { title: 1.3, captions: [1.8], cta: 2.2 },
  none: { title: 0, captions: [0], cta: 0 },
};

export default function SetupScreen({
  division,
  counts,
  nominees,
  sizeChoice,
  thirdRequested,
  headingRef,
  onDivision,
  onSize,
  onThird,
  drawing,
  drawError,
  onStart,
  launch,
  onLaunchPhase,
  onSkipLaunch,
  covering,
}: {
  division: Division;
  counts: Record<Division, number>;
  /** 무대에 올릴 후보(2026년에 한 게임). 자막의 후보 수도 이 값 */
  nominees: readonly AwardEntry[];
  sizeChoice: SizeChoice | null;
  thirdRequested: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  onDivision: (d: Division) => void;
  onSize: (c: SizeChoice) => void;
  onThird: (on: boolean) => void;
  /** 대진을 뽑는 요청이 진행 중(= 무대 출발 연출 중) */
  drawing: boolean;
  /** 뽑기 실패 문구. 없으면 null */
  drawError: string | null;
  onStart: () => void;
  /** 출발 연출 중이면 그 상태 */
  launch: LaunchState | null;
  onLaunchPhase: (phase: LaunchPhase) => void;
  onSkipLaunch: () => void;
  /** 출발 중 대결 화면이 이미 아래에 붙었다: nav를 띄우는 data-ceremony를 떼어 대결 화면이 평소 배치(카드 자리)로 놓이게 한다 */
  covering?: boolean;
}) {
  const n = counts[division];
  const options = sizeOptions(n);
  const selected = options.find((o) => o.size === sizeChoice);
  const note = selected === undefined ? null : thirdPlaceNote(selected.size, n);
  const canThird = selected !== undefined && thirdPlaceAvailable(selected.size, n);
  const canStart = divisionAvailable(n) && selected !== undefined && !drawing;
  const lines = ceremonyLines(nominees.length);

  // 연출 방식은 처음 한 번 정한다
  const [intro] = useState<StageIntro>(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'none';
    try {
      return window.localStorage.getItem(SEEN_KEY) === '1' ? 'short' : 'full';
    } catch {
      return 'full';
    }
  });
  const cues = CUES[intro];

  // 무대 시계가 출발한 뒤 경과 시간(초)을 큐 단위로 올린다. 건너뛰면 끝 시각으로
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
    const next = [cues.title, ...cues.captions, cues.cta].filter((c) => c > elapsed).sort((a, b) => a - b)[0];
    const wait = Math.max(0, next * 1000 - (performance.now() - (startedAt.current ?? 0)));
    const t = window.setTimeout(() => setElapsed(next), wait);
    return () => window.clearTimeout(t);
  }, [elapsed, cues]);

  const finished = elapsed >= cues.cta;
  useEffect(() => {
    if (!finished) return;
    try {
      window.localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // 저장 못 하면 다음에도 긴 연출이다
    }
  }, [finished]);

  const skip = () => {
    if (finished) return;
    setElapsed(cues.cta);
    setSkipKey((k) => k + 1);
  };
  // 대기 움직임 멈춤(WCAG 2.2.2: 5초 넘게 저절로 움직이는 것은 멈출 수 있어야 한다)
  const [paused, setPaused] = useState(false);
  const skipRef = useRef(skip);
  useEffect(() => {
    skipRef.current = skip;
  });
  useEffect(() => {
    if (finished || elapsed < 0) return;
    // 첫 방문은 Esc만, 재방문은 아무 키나
    const onKey = (e: KeyboardEvent) => {
      if (intro !== 'full' || e.key === 'Escape') skipRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished, elapsed, intro]);
  // 진행 중에 동작 줄이기가 켜지면 연출을 바로 끝낸다
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => {
      if (mq.matches) skipRef.current();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 지금 보이는 자막 줄: 나온 시각이 가장 늦은 줄. 앞의 두 줄은 다음 줄이 나오면 사라진다
  const captionIndex = cues.captions.reduce((acc, at, i) => (at >= 0 && elapsed >= at ? i : acc), -1);

  const dialogRef = useRef<HTMLDialogElement>(null);
  /** 위촉장을 열 때마다 올린다: 무대가 출발에만 쓰는 셰이더를 미리 굽는다 */
  const [warmKey, setWarmKey] = useState(0);
  const openSettings = () => {
    setWarmKey((k) => k + 1);
    dialogRef.current?.showModal();
    // 처음 초점은 주 행동(시작하기)에. 기본값이면 첫 라디오에 초점 테두리가 생겨 선택된 것처럼 보였다
    dialogRef.current?.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus();
  };
  const closeSettings = () => dialogRef.current?.close();

  return (
    <section
      className={styles.ceremony}
      data-launch={launch !== null || undefined}
      data-overlay={launch !== null || undefined}
      data-arrived={launch?.phase === 'handoff' || launch?.phase === 'fade' ? '' : undefined}
      data-handoff={launch?.phase === 'handoff' || launch?.phase === 'fade' || undefined}
      data-fade={launch?.phase === 'fade' || undefined}
      data-hide-footer={launch !== null ? '' : undefined}
      style={launch === null ? undefined : ({ ['--launch-fade' as string]: `${launchFade(launch.kind)}s` } as CSSProperties)}
      data-ceremony={covering ? undefined : ""}
      data-playing={(!finished && !drawing) || undefined}
      data-finished={finished || undefined}
      data-first={intro === 'full' || undefined}
      onPointerDown={finished || intro === 'full' ? undefined : skip}
    >
      <AwardsStage
        entries={nominees}
        intro={intro}
        launch={launch === null ? null : { kind: launch.kind, pair: launch.pair, field: launch.field }}
        onLaunchPhase={onLaunchPhase}
        warmKey={warmKey}
        skipKey={skipKey}
        paused={paused}
        onReady={onReady}
      />

      {/* 준비 박자: 포스터를 읽고 셰이더를 예열하는 동안(무대 시계 출발 전) 검은 화면 대신 "곧 시작된다"를 보인다 */}
      <div className={styles.preparing} data-hide={elapsed >= 0 || undefined} aria-hidden="true">
        <p className={styles.kicker}>{CEREMONY_EYEBROW}</p>
        <span className={styles.preparingLine} />
      </div>

      {/* 처음부터 보이는 조작: 연출 중에는 건너뛰기, 끝나면 대기 움직임 멈춤·재생 */}
      <button
        type="button"
        className={styles.stageControl}
        aria-label={launch !== null ? '출발 연출 건너뛰기' : finished ? (paused ? '움직임 재생' : '움직임 멈춤') : '연출 건너뛰기'}
        title={launch !== null ? '출발 연출 건너뛰기' : finished ? (paused ? '움직임 재생' : '움직임 멈춤') : '연출 건너뛰기'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => (launch !== null ? onSkipLaunch() : finished ? setPaused((p) => !p) : skip())}
      >
        {launch !== null ? <FastForward size={18} strokeWidth={1.8} aria-hidden="true" /> : finished ? paused ? <Play size={18} strokeWidth={1.8} aria-hidden="true" /> : <Pause size={18} strokeWidth={1.8} aria-hidden="true" /> : <FastForward size={18} strokeWidth={1.8} aria-hidden="true" />}
      </button>

      <header className={styles.ceremonyTop} data-show={elapsed >= cues.title || undefined}>
        <p className={styles.kicker}>{CEREMONY_EYEBROW}</p>
        {/* 상아 단색 제목(결과·순위와 같은 말투, 금은 트로피·링·선에만). 그림자는 따로 깐 복제 글자 */}
        <h1 ref={headingRef} tabIndex={-1} className={styles.ceremonyTitle}>
          <span className={styles.titleShade} aria-hidden="true">
            {PAGE_TITLE}
          </span>
          <span className={styles.titleFill}>{PAGE_TITLE}</span>
        </h1>
      </header>

      <div className={styles.ceremonyBottom}>
        {/* 자막은 보이는 연출용(aria-hidden). 스크린리더에는 세 줄을 한 번에 읽힌다 */}
        <p className={styles.srOnly}>{lines.map(([a, b]) => a + b).join(' ')}</p>
        {/* 대진을 뽑는 동안: 화면에는 쓰지 않고(출발 연출 위에 글자가 남았다, v2 1.0초) 화면 낭독기에만 */}
        <p className={styles.srOnly} role="status">
          {drawing ? DRAW_LOADING_TEXT : ''}
        </p>
        <p className={styles.caption} aria-hidden="true">
          {captionIndex >= 0 && (
            <span key={captionIndex} className={styles.captionLine} data-stay={captionIndex === lines.length - 1 || undefined}>
              {lines[captionIndex][0]}
              {lines[captionIndex][1] !== '' && <strong className={styles.captionStrong}>{lines[captionIndex][1]}</strong>}
            </span>
          )}
        </p>

        <div className={styles.cta} data-show={finished || undefined} inert={!finished}>
          <div className={styles.ctaRow}>
            <button type="button" className={styles.ctaButton} disabled={drawing || !DIVISIONS.some((d) => divisionAvailable(counts[d]))} onClick={openSettings}>
              {START_LABEL}
            </button>
            <Link href={rankingsHref(division)} className={styles.ctaSecondary}>
              {RESULTS_LINK_LABEL}
            </Link>
          </div>
          {drawError !== null && (
            <p role="alert" className={styles.note}>
              {drawError}
            </p>
          )}
        </div>
      </div>

      {/* 영화 같은 화면: 비네트·필름 그레인, 연출 중에는 위아래 레터박스(버튼이 나오면 걷힌다) */}
      <div className={styles.vignette} aria-hidden="true" />
      <div className={styles.letterbox} aria-hidden="true" />


      <dialog
        ref={dialogRef}
        className={styles.judgeDialog}
        aria-labelledby="judge-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSettings();
        }}
      >
        <div className={styles.judgeCard}>
          <header className={styles.judgeHead}>
            <p className={styles.kicker}>{JUDGE_SEAT_LABEL}</p>
            <h2 id="judge-title" className={styles.judgeTitle}>
              {JUDGE_TITLE}
            </h2>
          </header>

          <fieldset className={styles.judgeField}>
            <legend className={styles.judgeLegend}>부문</legend>
            <div className={styles.judgeOptions}>
              {DIVISIONS.map((d) => {
                const available = divisionAvailable(counts[d]);
                return (
                  <label key={d} className={styles.judgeOption}>
                    <input
                      type="radio"
                      name="division"
                      value={d}
                      checked={division === d}
                      disabled={!available}
                      aria-describedby={available ? undefined : 'division-note'}
                      onChange={() => onDivision(d)}
                    />
                    <span>{DIVISION_LABEL[d]}</span>
                    <span className={styles.judgeCount}>{counts[d]}</span>
                  </label>
                );
              })}
            </div>
            {DIVISIONS.some((d) => !divisionAvailable(counts[d])) && (
              <p id="division-note" className={styles.judgeNote}>
                후보가 3개 이상이어야 해요.
              </p>
            )}
          </fieldset>

          <fieldset className={styles.judgeField}>
            <legend className={styles.judgeLegend}>대진</legend>
            <div className={styles.judgeOptions}>
              {options.map((o) => (
                <label key={o.size} className={styles.judgeOption}>
                  <input
                    type="radio"
                    name="size"
                    value={String(o.size)}
                    checked={sizeChoice === o.size}
                    aria-describedby="size-fit"
                    onChange={() => onSize(o.size)}
                  />
                  <span>{sizeLabel(o)}</span>
                </label>
              ))}
            </div>
            {selected !== undefined && (
              <p id="size-fit" className={styles.judgeNote} aria-live="polite">
                {fitText(selected, n)}
              </p>
            )}
          </fieldset>

          <div className={styles.judgeField}>
            <label className={styles.judgeToggle}>
              <span>3·4위전 하기</span>
              <input
                type="checkbox"
                role="switch"
                checked={thirdRequested && canThird}
                disabled={!canThird}
                aria-describedby={note === null ? undefined : 'third-note'}
                onChange={(e) => onThird(e.target.checked)}
              />
            </label>
            {note !== null && (
              <p id="third-note" className={styles.judgeNote}>
                {note}
              </p>
            )}
          </div>

          <div className={styles.judgeActions}>
            <button type="button" className={styles.judgeCancel} onClick={closeSettings}>
              취소
            </button>
            <button
              type="button"
              className={styles.ctaButton}
              disabled={!canStart}
              data-autofocus=""
              onClick={() => {
                closeSettings();
                onStart();
              }}
            >
              {CONFIRM_START_LABEL}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
