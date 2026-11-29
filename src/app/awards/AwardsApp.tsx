'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { defaultSizeChoice, coerceSizeChoice } from '@/lib/awards/options';
import { DEFAULT_THIRD_PLACE, defaultDivision, DIVISIONS, divisionEntries } from '@/lib/awards/entries';
import { PAGE_TITLE } from '@/lib/awards/labels';
import { canRetrySubmit, classifyDraw, classifySubmit, drawFailureMessage, type DrawFailure, type SubmitStatus } from '@/lib/awards/client';
import { focusHeadingAfter, INITIAL_SCREEN, reduce } from '@/lib/awards/flow';
import { restoreRun, SAVED_RUN_KEY, serializeRun, type RestoredRun } from '@/lib/awards/resume';
import { LAUNCH_SEEN_KEY, launchKind, type LaunchKind, type LaunchPhase } from '@/lib/awards/launch';
import { currentMatch } from '@/lib/awards/tournament';
import type { AwardEntry, Division, SizeChoice } from '@/lib/awards/types';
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
// 출발 연출 C안(lib/awards/launch): '시작하기' 뒤 설정 화면(3D 무대)을 막으로 남긴 채 대결 화면을 그 아래에 먼저 붙이고,
// 무대 카메라가 첫 판 두 칸 앞에 서서 두 칸이 카드 자리와 맞으면 막을 걷는다. 동작 줄이기면 막 없이 바로 첫 판
const noopSubscribe = () => () => {};
export interface LaunchState {
  kind: LaunchKind;
  pair: readonly [AwardEntry, AwardEntry] | null;
  /** D3-01: 대진의 나머지 후보(최대 14편, 둘레에서 함께 솟는다) */
  field?: readonly AwardEntry[];
  phase: LaunchPhase;
}
function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function writeFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // 저장 못 하면 다음에도 긴 판이다
  }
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

  const [launch, setLaunch] = useState<LaunchState | null>(null);
  /** 첫 판이 출발 연출(또는 동작 줄이기 즉시)로 들어왔다: 대결 화면의 부문 카드·등장 애니메이션을 건너뛴다 */
  const [launched, setLaunched] = useState(false);
  const skipped = useRef(false);
  const start = async () => {
    if (sizeChoice === null || drawing.current) return; // 시작 버튼이 막혀 있어 오지 않는다
    drawing.current = true;
    skipped.current = false;
    setDraw({ kind: 'loading' });
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (motion) setLaunch({ kind: launchKind(readFlag(LAUNCH_SEEN_KEY)), pair: null, phase: 'cover' });
    const res = await awardsApi.draw(division, sizeChoice, thirdRequested);
    drawing.current = false;
    const outcome = classifyDraw(res.status, res.body, new Set(byId.keys()));
    if (!outcome.ok) {
      setLaunch(null);
      setDraw({ kind: 'failed', reason: outcome.reason });
      return;
    }
    setDraw({ kind: 'idle' });
    setLaunched(true);
    // 대결 화면은 무대 막 아래에 바로 붙인다(무대가 카드 자리를 잰다). 첫 판 두 게임을 무대에 넘긴다
    dispatch({ type: 'start', run: outcome.run, token: outcome.token });
    const m = currentMatch(outcome.run);
    const a = m === null ? undefined : byId.get(m.a);
    const b = m === null ? undefined : byId.get(m.b);
    if (!motion || skipped.current || a === undefined || b === undefined) setLaunch(null);
    else {
      const field = outcome.run.bracket.slots
        .filter((id): id is string => id !== null && id !== m?.a && id !== m?.b)
        .slice(0, 14)
        .map((id) => byId.get(id))
        .filter((e): e is AwardEntry => e !== undefined);
      setLaunch((l) => (l === null ? l : { ...l, pair: [a, b], field }));
    }
  };
  const onLaunchPhase = (phase: LaunchPhase) => {
    if (phase === 'done') {
      writeFlag(LAUNCH_SEEN_KEY);
      setLaunch(null);
    } else setLaunch((l) => (l === null || l.phase === phase ? l : { ...l, phase }));
    // 'handoff'부터 대결 화면이 무대 위에 올라온다(무대는 뒤에 어둡게 남았다가 'fade'에 물러난다)
  };
  // 건너뛰기: 대진이 이미 왔으면 바로 첫 판, 아직이면 오는 대로
  const skipLaunch = () => {
    skipped.current = true;
    if (!drawing.current) setLaunch(null);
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
    setLaunched(false);
    submittedToken.current = null;
    setSubmit(null);
    dispatch({ type: 'restart' });
  };

  // 누른 요소가 사라지거나 비활성이 되면(화면 전환, 첫 판까지 되돌리기) 그 화면 제목으로 포커스를 옮긴다.
  // 대결 중 고르기는 카드 버튼이 유지돼 포커스가 그대로 남는다. 규칙은 lib/awards/flow focusHeadingAfter.
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** 출발 막으로 남은 설정 화면의 제목 ref(대결 화면 제목 ref를 빼앗지 않게) */
  const quietRef = useRef<HTMLHeadingElement>(null);
  const prevScreen = useRef(screen);
  useEffect(() => {
    if (focusHeadingAfter(prevScreen.current, screen)) headingRef.current?.focus();
    prevScreen.current = screen;
  }, [screen]);

  // 자리(slot)를 고정해 출발 중에는 설정 화면(무대)이 막으로 남은 채 대결 화면이 그 아래에 붙는다(무대를 다시 만들지 않게)
  return (
    <>
      {screen.kind === 'play' && (
        <MatchScreen
          run={screen.run}
          byId={byId}
          headingRef={headingRef}
          launched={launched && screen.run.picks.length === 0}
          onPick={(winnerId, expectedIndex) => dispatch({ type: 'pick', winnerId, expectedIndex })}
          onUndo={() => dispatch({ type: 'undo' })}
          onRestart={restart}
        />
      )}
      {screen.kind === 'result' && <h1 className={styles.srOnly}>{PAGE_TITLE}</h1>}
      {screen.kind === 'result' && (
        <ResultScreen
          run={screen.run}
          byId={byId}
          nominees={nominees}
          headingRef={headingRef}
          submit={submit}
          onRetry={() => send(screen.run, screen.token, true)}
          onRestart={restart}
        />
      )}
      {(screen.kind === 'setup' || launch !== null) && (
        <SetupScreen
          division={division}
          counts={counts}
          nominees={nominees}
          sizeChoice={sizeChoice}
          thirdRequested={thirdRequested}
          headingRef={screen.kind === 'setup' ? headingRef : quietRef}
          onDivision={changeDivision}
          onSize={setSizeChoice}
          onThird={setThirdRequested}
          drawing={draw.kind === 'loading'}
          drawError={draw.kind === 'failed' ? drawFailureMessage(draw.reason) : null}
          onStart={start}
          launch={launch}
          onLaunchPhase={onLaunchPhase}
          onSkipLaunch={skipLaunch}
          covering={screen.kind !== 'setup'}
        />
      )}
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
