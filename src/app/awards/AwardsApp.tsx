'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { defaultSizeChoice, coerceSizeChoice } from '@/lib/awards/options';
import { DEFAULT_THIRD_PLACE, defaultDivision, DIVISIONS, divisionEntries } from '@/lib/awards/entries';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { canRetrySubmit, classifyDraw, classifySubmit, drawFailureMessage, type DrawFailure, type SubmitStatus } from '@/lib/awards/client';
import { focusHeadingAfter, INITIAL_SCREEN, reduce } from '@/lib/awards/flow';
import { restoreRun, SAVED_RUN_KEY, serializeRun, type RestoredRun } from '@/lib/awards/resume';
import type { AwardEntry, Division, SizeChoice, TournamentState } from '@/lib/awards/types';
import { stillMedia } from '@/lib/awards/media';
import { stageTextureUrl } from '@/lib/awards/orbit';
import { currentMatch } from '@/lib/awards/tournament';
import type { OpeningController } from './opening/runtime';
import { awardsApi } from './awardsApi';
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
/** 오프닝: 시작했는데 키트가 아직 준비 중이면 이만큼 기다린다. 넘기면 지금 출발(LAUNCH)로 */
const OPENING_WAIT_MS = 4000;
/** 이음 뒤 무대를 걷는 시간(캔버스 0.5초 페이드 + 여유) */
const HANDOFF_MS = 650;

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
  // 오프닝 92편 포스터 판(무대에 올린 후보 = 2026년에 한 게임). 그림 없는 게임은 이름 칸
  const openingPosters = useMemo(
    () =>
      nominees.map((e) => {
        const m = stillMedia(e);
        return { id: e.id, name: e.name, no: e.no, url: m.kind === 'specimen' ? null : stageTextureUrl(m.url), kind: m.kind === 'photo' ? ('photo' as const) : ('poster' as const) };
      }),
    [nominees],
  );
  const posterIndex = useMemo(() => new Map(nominees.map((e, i) => [e.id, i])), [nominees]);

  // 오프닝(4차) 상태: off | running(무대만, 대결 화면은 밑에 숨어 마운트될 수 있다) | handoff(무대가 걷힌다)
  const [opening, setOpening] = useState<'off' | 'running' | 'handoff'>('off');
  const [openingReady, setOpeningReady] = useState(false);
  /** 지금 대결 화면이 오프닝에서 넘어왔는가(넘어온 판은 부문 카드·암전 없이 나타난다) */
  const [fromOpening, setFromOpening] = useState(false);
  const openingCtrl = useRef<OpeningController | null>(null);
  const onOpening = (c: OpeningController | null) => {
    openingCtrl.current = c;
    if (c === null) return setOpeningReady(false);
    void c.ready.then(() => {
      if (openingCtrl.current === c) setOpeningReady(true);
    });
  };
  // 대진 응답: 오프닝 중에는 무대가 마운트 시각을 알릴 때까지 들고 있는다
  const pendingRun = useRef<{ run: TournamentState; token: string } | null>(null);
  const mountWanted = useRef(false);
  const mountPending = () => {
    const p = pendingRun.current;
    if (!p || !mountWanted.current) return;
    pendingRun.current = null;
    setDraw({ kind: 'idle' });
    dispatch({ type: 'start', run: p.run, token: p.token });
  };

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

  const finishDraw = (res: Awaited<ReturnType<typeof awardsApi.draw>>) => {
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (outcome.ok) {
      setDraw({ kind: 'idle' });
      dispatch({ type: 'start', run: outcome.run, token: outcome.token });
    } else {
      setDraw({ kind: 'failed', reason: outcome.reason });
    }
  };

  // 오프닝: '시작하기' 뒤 첫 판까지 16초. 대진은 동시에 보내고, 무대가 마운트 시각을 알리면 대결 화면을 밑에 마운트한다
  const startOpening = async (ctrl: OpeningController, size: SizeChoice) => {
    drawing.current = true;
    setDraw({ kind: 'loading' });
    setOpening('running');
    const drawP = awardsApi.draw(division, size, thirdRequested);
    const ready = await Promise.race([ctrl.ready.then(() => true), wait(OPENING_WAIT_MS).then(() => false)]);
    if (!ready || ctrl.phase !== 'idle') {
      // 키트가 늦으면 지금 출발로(예외 ①)
      setOpening('off');
      const [res] = await Promise.all([drawP, wait(LAUNCH_MS)]);
      drawing.current = false;
      return finishDraw(res);
    }
    mountWanted.current = false;
    pendingRun.current = null;
    ctrl.events = {
      onMount: () => {
        mountWanted.current = true;
        mountPending();
      },
      onHandoff: () => {
        setOpening('handoff');
        window.setTimeout(() => setOpening('off'), HANDOFF_MS);
      },
    };
    ctrl.start();
    setFromOpening(true);
    const res = await drawP;
    drawing.current = false;
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (!outcome.ok) {
      // 실패(예외 ③): 오프닝을 멈추고 입장 대기 장면으로 돌아가 기존 오류 문구
      ctrl.abort();
      setOpening('off');
      setFromOpening(false);
      setDraw({ kind: 'failed', reason: outcome.reason });
      return;
    }
    const m = currentMatch(outcome.run);
    const ia = m ? posterIndex.get(m.a) : undefined;
    const ib = m ? posterIndex.get(m.b) : undefined;
    ctrl.setPair(ia !== undefined && ib !== undefined ? [ia, ib] : null);
    pendingRun.current = { run: outcome.run, token: outcome.token };
    mountPending();
  };

  const start = async () => {
    if (sizeChoice === null || drawing.current) return; // 시작 버튼이 막혀 있어 오지 않는다
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctrl = openingCtrl.current;
    // 동작 줄이기면 오프닝 없이(예외 ④). WebGL 실패면 ctrl이 없다(예외 ⑤)
    if (!reduce && ctrl !== null && (ctrl.phase === 'idle' || ctrl.phase === 'loading')) return startOpening(ctrl, sizeChoice);
    drawing.current = true;
    setDraw({ kind: 'loading' });
    const launchMs = reduce ? 0 : LAUNCH_MS;
    const [res] = await Promise.all([awardsApi.draw(division, sizeChoice, thirdRequested), wait(launchMs)]);
    drawing.current = false;
    finishDraw(res);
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
    setFromOpening(false);
    submittedToken.current = null;
    setSubmit(null);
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

  const setupEl =
    screen.kind === 'setup' || opening !== 'off' ? (
      <SetupScreen
        division={division}
        counts={counts}
        nominees={nominees}
        sizeChoice={sizeChoice}
        thirdRequested={thirdRequested}
        headingRef={headingRef}
        onDivision={changeDivision}
        onSize={setSizeChoice}
        onThird={setThirdRequested}
        drawing={draw.kind === 'loading' && opening === 'off'}
        drawError={draw.kind === 'failed' ? drawFailureMessage(draw.reason) : null}
        onStart={start}
        opening={opening}
        openingReady={openingReady}
        openingPosters={openingPosters}
        onOpening={onOpening}
      />
    ) : null;
  if (screen.kind === 'setup') return setupEl;
  if (screen.kind === 'play') {
    return (
      <>
        {setupEl}
        <MatchScreen
          run={screen.run}
          byId={byId}
          headingRef={headingRef}
          onPick={(winnerId, expectedIndex) => dispatch({ type: 'pick', winnerId, expectedIndex })}
          onUndo={() => dispatch({ type: 'undo' })}
          onRestart={restart}
          entering={opening === 'running' ? 'hidden' : fromOpening ? 'reveal' : undefined}
          onCards={(cards) => openingCtrl.current?.setCards(cards)}
        />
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
