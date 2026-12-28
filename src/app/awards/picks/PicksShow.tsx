'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { PICKS_FINISH_LABEL, PICKS_NEXT_LABEL, PICKS_REPLAY_LABEL } from '@/lib/awards/labels';
import { PICK_CUES, PICK_STAGE_WAIT_MS, pickReadyAt, pickReveal, pickStep, rouletteAt, type PickSection } from '@/lib/awards/picks';
import type { AwardEntry } from '@/lib/awards/types';
import AwardArt from '../AwardArt';
import AwardsStage from '../AwardsStage';
import stage from '../awards.module.css';
import styles from './picks.module.css';

// 선정 부문 발표(2026-12-28 확정, 1차 시안 A): 무대를 어둡게 → 부문 이름·설명 → 후보 넷을 흑백으로 하나씩 → 수상작만 색·금 테두리,
// 나머지는 흐려짐 → 숫자 한 줄. 부문을 다 보면 수상작을 한 화면에 모은다.
// 무대는 입장 장면을 완성된 채로(intro none) 깔고 그 위를 어둡게 덮는다.

function reduced(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 숫자 줄은 「 · 」 앞에서만 줄을 바꾼다(좁은 정리 화면에서 「3.7배」만 다음 줄로 떨어졌다)
function NumLine({ line }: { line: string }) {
  const [head, ...rest] = line.split(' · ');
  return (
    <>
      <span className={styles.numPart}>{head}</span>
      {rest.map((r) => (
        <span key={r}>
          {' '}
          <span className={styles.numPart}>· {r}</span>
        </span>
      ))}
    </>
  );
}

export default function PicksShow({ sections, entries }: { sections: PickSection[]; entries: AwardEntry[] }) {
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  // 그림은 2026 후보가 아니어도(드물게 첫·마지막 플레이가 비어 부문 밖인 게임) 이름 칸으로 그린다
  const entryOf = (id: string, name: string): AwardEntry =>
    byId.get(id) ?? { id, name, firstPlayed: null, status: 'unknown', vods: [], ordinal: 0, no: '', divisions: [] };
  // 어워즈 앱 화면(대결·결과)처럼 Nav를 숨긴다(awards.module.css :root[data-awards-app])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-awards-app', true);
    return () => document.documentElement.removeAttribute('data-awards-app');
  }, []);
  const [index, setIndex] = useState(0);
  // show: 후보 등장 중 → ready: 클릭을 기다림 → push: 눌러서 다가가는 중 → winner → done
  const [phase, setPhase] = useState<'show' | 'ready' | 'push' | 'winner' | 'done'>('show');
  const [pushed, setPushed] = useState(false);
  // 누른 뒤 후보 위를 미끄러져 도는 금빛 테두리(하나). 매 프레임 위치만 바꾸므로 state가 아니라 DOM을 직접 움직인다
  const rowRef = useRef<HTMLOListElement>(null);
  const frameRef = useRef<HTMLLIElement>(null);
  const section = sections[index];
  const count = section?.nominees.length ?? 0;
  // 부문마다 같은 간격: 가장 긴 이름을 다 읽을 시간(pickStep)
  const step = section === undefined ? PICK_CUES.step : pickStep(section.nominees.map((n) => n.name));
  // 무대(3D)가 준비되기 전에는 검게 가려 두고 발표도 시작하지 않는다(무대가 후보 등장 도중 한 번에 켜졌다).
  // 무대가 끝내 소식이 없어도 PICK_STAGE_WAIT_MS 뒤에는 시작한다
  const [stageReady, setStageReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setStageReady(true), PICK_STAGE_WAIT_MS);
    return () => window.clearTimeout(t);
  }, []);

  // 후보가 다 서면 1등은 진행하는 사람이 연다(2026-12-29 사용자 결정: 화면 아무 곳 클릭·스페이스·엔터).
  // 동작 줄이기면 등장 없이 곧바로 기다리고, 누르면 곧바로 끝 장면(타이머 0)
  useEffect(() => {
    if (!stageReady || index >= sections.length) return;
    const t = window.setTimeout(() => setPhase('ready'), reduced() ? 0 : pickReadyAt(count, step) * 1000);
    return () => window.clearTimeout(t);
  }, [stageReady, index, sections.length, count, step]);

  // 누른 뒤: 테두리가 후보를 돌다 수상작에서 멈추고(PICK_ROULETTE), 머문 뒤 금빛 → 숫자 줄
  const winnerAt = section === undefined ? 0 : section.nominees.findIndex((n) => n.winner);
  const plan = useMemo(() => pickReveal(count, winnerAt), [count, winnerAt]);
  useEffect(() => {
    const row = rowRef.current;
    const frame = frameRef.current;
    if (!pushed || reduced() || row === null || frame === null || count === 0) return;
    // 포스터 자리는 transform(다가가기)과 무관한 offset으로 잰다. 테두리도 같은 줄 안에 있어 함께 커진다
    const spots = [...row.querySelectorAll<HTMLElement>('[data-poster]')].map((p) => {
      let x = 0;
      let y = 0;
      for (let e: HTMLElement | null = p; e !== null && e !== row; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return { x, y, w: p.offsetWidth, h: p.offsetHeight };
    });
    if (spots.length !== count) return;
    // 한 줄이면 끝 칸에서 오른쪽으로 빠져나가 첫 칸 왼쪽에서 들어온다(되돌아 쓸고 가지 않게). 2×2면 다음 칸으로 곧장 간다
    const oneRow = spots[0].y === spots[count - 1].y;
    const pitch = count > 1 ? spots[1].x - spots[0].x : 0;
    frame.style.width = `${spots[0].w}px`;
    frame.style.height = `${spots[0].h}px`;
    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const d = rouletteAt((now - start) / 1000, plan.distance);
      const k = Math.floor(d);
      const f = d - k;
      const a = spots[k % count];
      const b = spots[(k + 1) % count];
      let x = a.x + (b.x - a.x) * f;
      let y = a.y + (b.y - a.y) * f;
      let o = 1;
      if (oneRow && k % count === count - 1 && f > 0) {
        // 앞 절반은 끝 칸에서 오른쪽으로 빠지며 흐려지고, 뒤 절반은 첫 칸 왼쪽에서 들어오며 짙어진다
        x = f < 0.5 ? a.x + pitch * f : b.x - pitch * (1 - f);
        y = a.y;
        o = Math.abs(1 - 2 * f);
      }
      frame.style.transform = `translate(${x}px, ${y}px)`;
      frame.style.opacity = String(o);
      if (d < plan.distance) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [pushed, index, count, plan]);

  useEffect(() => {
    if (!pushed) return;
    const k = reduced() ? 0 : 1000;
    const a = window.setTimeout(() => setPhase('winner'), plan.winner * k);
    const b = window.setTimeout(() => setPhase('done'), plan.done * k);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [pushed, index, plan]);

  const reveal = () => {
    if (phase !== 'ready') return;
    setPhase('push');
    setPushed(true);
  };
  useEffect(() => {
    if (phase !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      setPhase('push');
      setPushed(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  const go = (i: number) => {
    setPhase('show');
    setPushed(false);
    setIndex(i);
  };
  const revealed = phase === 'winner' || phase === 'done';

  return (
    <section
      className={section === undefined ? `${stage.ceremony} ${styles.summaryStage}` : stage.ceremony}
      data-result=""
      data-ceremony=""
      onClick={reveal}
      style={phase === 'ready' ? { cursor: 'pointer' } : undefined}
    >
      <AwardsStage entries={entries} intro="none" launching={false} skipKey={0} paused={false} onReady={() => setStageReady(true)} />
      <div className={styles.dim} data-wait={!stageReady || undefined} aria-hidden="true" />

      {!stageReady ? null : section !== undefined ? (
        <div
          key={section.category}
          className={styles.show}
          data-push={pushed || undefined}
          data-ready={phase === 'ready' || undefined}
          style={{ '--push-for': `${plan.winner}s` } as CSSProperties}
        >
          <header className={styles.head}>
            <h1 className={styles.title}>{section.title}</h1>
            <p className={styles.sub}>{section.description}</p>
          </header>
          <ol className={styles.row} ref={rowRef}>
            {section.nominees.map((n, i) => (
              <li
                key={n.id}
                className={styles.nominee}
                data-state={revealed ? (n.winner ? 'win' : 'lose') : undefined}
                style={{ animationDelay: `${PICK_CUES.nominee + i * step}s`, animationDuration: `${PICK_CUES.enter}s` }}
              >
                <span className={styles.poster} data-poster aria-hidden="true">
                  <AwardArt entry={entryOf(n.id, n.name)} />
                </span>
                <span className={styles.name}>{n.name}</span>
                {n.winner && <span className={styles.num}>{n.line}</span>}
              </li>
            ))}
            <li className={styles.frame} ref={frameRef} data-on={(pushed && !revealed) || undefined} aria-hidden="true" />
          </ol>
          <div className={styles.actions} data-show={phase === 'done' || undefined} inert={phase !== 'done'}>
            <button type="button" className={stage.resultAction} onClick={() => go(index + 1)}>
              {index === sections.length - 1 ? PICKS_FINISH_LABEL : PICKS_NEXT_LABEL}
            </button>
          </div>
          <p className={stage.srOnly} role="status">
            {revealed ? `${section.title}: ${section.nominees.filter((n) => n.winner).map((n) => n.name).join(', ')}` : ''}
          </p>
        </div>
      ) : (
        <div className={styles.show}>
          <header className={styles.head}>
            <h1 className={styles.title}>2026 수상작</h1>
          </header>
          <ul className={styles.summary}>
            {sections.map((s) =>
              s.nominees
                .filter((n) => n.winner)
                .map((n) => (
                  <li key={`${s.category}-${n.id}`} className={styles.summaryItem}>
                    <span className={styles.summaryCat}>{s.title}</span>
                    <span className={styles.poster} data-state="win" aria-hidden="true">
                      <AwardArt entry={entryOf(n.id, n.name)} />
                    </span>
                    <span className={styles.name}>{n.name}</span>
                    <span className={styles.num}>
                      <NumLine line={n.line} />
                    </span>
                  </li>
                )),
            )}
          </ul>
          <div className={styles.actions} data-show="">
            <button type="button" className={stage.resultAction} onClick={() => go(0)}>
              {PICKS_REPLAY_LABEL}
            </button>
            <Link href="/awards" className={`${stage.resultAction} ${styles.primary}`}>
              어워즈로 돌아가기
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
