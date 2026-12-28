'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { PICKS_FINISH_LABEL, PICKS_NEXT_LABEL, PICKS_REPLAY_LABEL } from '@/lib/awards/labels';
import { PICK_CUES, type PickSection } from '@/lib/awards/picks';
import type { AwardEntry } from '@/lib/awards/types';
import AwardArt from '../AwardArt';
import AwardsStage from '../AwardsStage';
import stage from '../awards.module.css';
import styles from './picks.module.css';

// 선정 부문 발표(2026-12-28 확정, 1차 시안 A): 무대를 어둡게 → 부문 이름·설명 → 후보 넷을 흑백으로 하나씩 → 수상작만 색·금 테두리,
// 나머지는 흐려짐 → 숫자 한 줄. 부문을 다 보면 수상작을 한 화면에 모은다.
// 무대는 입장 장면을 완성된 채로(intro none) 깔고 그 위를 어둡게 덮는다.

const DRAFT_CUES: Record<string, { winner: number; done: number }> = {
  a: { winner: 5.6, done: 6.8 },
  b: { winner: 5.0, done: 6.2 },
  c: { winner: 3.6, done: 4.8 },
  d: { winner: 4.6, done: 5.8 },
  e: { winner: 5.2, done: 6.4 },
  f: { winner: 4.9, done: 6.1 },
  g: { winner: 4.8, done: 6.0 },
};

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
  const [phase, setPhase] = useState<'show' | 'winner' | 'done'>('show');
  // 시안 비교용(exp 브랜치 전용): ?v=a 다가가기, b 암전 뒤 한 자리 조명, c 빨리 정하고 금빛, d = a + c
  const [variant, setVariant] = useState('');
  useEffect(() => {
    setVariant(new URLSearchParams(window.location.search).get('v') ?? '');
  }, []);
  const cues = DRAFT_CUES[variant] ?? PICK_CUES;

  useEffect(() => {
    if (index >= sections.length) return;
    // 동작 줄이기면 곧바로 끝 장면(타이머 0)
    const k = reduced() ? 0 : 1000;
    const a = window.setTimeout(() => setPhase('winner'), cues.winner * k);
    const b = window.setTimeout(() => setPhase('done'), cues.done * k);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [index, sections.length, cues]);

  const go = (i: number) => {
    setPhase('show');
    setIndex(i);
  };
  const section = sections[index];
  const revealed = phase !== 'show';

  return (
    <section
      className={section === undefined ? `${stage.ceremony} ${styles.summaryStage}` : stage.ceremony}
      data-result=""
      data-ceremony=""
    >
      <AwardsStage entries={entries} intro="none" launching={false} skipKey={0} paused={false} onReady={() => {}} />
      <div className={styles.dim} aria-hidden="true" />

      {section !== undefined ? (
        <div key={`${section.category}-${variant}`} className={styles.show} data-v={variant || undefined}>
          <header className={styles.head}>
            <h1 className={styles.title}>{section.title}</h1>
            <p className={styles.sub}>{section.description}</p>
          </header>
          <ol className={styles.row}>
            {section.nominees.map((n, i) => (
              <li
                key={n.id}
                className={styles.nominee}
                data-state={revealed ? (n.winner ? 'win' : 'lose') : undefined}
                style={{ animationDelay: `${PICK_CUES.nominee + i * PICK_CUES.step}s` }}
              >
                <span className={styles.poster} aria-hidden="true">
                  <AwardArt entry={entryOf(n.id, n.name)} />
                </span>
                <span className={styles.name}>{n.name}</span>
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
