'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { PICKS_FINISH_LABEL, PICKS_NEXT_LABEL, PICKS_REPLAY_LABEL } from '@/lib/awards/labels';
import { PICK_CUES, PICK_STAGE_WAIT_MS, pickReadyAt, pickReveal, pickStep, type PickSection } from '@/lib/awards/picks';
import type { AwardEntry } from '@/lib/awards/types';
import AwardArt from '../AwardArt';
import AwardsStage from '../AwardsStage';
import stage from '../awards.module.css';
import styles from './picks.module.css';

// 선정 부문 발표(2026-12-28 확정, 1차 시안 A): 무대를 어둡게 → 부문 이름·설명 → 후보 넷을 흑백으로 하나씩 → 수상작만 색·금 테두리,
// 나머지는 흐려짐 → 숫자 한 줄. 부문을 다 보면 수상작을 한 화면에 모은다.
// 무대는 입장 장면을 완성된 채로(intro none) 깔고 그 위를 어둡게 덮는다.

// 힌트 3 시안(exp/picks-click-drafts glint)의 테두리 금빛 그대로
const GLINT_OFF = '0 0 0 1px rgba(217, 185, 104, 0), 0 0 0 rgba(255, 214, 120, 0)';
const GLINT_ON = '0 0 0 2px rgba(255, 227, 160, 0.95), 0 0 40px rgba(255, 214, 120, 0.5)';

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
  // 누른 뒤 포스터 테두리를 스치는 금빛(힌트 3의 glint). 스침마다 Web Animation 하나, 수상작 금빛이 켜지면 모두 걷어 낸다
  const rowRef = useRef<HTMLOListElement>(null);
  const glintsRef = useRef<Animation[]>([]);
  const section = sections[index];
  const count = section?.nominees.length ?? 0;
  // 부문마다 같은 간격: 가장 긴 이름을 다 읽을 시간(pickStep)
  const step = section === undefined ? PICK_CUES.step : pickStep(section.nominees.map((n) => n.name));
  // 무대(3D)가 준비되기 전에는 검게 가려 두고 발표도 시작하지 않는다(무대가 후보 등장 도중 한 번에 켜졌다).
  // 무대가 끝내 소식이 없어도 PICK_STAGE_WAIT_MS 뒤에는 시작한다
  const [stageReady, setStageReady] = useState(false);
  // 미리 돌리기는 불투명한 3D 캔버스 뒤에서만(3D를 못 써 CSS 궤도로 대신하면 비쳐 보이므로 하지 않는다)
  const [behindCanvas, setBehindCanvas] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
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
    if (!pushed || reduced() || row === null || count === 0) return;
    const posters = [...row.querySelectorAll<HTMLElement>('[data-poster]')];
    if (posters.length !== count) return;
    const anims = glintsRef.current;
    const ts = plan.glints.map((g) =>
      window.setTimeout(() => {
        const total = g.rise + (g.fade ?? 0);
        const frames: Keyframe[] =
          g.fade === null
            ? [{ boxShadow: GLINT_OFF, easing: 'ease-in-out' }, { boxShadow: GLINT_ON }]
            : [{ boxShadow: GLINT_OFF, easing: 'ease-in-out' }, { boxShadow: GLINT_ON, offset: g.rise / total, easing: 'ease-in-out' }, { boxShadow: GLINT_OFF }];
        anims.push(posters[g.index].animate(frames, { duration: total * 1000, fill: g.fade === null ? 'forwards' : 'none' }));
      }, g.at * 1000),
    );
    return () => {
      ts.forEach((x) => window.clearTimeout(x));
      anims.splice(0).forEach((x) => x.cancel());
    };
  }, [pushed, index, count, plan]);
  // 수상작이 금빛으로 켜지면 머물던 스침을 걷어 내 금빛(CSS)이 이어받게 한다
  useEffect(() => {
    if (phase === 'winner') glintsRef.current.splice(0).forEach((x) => x.cancel());
  }, [phase]);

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
      ref={sectionRef}
      onClick={reveal}
      style={phase === 'ready' ? { cursor: 'pointer' } : undefined}
    >
      {/* 부문마다 그 부문 후보로 효과(테두리 빛·다가가기·금빛·빛줄기)를 무대(불투명 3D 캔버스) 뒤에서 미리 돌려 둔다. 처음 그릴 때만 드는 GPU 준비 비용으로
          첫 부문은 누를 때 약 0.3초·금빛 때 약 0.25초, 둘째 부문은 누를 때 약 0.15초 멈췄다(성능 기록 2026-12-29). 보이지 않고 읽히지 않는다 */}
      {behindCanvas && phase === 'show' && section !== undefined && (
        <div className={styles.warm} aria-hidden="true" inert>
          <div className={styles.show} data-push="" style={{ '--push-for': '1s' } as CSSProperties}>
            <ol className={styles.row}>
              {section.nominees.map((n) => (
                <li key={n.id} className={styles.nominee} data-state={n.winner ? 'win' : 'lose'}>
                  <span className={styles.poster}>
                    <AwardArt entry={entryOf(n.id, n.name)} />
                  </span>
                  <span className={styles.name}>{n.name}</span>
                  {n.winner && <span className={styles.num}>{n.line}</span>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      <AwardsStage
        entries={entries}
        intro="none"
        launching={false}
        skipKey={0}
        paused={false}
        onReady={() => {
          setStageReady(true);
          setBehindCanvas(sectionRef.current?.querySelector('canvas') != null);
        }}
      />
      <div className={styles.dim} data-wait={!stageReady || undefined} aria-hidden="true" />

      {!stageReady ? null : section !== undefined ? (
        <div
          key={section.category}
          className={styles.show}
          data-push={pushed || undefined}
          data-ready={phase === 'ready' || undefined}
          data-done={phase === 'done' || undefined}
          data-peek={new URLSearchParams(window.location.search).get('v') ?? 'a'}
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
                <span className={styles.name}>
                  {n.name}
                  {!n.winner && phase === 'done' && (
                    <span className={`${styles.num} ${styles.peek}`}>
                      <span>
                        <NumLine line={n.line} />
                      </span>
                    </span>
                  )}
                </span>
                {n.winner && <span className={styles.num}>{n.line}</span>}
              </li>
            ))}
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
