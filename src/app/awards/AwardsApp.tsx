'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { defaultSizeChoice, coerceSizeChoice } from '@/lib/awards/options';
import { DEFAULT_THIRD_PLACE, defaultDivision, DIVISIONS, divisionEntries } from '@/lib/awards/entries';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { canRetrySubmit, classifyDraw, classifySubmit, drawFailureMessage, type DrawFailure, type SubmitStatus } from '@/lib/awards/client';
import { focusHeadingAfter, INITIAL_SCREEN, reduce } from '@/lib/awards/flow';
import { currentMatch } from '@/lib/awards/tournament';
import { restoreRun, SAVED_RUN_KEY, serializeRun, type RestoredRun } from '@/lib/awards/resume';
import type { AwardEntry, Division, SizeChoice, TournamentState } from '@/lib/awards/types';
import { awardsApi } from './awardsApi';
import { OpeningController, openingPosters, type CardRect } from './opening/controller';

import MatchScreen from './MatchScreen';
import ResultScreen from './ResultScreen';
import SetupScreen from './SetupScreen';
import styles from './awards.module.css';

// 화면 상태(setup | play | result)는 lib/awards/flow의 리듀서가 정한다. 설정 값은 화면과 따로 들고 있어
// "다시 하기"로 돌아와도 이전 선택이 남는다. 대진은 서버가 뽑아 서명해 주고(/api/awards/draw),
// 결과 화면에 들어가면 그 판을 자동으로 제출한다(/api/awards/submit). 집계 순위는 따로 된 페이지(/awards/rankings)다.
// 진행 중인 대진(token + picks)은 localStorage에 저장해 새로고침해도 이어 한다(검증은 lib/awards/resume restoreRun).
// 제출이 끝나거나(재시도할 수 없는 실패 포함) 처음으로 돌아가면 지운다.
const noopSubscribe = () => () => {};
/** 심사 시작 연출(카메라가 고리 안으로 → 암전) 길이. 대진 요청과 함께 기다린다. 동작 줄이기면 0 */
const LAUNCH_MS = 1500;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
/** 오프닝 키트가 아직 준비 중이면 이만큼까지 기다린다(그동안 입장 마지막 장면 그대로). 넘기면 옛 출발로 간다 */
const OPENING_READY_WAIT_MS = 4000;
const waitReady = (ctl: OpeningController, ms: number) =>
  new Promise<boolean>((resolve) => {
    if (ctl.ready) return resolve(true);
    const off = ctl.onReady((on) => {
      if (!on) return;
      window.clearTimeout(timer);
      off();
      resolve(true);
    });
    const timer = window.setTimeout(() => {
      off();
      resolve(ctl.ready);
    }, ms);
  });

// 저장된 대진은 브라우저에만 있어 서버 렌더와 첫 화면이 달라질 수 있다. 하이드레이션이 끝난 뒤에만 AwardsGame을
// 그리고, AwardsGame은 첫 렌더에서 localStorage를 읽어 바로 이어 할 화면으로 시작한다(설정 화면이 깜빡이지 않게).
export default function AwardsApp({ entries }: { entries: AwardEntry[] }) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!hydrated) return <div className={styles.wrap} aria-busy="true" />;
  return <AwardsGame entries={entries} />;
}

function AwardsGame({ entries }: { entries: AwardEntry[] }) {
  const [restored] = useState<RestoredRun | null>(() =>
    restoreRun(readSaved(), new Set(entries.map((e) => e.id)), Math.floor(Date.now() / 1000)),
  );
  const [screen, dispatch] = useReducer(reduce, INITIAL_SCREEN, (init) =>
    restored === null ? init : reduce(init, { type: 'resume', run: restored.run, token: restored.token }),
  );
  const counts = useMemo(
    () => Object.fromEntries(DIVISIONS.map((d) => [d, divisionEntries(entries, d).length])) as Record<Division, number>,
    [entries],
  );
  const [division, setDivision] = useState<Division>(() => defaultDivision(counts));
  const [thirdRequested, setThirdRequested] = useState(DEFAULT_THIRD_PLACE);
  const [sizeChoice, setSizeChoice] = useState<SizeChoice | null>(() => defaultSizeChoice(counts[defaultDivision(counts)]));
  // 궤도 그림은 부문 선택과 상관없이 2026년에 한 게임(올해의 시상식). 2026 후보가 없으면 전체로 대신한다
  const nominees = useMemo(() => {
    const year = divisionEntries(entries, '2026');
    return year.length > 0 ? year : entries;
  }, [entries]);
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  const changeDivision = (next: Division) => {
    setDivision(next);
    setSizeChoice((cur) => coerceSizeChoice(cur, counts[next]));
  };

  // 진행 중이면 고를 때마다, 결과 화면은 제출이 끝날 때까지 저장한다. 설정 화면이면(이어 할 수 없던 저장본 포함) 지운다
  const resumedToken = useRef<string | null>(restored?.token ?? null);
  const submittedToken = useRef<string | null>(null);
  useEffect(() => {
    if (screen.kind === 'setup') writeSaved(null);
    else if (screen.kind === 'play' || submittedToken.current !== screen.token) writeSaved(serializeRun(screen.run, screen.token));
  }, [screen]);

  const [draw, setDraw] = useState<{ kind: 'idle' } | { kind: 'loading' } | { kind: 'failed'; reason: DrawFailure }>({ kind: 'idle' });
  const drawing = useRef(false);

  // ── 오프닝(시작하기 → 첫 판, opening/O4-11): 입장 무대 위에서 이어지는 13.5초(띠에 비친 석상 → 뒤돌아 실물 → 92편).
  //    시작하기를 누르면 바로 출발하고 대진은 함께 요청한다. 응답이 오면 안무가 조용한 때(mount 신호) 대결 화면을 투명하게 붙이고,
  //    이음 시각(handoff)에 카드·머리말을 드러내며 무대를 걷는다(end). 동작 줄이기·WebGL 실패·키트 미준비는 옛 출발 ──
  const [ctl] = useState(() => new OpeningController());
  /** off = 오프닝 아님, running = 무대가 앞(대결 화면은 붙었어도 투명), out = 무대가 걷히는 중 */
  const [opening, setOpening] = useState<'off' | 'running' | 'out'>('off');
  const [entering, setEntering] = useState(false);
  const [openedRun, setOpenedRun] = useState(false);
  const pendingStart = useRef<{ run: TournamentState; token: string } | null>(null);
  const mountReady = useRef(false);
  const posterIndex = useMemo(() => new Map(openingPosters(nominees).map((p, i) => [p.id, i])), [nominees]);

  // 확인·녹화용 손잡이(window.__opening): 오프닝 시계·대진 쌍·카드 자리
  useEffect(() => {
    (window as unknown as { __opening?: OpeningController }).__opening = ctl;
  }, [ctl]);
  useEffect(
    () =>
      ctl.on((sig) => {
        if (sig === 'mount') {
          mountReady.current = true;
          const p = pendingStart.current;
          if (p) {
            pendingStart.current = null;
            dispatch({ type: 'start', run: p.run, token: p.token });
          }
        } else if (sig === 'handoff') {
          setEntering(false);
          setOpening('out');
        } else if (sig === 'end') {
          ctl.finish();
          setOpening('off');
        }
      }),
    [ctl],
  );

  const start = async () => {
    if (sizeChoice === null || drawing.current) return; // 시작 버튼이 막혀 있어 오지 않는다
    drawing.current = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const request = awardsApi.draw(division, sizeChoice, thirdRequested);
    // 오프닝: 무대(키트)가 준비됐으면 바로, 아니면 잠깐 기다렸다가. 그래도 안 되면 옛 출발
    let useOpening = false;
    if (!reduced) {
      setOpening('running');
      mountReady.current = false;
      pendingStart.current = null;
      if (await waitReady(ctl, OPENING_READY_WAIT_MS)) useOpening = ctl.start();
      if (!useOpening) setOpening('off');
    }
    if (!useOpening) {
      setDraw({ kind: 'loading' });
      const [res] = await Promise.all([request, wait(reduced ? 0 : LAUNCH_MS)]);
      drawing.current = false;
      const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
      if (outcome.ok) {
        setDraw({ kind: 'idle' });
        dispatch({ type: 'start', run: outcome.run, token: outcome.token });
      } else {
        setDraw({ kind: 'failed', reason: outcome.reason });
      }
      return;
    }
    const res = await request;
    drawing.current = false;
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (!outcome.ok) {
      // 오프닝을 멈추고 입장 대기 장면으로 되돌린 뒤 기존 오류 문구
      ctl.abort();
      setOpening('off');
      setDraw({ kind: 'failed', reason: outcome.reason });
      return;
    }
    const first = currentMatch(outcome.run);
    const ia = first ? posterIndex.get(first.a) : undefined;
    const ib = first ? posterIndex.get(first.b) : undefined;
    ctl.setDrawn(ia !== undefined && ib !== undefined ? [ia, ib] : null);
    setOpenedRun(true);
    setEntering(true);
    if (mountReady.current || ctl.mountOpen) dispatch({ type: 'start', run: outcome.run, token: outcome.token });
    else pendingStart.current = { run: outcome.run, token: outcome.token };
  };
  const onCardRects = (a: CardRect, b: CardRect) => {
    ctl.setCards(a, b, window.innerWidth, window.innerHeight);
  };

  // 결과 화면에 들어가면 그 판을 한 번 제출한다. 같은 token은 ref로 막는다(개발 모드의 effect 두 번 실행이
  // 가짜 409로 성공 문구를 덮어쓰지 않게). 응답이 늦게 와도 지금 token의 것만 반영한다.
  const [submit, setSubmit] = useState<SubmitStatus | null>(null);
  const send = (run: { picks: string[]; division: Division }, token: string, retried: boolean) => {
    submittedToken.current = token;
    setSubmit({ kind: 'sending', retried });
    awardsApi.submit(run.division, token, run.picks).then((res) => {
      if (submittedToken.current !== token) return;
      const status = classifySubmit(res.status, retried);
      setSubmit(status);
      // 결과가 정해졌으면(재시도 버튼이 없는 상태) 저장본을 지운다. 새로고침하면 설정 화면이다
      if (status.kind !== 'sending' && !canRetrySubmit(status)) writeSaved(null);
    });
  };
  useEffect(() => {
    // 새로고침으로 되살린 결과 화면은 앞서 제출이 끊겼을 수 있어 재시도로 보낸다(409면 이미 반영됨)
    if (screen.kind === 'result' && submittedToken.current !== screen.token) send(screen.run, screen.token, resumedToken.current === screen.token);
    // screen이 result로 바뀔 때 한 번만 보낸다(같은 token은 ref가 막는다)
  }, [screen]);

  const restart = () => {
    submittedToken.current = null;
    setSubmit(null);
    setOpenedRun(false);
    dispatch({ type: 'restart' });
  };

  // 누른 요소가 사라지거나 비활성이 되면(화면 전환, 첫 판까지 되돌리기) 그 화면 제목으로 포커스를 옮긴다.
  // 대결 중 고르기는 카드 버튼이 유지돼 포커스가 그대로 남는다. 규칙은 lib/awards/flow focusHeadingAfter.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const prevScreen = useRef(screen);
  useEffect(() => {
    if (focusHeadingAfter(prevScreen.current, screen)) headingRef.current?.focus();
    prevScreen.current = screen;
  }, [screen]);

  // 오프닝 동안은 설정 화면(무대)과 대결 화면이 함께 있다. 같은 자리(key)로 두어 무대가 다시 만들어지지 않게 한다
  const showSetup = screen.kind === 'setup' || (screen.kind === 'play' && opening !== 'off');
  if (screen.kind !== 'result') {
    return (
      <>
        {showSetup && (
          <SetupScreen
            key="setup"
            division={division}
            counts={counts}
            nominees={nominees}
            sizeChoice={sizeChoice}
            thirdRequested={thirdRequested}
            headingRef={screen.kind === 'setup' ? headingRef : undefined}
            onDivision={changeDivision}
            onSize={setSizeChoice}
            onThird={setThirdRequested}
            drawing={draw.kind === 'loading'}
            drawError={draw.kind === 'failed' ? drawFailureMessage(draw.reason) : null}
            onStart={start}
            opening={ctl}
            openingState={opening}
            under={screen.kind === 'play'}
          />
        )}
        {screen.kind === 'play' && (
          <MatchScreen
            key="match"
            run={screen.run}
            byId={byId}
            headingRef={headingRef}
            onPick={(winnerId, expectedIndex) => dispatch({ type: 'pick', winnerId, expectedIndex })}
            onUndo={() => dispatch({ type: 'undo' })}
            onRestart={restart}
            entering={entering && opening !== 'off'}
            opened={openedRun}
            onCardRects={onCardRects}
          />
        )}
      </>
    );
  }
  return (
    <>
      <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>
      <ResultScreen
        run={screen.run}
        byId={byId}
        nominees={nominees}
        headingRef={headingRef}
        submit={submit}
        onRetry={() => send(screen.run, screen.token, true)}
        onRestart={restart}
      />
    </>
  );
}

// localStorage는 막혀 있거나(사생활 보호 모드 등) 가득 찰 수 있다. 실패하면 이어 하기만 안 될 뿐 진행은 그대로다
function readSaved(): string | null {
  try {
    return window.localStorage.getItem(SAVED_RUN_KEY);
  } catch {
    return null;
  }
}
function writeSaved(value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(SAVED_RUN_KEY);
    else window.localStorage.setItem(SAVED_RUN_KEY, value);
  } catch {
    // 저장 실패는 무시한다
  }
}
