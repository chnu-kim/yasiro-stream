import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import Link from 'next/link';
import { FastForward, Pause, Play } from 'lucide-react';
import { rankingsHref } from '@/lib/awards/entries';
import { DIVISION_AWARD, PICKS_LINK_LABEL, RESULT_TITLE, RESULTS_LINK_LABEL } from '@/lib/awards/labels';
import { photoCaption, stillMedia } from '@/lib/awards/media';
import { orbitItems, PHOTO_ASPECT, PHOTO_TRIM } from '@/lib/awards/orbit';
import {
  HANDOFF_FADE_S,
  HANDOFF_MOVE_S,
  handoffFadeAt,
  handoffTarget,
  PHOTO_CARD_SCALE,
  PHOTO_CELL,
  photoResultScale,
  restRows,
  resultFrame,
  revealCues,
  stackRestNames,
  type Box,
  type ResultFrame,
} from '@/lib/awards/result';
import { placements } from '@/lib/awards/tournament';
import type { AwardEntry, TournamentState } from '@/lib/awards/types';
import { canRetrySubmit, submitStatusText, type SubmitStatus } from '@/lib/awards/client';
import AwardsStage from './AwardsStage';
import type { StageIntro } from './stage/createStage';
import styles from './awards.module.css';
import { peekHandoff } from './handoff';

// 결과 화면(3차 시안, 2차 리포트 3-3 C의 c안 + A 부문상 문법): 입장 무대로 돌아와 단 가운데 우승작 포스터가 주인공이 된다.
// 링이 포스터 위를 감싸 허리에서 끝나고 링 꼭대기에 작은 트로피가 앉는다. 영문 부문 라벨은 링 안 포스터 위, 이름은 포스터 바로 아래(상아 단색),
// 그 아래 준우승·3위 1px 선 목록과 테두리 버튼. 배치는 lib/awards/result resultFrame 하나가 정하고 무대(카메라)와 글자가 같이 따른다.
// 월드컵을 여러 판 하므로 짧게: 포스터 공개 0.2~1.1초, 이름 1.1초, 버튼 1.7초. 아무 데나 누르거나 아무 키나 누르면 바로 끝 모습.
// 동작 줄이기면 처음부터 끝 모습. 모두의 집계는 순위 페이지가 맡고, 제출 상태는 버튼 아래 한 줄(성공은 잠깐, 실패는 남는다).
// v2(결과 3차 심사 1): 현장 사진은 3:4 칸 가운데 16:9 액자 + 꼬리말, 그림이 없으면 링이 이름을 감싼다, 데스크톱 목록은 한 줄,
// 사이트 푸터를 숨긴다(data-hide-footer, 한 장면이라 스크롤하지 않는다). nav 흐림은 awards/layout.tsx가 맡는다.
const CUES: Record<StageIntro, { name: number; cta: number }> = {
  full: { name: 1.1, cta: 1.7 },
  short: { name: 1.1, cta: 1.7 },
  none: { name: 0, cta: 0 },
};
/** 결승 이음(아래)일 때: 카드 그림이 포스터 자리에 닿은 뒤 이름, 그 뒤 버튼(시안 가 녹화 그대로) */
const HANDOFF_CUES = { name: 1.2, cta: 2.4 };
/** 이 글자 수를 넘는 이름은 한 단계 작게(두 줄이 되어도 덩어리가 무겁지 않게) */
const LONG_NAME = 12;

/** 요소 안 글자 줄 중 가장 긴 줄의 폭(px). 줄을 못 재면 상자 폭 */
function textWidth(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  const widths = Array.from(range.getClientRects(), (r) => r.width);
  return widths.length > 0 ? Math.ceil(Math.max(...widths)) : el.offsetWidth;
}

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
  const rows = restRows(rest);

  const [intro] = useState<StageIntro>(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'short'));
  // 그림 없는 우승작(또는 그림을 못 읽음): 포스터 자리에 빛만 남고 이름은 그 빛 가운데로
  const [hasImage, setHasImage] = useState(() => orbitItems([winner], 1).length > 0);
  /** 우승작 그림이 나타나기 시작한 무대 시각(null = 아직). 이름은 그림 뒤에 뜬다(lib/awards/result revealCues) */
  const [artAt, setArtAt] = useState<number | null>(null);
  const [handed] = useState(() => (intro === 'none' ? null : peekHandoff(champion.id)));
  const handoff = handed?.handoff ?? null;
  const cues = revealCues(handoff === null ? CUES[intro] : HANDOFF_CUES, hasImage ? artAt : 'none');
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
  }, [elapsed, cues.name, cues.cta]);
  const finished = elapsed >= cues.cta;
  const skip = () => {
    if (finished) return;
    setElapsed(Number.POSITIVE_INFINITY);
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

  // 현장 사진 우승작: 3:4 칸 가운데 사진 액자(무대, PHOTO_CELL 'wide'면 칸 자체가 사진 비율) + 바로 아래 꼬리말(대결 카드와 같은 규칙·문구)
  const still = stillMedia(winner);
  const isPhoto = hasImage && still.kind === 'photo';
  const caption = isPhoto ? photoCaption(still.date, winner.firstPlayed) : null;

  // 배치: 무대 크기 + 글자 덩어리 높이 → 포스터 자리. 무대(카메라)와 글자가 같은 값을 쓴다
  const sectionRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const kickerRef = useRef<HTMLSpanElement>(null);
  const nameRef = useRef<HTMLParagraphElement>(null);
  const [frame, setFrame] = useState<ResultFrame | null>(null);
  useLayoutEffect(() => {
    const section = sectionRef.current;
    const body = bodyRef.current;
    const kicker = kickerRef.current;
    const name = nameRef.current;
    if (section === null || body === null || kicker === null || name === null) return;
    const measure = () => {
      const r = section.getBoundingClientRect();
      const navH = parseFloat(getComputedStyle(section).getPropertyValue('--nav-h')) || 64;
      const next = resultFrame({
        width: r.width,
        height: r.height,
        navH: Math.max(0, navH - Math.max(0, r.top + window.scrollY)),
        bodyH: body.offsetHeight,
        kickerW: kicker.offsetWidth,
        // 그림이 없으면 링이 이름을 감싼다. 폭은 글자 줄 중 가장 긴 줄(두 줄로 접힌 이름은 상자가 max-width만큼 넓다)
        ...(hasImage ? {} : { name: { w: textWidth(name), h: name.offsetHeight } }),
        ...(isPhoto ? { photo: { aspect: PHOTO_ASPECT, cell: PHOTO_CELL } } : {}),
      });
      setFrame((prev) => (prev !== null && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    ro.observe(body);
    ro.observe(kicker);
    ro.observe(name);
    return () => ro.disconnect();
  }, [hasImage, isPhoto]);

  // 결승 이음(2026-12-15 사용자 선택 '가'): 결승에서 고른 카드 그림이 끊기지 않고 카드 자리에서 포스터 자리로 커진다.
  // 무대 시계가 출발하면(onReady) 옮기기 시작하고, 닿은 뒤 3D 포스터가 켜지고(createStage, StageItem.handoff), 다 켜지면 흐려진다.
  // 시각·도착 자리는 lib/awards/result HANDOFF_*·handoffTarget·handoffFadeAt. 건너뛰면 바로 치운다
  const [handoffTo, setHandoffTo] = useState<Box | null>(null);
  const [handoffGone, setHandoffGone] = useState(false);
  // 결승에서 미리 디코딩해 둔 <img>(MatchScreen warmHandoffImg)를 그대로 붙인다
  const handoffImg = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const host = handoffImg.current;
    if (host === null || handed === null) return;
    host.replaceChildren(handed.img);
  }, [handed]);
  const moving = handoff !== null && elapsed >= 0;
  useEffect(() => {
    if (!moving || frame === null) return;
    const s = sectionRef.current!.getBoundingClientRect();
    const to = handoffTarget(frame, s);
    // 출발 자리가 한 번 그려진 뒤에 바꾼다(같은 프레임에 바꾸면 transition 없이 도착 자리로 뛴다)
    const r = requestAnimationFrame(() => setHandoffTo((prev) => (prev !== null && JSON.stringify(prev) === JSON.stringify(to) ? prev : to)));
    return () => cancelAnimationFrame(r);
  }, [moving, frame]);
  const fadeAt = handoffFadeAt(hasImage ? artAt : 'none');
  useEffect(() => {
    if (!moving || fadeAt === null || startedAt.current === null) return;
    const wait = Math.max(0, fadeAt * 1000 - (performance.now() - startedAt.current));
    const t = window.setTimeout(() => setHandoffGone(true), wait);
    return () => window.clearTimeout(t);
  }, [moving, fadeAt]);
  const handoffSkipped = handoff !== null && elapsed === Number.POSITIVE_INFINITY;
  const handoffBox = handoffTo ?? handoff?.from;

  const vars = (frame === null
    ? {}
    : {
        '--poster-top': `${frame.posterTop}px`,
        '--poster-mid': `${frame.posterTop + frame.posterH / 2}px`,
        '--poster-w': `${frame.posterW}px`,
        '--kicker-bottom': `${frame.kickerBottom}px`,
        '--body-top': `${frame.bodyTop}px`,
        '--art-bottom': `${frame.artBottom}px`,
      }) as CSSProperties;

  const note = finished && submit !== null ? submitStatusText(submit) : '';

  return (
    <section
      ref={sectionRef}
      className={styles.ceremony}
      data-ceremony=""
      data-result=""
      data-playing={!finished || undefined}
      data-finished={finished || undefined}
      data-noimage={!hasImage || undefined}
      data-hide-footer=""
      onPointerDown={finished ? undefined : skip}
      style={vars}
    >
      <AwardsStage
        entries={nominees}
        intro={intro}
        launching={false}
        skipKey={skipKey}
        paused={paused}
        onReady={onReady}
        hero={winner}
        heroHandoff={handoff !== null}
        heroFrame={frame}
        onHeroImage={(ok, at) => (ok ? setArtAt(at ?? 0) : setHasImage(false))}
      />

      {handoff !== null && handoffBox !== undefined && !handoffSkipped && (
        <div
          className={styles.handoff}
          aria-hidden="true"
          data-kind={handoff.kind}
          data-moving={handoffTo !== null || undefined}
          data-gone={handoffGone || undefined}
          style={
            {
              left: handoffBox.left,
              top: handoffBox.top,
              width: handoffBox.width,
              height: handoffBox.height,
              '--lift': handoff.lift,
              '--move': `${HANDOFF_MOVE_S}s`,
              '--fade': `${HANDOFF_FADE_S}s`,
              '--photo-from': PHOTO_CARD_SCALE,
              '--photo-to': photoResultScale(PHOTO_TRIM.x),
            } as CSSProperties
          }
        >
          <span ref={handoffImg} className={styles.handoffImg} />
          <span className={styles.handoffBar} />
        </div>
      )}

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

      <h2 ref={headingRef} tabIndex={-1} className={styles.srOnly}>
        {RESULT_TITLE}
      </h2>
      {/* 링 안, 포스터 위: 영문 부문 라벨(Cinzel 12, 회색) */}
      <p className={`${styles.kicker} ${styles.resultKicker}`} data-show={elapsed >= 0 || undefined}>
        <span ref={kickerRef}>{DIVISION_AWARD[run.division]}</span>
      </p>

      {caption !== null && (
        <p className={styles.resultCaption} data-show={elapsed >= cues.name || undefined}>
          {caption}
        </p>
      )}

      {/* 포스터 아래에 붙는 글자 덩어리. 높이를 재서 포스터 크기를 정하므로 숨겨도 자리는 차지한다(opacity) */}
      <div ref={bodyRef} className={styles.resultBody} data-ready={frame !== null || undefined}>
        <p ref={nameRef} className={styles.resultName} data-show={elapsed >= cues.name || undefined} data-long={winner.name.length > LONG_NAME || undefined}>
          {winner.name}
        </p>
        <div className={styles.resultMore} data-show={finished || undefined} inert={!finished}>
          {rows.length > 0 && (
            <ul className={styles.resultRest}>
              {rows.map((row) => (
                <li key={row.label} data-stack={stackRestNames(row.ids.map((id) => byId.get(id)!.name)) || undefined}>
                  <span className={styles.resultRestLabel}>{row.label}</span>
                  <span className={styles.resultRestNames}>
                    {row.ids.map((id, i) => (
                      <span key={id}>
                        {i > 0 && (
                          <span className={styles.resultRestSep} aria-hidden="true">
                            ·
                          </span>
                        )}
                        {byId.get(id)!.name}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.resultActions}>
            <button type="button" className={styles.resultAction} onClick={onRestart}>
              다시 하기
            </button>
            <Link href={rankingsHref(run.division)} className={styles.resultAction}>
              {RESULTS_LINK_LABEL}
            </Link>
            {/* 선정 부문은 2026년 방송 기록이라 올해의 게임 결과에만(2026-12-29 사용자 선택) */}
            {run.division === '2026' && (
              <Link href="/awards/picks" className={styles.resultAction}>
                {PICKS_LINK_LABEL}
              </Link>
            )}
          </div>
          <p className={styles.resultNote} aria-live="polite" data-kind={submit?.kind}>
            <span key={note}>{note}</span>
            {submit !== null && canRetrySubmit(submit) && (
              <button type="button" className={styles.resultRetry} onClick={onRetry}>
                다시 보내기
              </button>
            )}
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
