'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { defaultSizeChoice, coerceSizeChoice } from '@/lib/awards/options';
import { DEFAULT_THIRD_PLACE, defaultDivision, DIVISIONS, divisionEntries } from '@/lib/awards/entries';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { canRetrySubmit, classifyDraw, classifySubmit, drawFailureMessage, type DrawFailure, type SubmitStatus } from '@/lib/awards/client';
import { focusHeadingAfter, INITIAL_SCREEN, reduce } from '@/lib/awards/flow';
import { restoreRun, SAVED_RUN_KEY, serializeRun, type RestoredRun } from '@/lib/awards/resume';
import { cssDelay, DECODE_CAP, DRAW_GIVE_UP, LAUNCH_PLANS, launchKind, launchSchedule, readyTime, type LaunchKind } from '@/lib/awards/launch';
import { preloadUrl } from '@/lib/awards/media';
import { currentMatch } from '@/lib/awards/tournament';
import type { AwardEntry, Division, SizeChoice } from '@/lib/awards/types';
import { awardsApi } from './awardsApi';
import LaunchRing from './LaunchRing';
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
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
/** 이 세션(새로고침 전)에 출발 연출을 본 적이 있는가. 있으면 짧은 판(lib/awards/launch). localStorage에는 두지 않는다 */
let launchedThisSession = false;

/** 출발 연출 상태(시각은 출발 기준 초, lib/awards/launch). squeezeAt이 정해지면 대결 화면이 붙어 있다 */
interface LaunchState {
  kind: LaunchKind;
  t0: number;
  squeezeAt: number | null;
  /** 무대(입장 화면)를 내렸다 */
  stageGone: boolean;
  /** 무대가 흐려지기 시작할 때까지(CSS 지연, 대결 화면이 붙은 순간 기준) */
  stageOut: string | null;
  failed: boolean;
}

/** 첫 판 그림 두 장을 decode한다. 끝나면 그 시각(performance.now), 상한(DECODE_CAP)을 넘기면 null */
async function decodeFirst(urls: (string | null)[]): Promise<number | null> {
  const jobs = urls.flatMap((url) => {
    if (url === null) return [];
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = url;
    return [img.decode().catch(() => {})];
  });
  const done = Promise.all(jobs).then(() => performance.now());
  return Promise.race([done, wait(DECODE_CAP * 1000).then(() => null)]);
}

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

  // 출발 A안(lib/awards/launch): 무대가 링 정면으로 가는 동안 대진을 받고, 첫 판 그림을 decode한 뒤(상한 0.4초)
  // 대결 화면을 무대 위에 (보이지 않게) 붙인다. 2D 링이 VS 자리로 조여지는 동안 카드가 떠오르고, 끝나면 무대를 내린다.
  // 동작 줄이기면 연출 없이 응답이 오는 즉시 대결 화면이다
  const [launch, setLaunch] = useState<LaunchState | null>(null);
  const launchRef = useRef(launch);
  useEffect(() => {
    launchRef.current = launch;
  });
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const at = (t0: number, sec: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, Math.max(0, t0 + sec * 1000 - performance.now())));
  };
  const start = async (t0: number) => {
    if (sizeChoice === null || drawing.current) return; // 시작 버튼이 막혀 있어 오지 않는다
    drawing.current = true;
    setDraw({ kind: 'loading' });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const kind = launchKind(launchedThisSession);
    if (!reduced) {
      launchedThisSession = true;
      setLaunch({ kind, t0, squeezeAt: null, stageGone: false, stageOut: null, failed: false });
    }
    const res = await Promise.race([
      awardsApi.draw(division, sizeChoice, thirdRequested),
      wait(DRAW_GIVE_UP * 1000).then(() => ({ status: 0, body: null })),
    ]);
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (!outcome.ok) {
      drawing.current = false;
      setDraw({ kind: 'failed', reason: outcome.reason });
      if (!reduced) {
        setLaunch((l) => (l === null ? l : { ...l, failed: true }));
        at(performance.now(), 0.4, () => setLaunch(null));
      }
      return;
    }
    if (reduced) {
      drawing.current = false;
      setDraw({ kind: 'idle' });
      dispatch({ type: 'start', run: outcome.run, token: outcome.token });
      return;
    }
    const drawAt = (performance.now() - t0) / 1000;
    const first = currentMatch(outcome.run);
    const urls = first === null ? [] : [first.a, first.b].map((id) => { const e = byId.get(id); return e === undefined ? null : preloadUrl(e); });
    const decoded = await decodeFirst(urls);
    const plan = LAUNCH_PLANS[kind];
    const s = launchSchedule(plan, readyTime(drawAt, decoded === null ? null : (decoded - t0) / 1000));
    at(t0, s.mountAt, () => {
      drawing.current = false;
      setDraw({ kind: 'idle' });
      const stageOut = cssDelay(s.squeezeAt + plan.stageOutAfter, (performance.now() - t0) / 1000);
      setLaunch((l) => (l === null ? l : { ...l, squeezeAt: s.squeezeAt, stageOut }));
      dispatch({ type: 'start', run: outcome.run, token: outcome.token });
    });
    at(t0, s.unmountAt, () => setLaunch((l) => (l === null ? l : { ...l, stageGone: true })));
    at(t0, s.readyAt, () => {
      setLaunch(null);
      headingRef.current?.focus();
    });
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
    dispatch({ type: 'restart' });
  };

  // 누른 요소가 사라지거나 비활성이 되면(화면 전환, 첫 판까지 되돌리기) 그 화면 제목으로 포커스를 옮긴다.
  // 대결 중 고르기는 카드 버튼이 유지돼 포커스가 그대로 남는다. 규칙은 lib/awards/flow focusHeadingAfter.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const prevScreen = useRef(screen);
  useEffect(() => {
    // 출발 연출 중에는 대결 화면이 아직 inert라 끝날 때(start의 readyAt) 옮긴다
    if (focusHeadingAfter(prevScreen.current, screen) && launchRef.current === null) headingRef.current?.focus();
    prevScreen.current = screen;
  }, [screen]);
  const spareRef = useRef<HTMLHeadingElement>(null);

  // 입장 화면(무대)과 대결 화면은 같은 자리(조각 안 순서)에 그려 출발 연출 동안 함께 산다. 링은 둘 바깥에
  const showSetup = screen.kind === 'setup' || (screen.kind === 'play' && launch !== null && !launch.stageGone);
  if (screen.kind !== 'result') {
    return (
      <>
        {showSetup ? (
          <SetupScreen
            division={division}
            counts={counts}
            nominees={nominees}
            sizeChoice={sizeChoice}
            thirdRequested={thirdRequested}
            headingRef={screen.kind === 'setup' ? headingRef : spareRef}
            onDivision={changeDivision}
            onSize={setSizeChoice}
            onThird={setThirdRequested}
            drawing={draw.kind === 'loading' || screen.kind === 'play'}
            launch={launch === null || launch.failed ? null : launch.kind}
            launchT0={launch?.t0}
            leaving={screen.kind === 'play' ? (launch?.stageOut ?? '0ms') : null}
            drawError={draw.kind === 'failed' ? drawFailureMessage(draw.reason) : null}
            onStart={start}
          />
        ) : null}
        {screen.kind === 'play' ? (
          <MatchScreen
            run={screen.run}
            byId={byId}
            headingRef={headingRef}
            entering={launch === null || launch.squeezeAt === null ? null : { kind: launch.kind, t0: launch.t0, squeezeAt: launch.squeezeAt }}
            onPick={(winnerId, expectedIndex) => dispatch({ type: 'pick', winnerId, expectedIndex })}
            onUndo={() => dispatch({ type: 'undo' })}
            onRestart={restart}
          />
        ) : null}
        {launch !== null ? <LaunchRing kind={launch.kind} t0={launch.t0} division={division} squeezeAt={launch.squeezeAt} failed={launch.failed} /> : null}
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
