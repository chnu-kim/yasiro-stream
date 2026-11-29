'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';
import NomineeOrbit from './NomineeOrbit';
import type { ResultFrame } from '@/lib/awards/result';
import type { LaunchKind, LaunchPhase } from '@/lib/awards/launch';
import type { Stage, StageIntro, StageItem } from './stage/createStage';
import styles from './awards.module.css';

// 입장 화면 배경의 3D 무대(Three.js). 장면 모듈은 여기서만 동적 import한다(three는 /awards 번들에만).
// WebGL을 못 쓰거나 불러오기에 실패하면 CSS 궤도(NomineeOrbit)로 대신하고, 그때도 onReady를 불러 자막이 진행되게 한다.
// skipKey가 바뀌면 입장 연출을 건너뛰고, paused면 대기 움직임을 멈춘다(WCAG 2.2.2). 진행 중에 동작 줄이기가 켜지면 완성 장면으로 멈춘다.
// 장식이라 aria-hidden이고 버튼·모달은 그대로 HTML이다.
const MAX = 200; // 벽 띠가 흐르며 올해 한 게임(그림 있는 후보 전부)을 차례로 보인다. 96이면 운영 133편 중 37편이 빠졌다(11-27). 모바일은 createStage가 24개로 줄인다

export default function AwardsStage({
  entries,
  intro,
  launch,
  onLaunchPhase,
  warmKey = 0,
  skipKey,
  paused,
  onReady,
  hero,
  heroFrame,
  onHeroImage,
}: {
  entries: readonly AwardEntry[];
  intro: StageIntro;
  /** 출발 연출(C안): 시작하면 kind, 대진 응답이 오면 첫 판 두 게임. 없으면 null */
  launch: { kind: LaunchKind; pair: readonly [AwardEntry, AwardEntry] | null; field?: readonly AwardEntry[] } | null;
  /** 출발 단계 알림(무대 시계 기준). 무대가 없으면 바로 'done' */
  onLaunchPhase?: (phase: LaunchPhase) => void;
  /** 위촉장을 열 때 올린다(출발 셰이더 미리 굽기) */
  warmKey?: number;
  skipKey: number;
  paused: boolean;
  onReady: () => void;
  /** 결과 화면: 내가 고른 우승작(단 가운데 포스터, 링 꼭대기 트로피). 없으면 입장 장면 */
  hero?: AwardEntry;
  /** 결과 화면 배치(ResultScreen이 글자 높이를 재서 정한다). 무대는 포스터를 이 자리에 맞춘다 */
  heroFrame?: ResultFrame | null;
  /** 우승작 그림: 못 읽으면 (false), 읽으면 (true, 나타나기 시작한 무대 시각). 무대를 못 띄우면 (false) */
  onHeroImage?: (ok: boolean, at?: number) => void;
}) {
  const heroItem = useMemo(() => {
    if (hero === undefined) return undefined;
    const it = orbitItems([hero], 1)[0];
    return it === undefined ? null : { id: it.id, url: stageTextureUrl(it.url), photo: stillMedia(hero).kind === 'photo' };
  }, [hero]);
  // 결과 장면: 우승작은 벽에 걸지 않는다(주인공이 벽에 한 번 더 나왔다, 결과 3차 심사 1의 6)
  const heroId = hero?.id;
  const items = useMemo(
    () => orbitItems(heroId === undefined ? entries : entries.filter((e) => e.id !== heroId), MAX).map((it) => ({ id: it.id, url: stageTextureUrl(it.url) })),
    [entries, heroId],
  );
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const readyRef = useRef(onReady);
  const heroImageRef = useRef(onHeroImage);
  const frameRef = useRef(heroFrame);
  useEffect(() => {
    readyRef.current = onReady;
    heroImageRef.current = onHeroImage;
    frameRef.current = heroFrame;
  });
  // 첫 값만 쓴다(연출 방식이 중간에 바뀌어 장면을 다시 만들지 않게)
  const [introMode] = useState(intro);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let disposed = false;
    import('./stage/createStage')
      .then(({ createStage }) => {
        if (disposed) return;
        stageRef.current = createStage(canvas, {
          items,
          intro: introMode,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          compact: window.matchMedia('(max-width: 640px)').matches,
          onReady: () => readyRef.current(),
          onHeroImage: (ok, at) => heroImageRef.current?.(ok, at),
          heroFrame: frameRef.current ?? null,
          ...(heroItem === undefined ? {} : { hero: heroItem }),
        });
      })
      .catch(() => {
        if (disposed) return;
        setFailed(true);
        heroImageRef.current?.(false);
        readyRef.current();
      });
    return () => {
      disposed = true;
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, [items, introMode, heroItem]);

  const phaseRef = useRef(onLaunchPhase);
  useEffect(() => {
    phaseRef.current = onLaunchPhase;
  });
  useEffect(() => {
    if (warmKey > 0) stageRef.current?.prewarmLaunch();
  }, [warmKey]);
  const launchKind = launch?.kind ?? null;
  useEffect(() => {
    if (launchKind === null) return;
    const stage = stageRef.current;
    if (stage === null) {
      phaseRef.current?.('done');
      return;
    }
    stage.startLaunch(launchKind, {
      onPhase: (p) => phaseRef.current?.(p),
      // 대결 화면 두 카드의 그림 자리(캔버스 기준). 대결 화면은 무대 막 아래에 먼저 붙어 있다
      cards: () => {
        const canvas = canvasRef.current;
        const els = document.querySelectorAll<HTMLElement>('[data-launch-card]');
        if (canvas === null || els.length < 2) return null;
        const c = canvas.getBoundingClientRect();
        const rect = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          return { left: r.left - c.left, top: r.top - c.top, width: r.width, height: r.height };
        };
        return { a: rect(els[0]), b: rect(els[1]) };
      },
    });
    return () => stageRef.current?.stopLaunch();
  }, [launchKind]);
  const pair = launch?.pair ?? null;
  const fieldRef = useRef<readonly AwardEntry[]>([]);
  fieldRef.current = launch?.field ?? [];
  useEffect(() => {
    if (pair === null) return;
    const item = (e: AwardEntry): StageItem | null => {
      const it = orbitItems([e], 1)[0];
      return it === undefined ? null : { id: it.id, url: stageTextureUrl(it.url), photo: stillMedia(e).kind === 'photo' };
    };
    const field = fieldRef.current.map(item).filter((x): x is StageItem => x !== null);
    stageRef.current?.setLaunchPair(item(pair[0]), item(pair[1]), field);
  }, [pair]);

  useEffect(() => {
    if (heroFrame) stageRef.current?.setHeroFrame(heroFrame);
  }, [heroFrame]);

  useEffect(() => {
    if (skipKey > 0) stageRef.current?.skipIntro();
  }, [skipKey]);

  useEffect(() => {
    stageRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => stageRef.current?.setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (failed) {
    return (
      <div className={styles.stageFallback} aria-hidden="true">
        <NomineeOrbit entries={entries} launching={launch !== null} />
      </div>
    );
  }
  return <canvas ref={canvasRef} className={styles.stageCanvas} aria-hidden="true" />;
}
