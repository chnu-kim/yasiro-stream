'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { defaultSizeChoice, coerceSizeChoice } from '@/lib/awards/options';
import { DEFAULT_THIRD_PLACE, defaultDivision, DIVISIONS, divisionEntries } from '@/lib/awards/entries';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { canRetrySubmit, classifyDraw, classifySubmit, drawFailureMessage, type DrawFailure, type SubmitStatus } from '@/lib/awards/client';
import { focusHeadingAfter, INITIAL_SCREEN, reduce } from '@/lib/awards/flow';
import { currentMatch, totalMatches } from '@/lib/awards/tournament';
import { restoreRun, SAVED_RUN_KEY, serializeRun, type RestoredRun } from '@/lib/awards/resume';
import type { AwardEntry, Division, SizeChoice } from '@/lib/awards/types';
import { awardsApi } from './awardsApi';
import { dropResultStage, prebuildResultStage, type OpeningApi } from './AwardsStage';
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
/** 오프닝(시작하기 → 첫 판, stage/opening/O5app): 키트가 아직 준비 중이면 이만큼 기다리고, 그래도 안 되면 지금 출발로 */
const OPENING_WAIT_MS = 4000;
/** 마지막 판이 뜬 뒤 결과 무대를 미리 만들기 시작하는 때. 라운드 라벨(ROUND_BEAT_MS)·카드 등장이 끝난 뒤라 만드는 동안의 멈춤이 움직임에 걸리지 않는다 */
const RESULT_PREBUILD_MS = 1500;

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

  // 오프닝: 입장 무대에 얹은 키트가 준비되면 손잡이가 온다. 시작하기를 누르면 무대가 첫 판까지 이어지고(대진은 동시에),
  // 대결 화면은 그 위에 숨은 채 얹혔다가 handoffAt에 나타난다. 입장 화면(무대)은 내리지 않고 대결 화면의 배경으로 남는다(backdrop).
  // 대결을 떠나면(처음으로·결과) 배경을 거둔다
  const openingApi = useRef<OpeningApi | null>(null);
  const openingWaiters = useRef<(() => void)[]>([]);
  const [openingVeil, setOpeningVeil] = useState<OpeningApi['veil'] | null>(null);
  const onOpening = (api: OpeningApi | null) => {
    openingApi.current = api;
    setOpeningVeil(api?.veil ?? null);
    // 녹화·확인용 표시(오프닝 준비됨)
    document.documentElement.toggleAttribute('data-awards-opening', api !== null);
    if (api) for (const w of openingWaiters.current.splice(0)) w();
  };
  const [opening, setOpening] = useState<'running' | 'backdrop' | null>(null);
  const [entering, setEntering] = useState(false);

  const start = async () => {
    if (sizeChoice === null || drawing.current) return; // 시작 버튼이 막혀 있어 오지 않는다
    drawing.current = true;
    setDraw({ kind: 'loading' });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const request = awardsApi.draw(division, sizeChoice, thirdRequested);
    let api = reduced ? null : openingApi.current;
    if (!reduced && api === null) {
      // 키트가 준비 중이면 잠깐 기다린다(재방문 짧은 입장 뒤 바로 누른 경우)
      await Promise.race([new Promise<void>((r) => openingWaiters.current.push(r)), wait(OPENING_WAIT_MS)]);
      api = openingApi.current;
    }
    if (api === null) {
      const launchMs = reduced ? 0 : LAUNCH_MS;
      const [res] = await Promise.all([request, wait(launchMs)]);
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
    const op = api;
    op.begin();
    setOpening('running');
    const res = await request;
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (!outcome.ok) {
      drawing.current = false;
      op.abort();
      setOpening(null);
      setDraw({ kind: 'failed', reason: outcome.reason });
      return;
    }
    const first = currentMatch(outcome.run);
    if (first) op.setPair([first.a, first.b]);
    // 대결 화면은 오프닝이 정한 시각(T2b 검정)에 숨긴 채 얹는다
    const untilMount = (op.mountAt - op.time()) * 1000;
    if (untilMount > 0) await wait(untilMount);
    drawing.current = false;
    setDraw({ kind: 'idle' });
    setEntering(true);
    dispatch({ type: 'start', run: outcome.run, token: outcome.token });
    // 무대 시계를 따라 첫 판을 넘겨받는다
    await new Promise<void>((resolve) => {
      const tick = () => {
        const t = op.time();
        if (t >= op.handoffAt) {
          setOpening('backdrop');
          setEntering(false);
          resolve();
        } else window.setTimeout(tick, Math.max(16, Math.min(100, (op.handoffAt - t) * 1000)));
      };
      tick();
    });
  };

  // 어워즈 화면에 있는 동안 사이트 Nav를 숨긴다(awards.module.css). 모듈 CSS는 다른 페이지로 옮겨도 남아 있어 문서 표시로 가둔다
  useEffect(() => {
    document.documentElement.toggleAttribute('data-awards-app', true);
    return () => document.documentElement.removeAttribute('data-awards-app');
  }, []);

  // 무대 배경은 대결 동안만: 처음으로(입장 화면)나 결과 화면으로 가면 거둔다(입장 화면은 대기 장면으로 돌아간다)
  const backdropOff = opening === 'backdrop' && screen.kind !== 'play';
  useEffect(() => {
    if (backdropOff) openingApi.current?.abort();
  }, [backdropOff]);
  const stageOpening = backdropOff ? null : opening;

  // 결과 무대 미리 만들기: 마지막 판(이 판을 고르면 결과)이 뜨면 화면 밖에서 결과 무대를 만들어 두고(우승작은 비워 둔다),
  // 결과 화면이 넘겨받는다(AwardsStage prebuildResultStage). 처음으로 돌아가거나 어워즈를 떠나면 버린다
  useEffect(() => {
    if (screen.kind === 'setup') {
      dropResultStage();
      return;
    }
    if (screen.kind !== 'play' || screen.run.picks.length !== totalMatches(screen.run) - 1) return;
    // 결승 두 편의 그림도 미리 읽어 둔다(우승작이 될 그림이 결과 화면이 붙은 뒤에 도착하지 않게)
    const final = currentMatch(screen.run);
    const finalists = final === null ? [] : [final.a, final.b].map((id) => byId.get(id)).filter((e) => e !== undefined);
    const t = window.setTimeout(() => prebuildResultStage(nominees, finalists), RESULT_PREBUILD_MS);
    return () => window.clearTimeout(t);
  }, [screen, nominees, byId]);
  useEffect(() => dropResultStage, []);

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
  // 오프닝 동안 남아 있는 입장 화면의 제목 자리(대결 화면 제목 ref를 덮어쓰지 않게)
  const spareHeading = useRef<HTMLHeadingElement>(null);
  const prevScreen = useRef(screen);
  useEffect(() => {
    if (focusHeadingAfter(prevScreen.current, screen)) headingRef.current?.focus();
    prevScreen.current = screen;
  }, [screen]);

  // 입장 화면과 대결 화면은 오프닝 동안 함께 있다(무대 위에 숨은 대결 화면). 같은 자리를 지켜 입장 무대가 다시 만들어지지 않게 한다
  if (screen.kind === 'setup' || screen.kind === 'play') {
    const showSetup = screen.kind === 'setup' || stageOpening !== null;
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
            headingRef={screen.kind === 'setup' ? headingRef : spareHeading}
            onDivision={changeDivision}
            onSize={setSizeChoice}
            onThird={setThirdRequested}
            drawing={draw.kind === 'loading'}
            drawError={draw.kind === 'failed' ? drawFailureMessage(draw.reason) : null}
            onStart={start}
            opening={stageOpening}
            openingVeil={openingVeil}
            onOpening={onOpening}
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
            entering={entering}
            onCards={(rects) => openingApi.current?.setCards(rects)}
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
