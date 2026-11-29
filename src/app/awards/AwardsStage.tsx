'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { photoCaption, stillMedia } from '@/lib/awards/media';
import { orbitItems, stageTextureUrl } from '@/lib/awards/orbit';
import type { AwardEntry } from '@/lib/awards/types';
import NomineeOrbit from './NomineeOrbit';
import type { ResultFrame } from '@/lib/awards/result';
import type { Stage, StageIntro } from './stage/createStage';
import type { OpeningController } from './openingController';
import styles from './awards.module.css';

// 입장 화면 배경의 3D 무대(Three.js). 장면 모듈은 여기서만 동적 import한다(three는 /awards 번들에만).
// WebGL을 못 쓰거나 불러오기에 실패하면 CSS 궤도(NomineeOrbit)로 대신하고, 그때도 onReady를 불러 자막이 진행되게 한다.
// skipKey가 바뀌면 입장 연출을 건너뛰고, paused면 대기 움직임을 멈춘다(WCAG 2.2.2). 진행 중에 동작 줄이기가 켜지면 완성 장면으로 멈춘다.
// 장식이라 aria-hidden이고 버튼·모달은 그대로 HTML이다.
const MAX = 200; // 벽 띠가 흐르며 올해 한 게임(그림 있는 후보 전부)을 차례로 보인다. 96이면 운영 133편 중 37편이 빠졌다(11-27). 모바일은 createStage가 24개로 줄인다

export default function AwardsStage({
  entries,
  intro,
  launching,
  skipKey,
  paused,
  onReady,
  hero,
  heroFrame,
  onHeroImage,
  opening,
}: {
  entries: readonly AwardEntry[];
  intro: StageIntro;
  launching: boolean;
  skipKey: number;
  paused: boolean;
  onReady: () => void;
  /** 결과 화면: 내가 고른 우승작(단 가운데 포스터, 링 꼭대기 트로피). 없으면 입장 장면 */
  hero?: AwardEntry;
  /** 결과 화면 배치(ResultScreen이 글자 높이를 재서 정한다). 무대는 포스터를 이 자리에 맞춘다 */
  heroFrame?: ResultFrame | null;
  /** 우승작 그림: 못 읽으면 (false), 읽으면 (true, 나타나기 시작한 무대 시각). 무대를 못 띄우면 (false) */
  onHeroImage?: (ok: boolean, at?: number) => void;
  /** 오프닝(시작하기 → 첫 판)을 이 무대에서 이어 갈 때. 입장 동안 키트(석상·92편 판)를 미리 만들어 둔다(동작 줄이기면 만들지 않는다) */
  opening?: OpeningController;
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
  // 오프닝 키트의 92편: 2026 부문 전부(그림 없는 게임은 이름 칸). entries가 곧 올해 후보다
  const openingPosters = useMemo(
    () =>
      entries
        .filter((e) => e.divisions.includes('2026'))
        .map((e) => {
          const m = stillMedia(e);
          return {
            id: e.id,
            name: e.name,
            no: e.no,
            url: m.kind === 'specimen' ? null : stageTextureUrl(m.url),
            kind: m.kind === 'photo' ? ('photo' as const) : ('poster' as const),
            caption: m.kind === 'photo' ? photoCaption(m.date, e.firstPlayed) : undefined,
          };
        }),
    [entries],
  );
  const openingRef = useRef(opening);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let disposed = false;
    const ctrl = openingRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const withOpening = ctrl !== undefined && !reduced && heroItem === undefined && openingPosters.length >= 2;
    let kit: import('./stage/opening').OpeningKit | null = null;
    Promise.all([
      import('./stage/createStage'),
      withOpening ? import('./stage/opening') : Promise.resolve(null),
      withOpening ? import('./stage/opening/O4-13') : Promise.resolve(null),
    ])
      .then(([{ createStage }, kitMod, o413]) => {
        if (disposed) return;
        const stage: Stage = createStage(canvas, {
          ...(kitMod && o413 && ctrl
            ? {
                extend: (ctx) => {
                  const portrait = canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.1;
                  kit = kitMod.createOpeningKit(ctx, { posters: openingPosters, placement: o413.placementFor(portrait) });
                  o413.prepareO413(kit);
                  ctrl.attach(kit, o413.choreographO413, () => stage.setPaused(false));
                  // 녹화·확인용 표시: 키트 준비 끝(석상·92편·셰이더 예열)
                  void kit.ready.then(() => canvas.setAttribute('data-opening-ready', ''));
                  return kit;
                },
              }
            : {}),
          items,
          intro: introMode,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          compact: window.matchMedia('(max-width: 640px)').matches,
          onReady: () => readyRef.current(),
          onHeroImage: (ok, at) => heroImageRef.current?.(ok, at),
          heroFrame: frameRef.current ?? null,
          ...(heroItem === undefined ? {} : { hero: heroItem }),
        });
        stageRef.current = stage;
      })
      .catch(() => {
        if (disposed) return;
        setFailed(true);
        heroImageRef.current?.(false);
        readyRef.current();
      });
    return () => {
      disposed = true;
      if (kit && ctrl) ctrl.detach(kit);
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, [items, introMode, heroItem, openingPosters]);

  useEffect(() => {
    stageRef.current?.setLaunch(launching);
  }, [launching]);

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
        <NomineeOrbit entries={entries} launching={launching} />
      </div>
    );
  }
  return <canvas ref={canvasRef} className={styles.stageCanvas} aria-hidden="true" />;
}
