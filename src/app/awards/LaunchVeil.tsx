'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CATEGORY_CARD } from '@/lib/awards/labels';
import { DRAW_LOADING_TEXT } from '@/lib/awards/client';
import {
  flyStartAt,
  landAt,
  lapStartAt,
  lapStartSlot,
  ringGeometry,
  slotAngle,
  slotDelay,
  slotPoint,
  type LaunchPlan,
} from '@/lib/awards/launch';
import type { AwardEntry, Division } from '@/lib/awards/types';
import { preloadUrl } from '@/lib/awards/media';
import { measureBrightness } from './artBrightness';
import AwardArt from './AwardArt';
import styles from './awards.module.css';

// 출발 연출 B안(임시): 검은 막 → 트로피 머리 자리의 금 점 → 점이 링으로 열림 → 링 안 부문 이름 → (대진 관문)
// → 점이 링을 한 바퀴 돌며 후보를 내려놓음 → 첫 판 두 장이 카드 그림 칸으로 날고 링은 VS 링으로 줄어듦 → 첫 판.
// 시간은 lib/awards/launch.ts 하나에서 오고, 움직임은 CSS 모듈(transform·opacity, 링은 크기)이다. JS 타이머는 단계 전환 몇 개뿐(칸 16개는 animation-delay).
// 설정 화면과 대결 화면 사이 언마운트 경계를 넘는 유일한 층이라 AwardsApp 맨 위에 붙는다. 장식이라 aria-hidden, 부문 이름만 status로 한 번 읽힌다.

export interface LaunchState {
  plan: LaunchPlan;
  /** '시작하기'(이어 하기는 화면 시작) performance.now */
  t0: number;
  /** 트로피 머리 화면 좌표. 없으면 링 자리에서 점이 뜬다 */
  origin: { x: number; y: number } | null;
  /** 대진 도착(t0 기준 ms). null = 아직 */
  drawAt: number | null;
  /** 링에 놓을 후보(첫 판 a 9시·b 3시) */
  ringIds: string[];
  first: { a: string; b: string } | null;
  failed: boolean;
}

type Phase = 'intro' | 'wait' | 'lap' | 'fly' | 'fail';

interface Target {
  a: DOMRect;
  b: DOMRect;
  c: { x: number; y: number };
  /** VS 링 지름(모바일은 0: 링이 한 점으로 닫혀 사라진다) */
  vs: number;
}

function measure(): Target | null {
  const covers = document.querySelectorAll<HTMLElement>('[data-screen="match"] [data-cover]');
  if (covers.length < 2) return null;
  const a = covers[0].getBoundingClientRect();
  const b = covers[1].getBoundingClientRect();
  if (a.width === 0 || b.width === 0) return null;
  const vsEl = document.querySelector<HTMLElement>('[data-screen="match"] [data-vs]');
  const vsRect = vsEl?.getBoundingClientRect();
  const vs = vsRect !== undefined && vsRect.width > 0 ? vsRect.width : 0;
  const c = vs > 0 ? { x: vsRect!.left + vsRect!.width / 2, y: vsRect!.top + vsRect!.height / 2 } : { x: (a.right + b.left) / 2, y: (a.top + a.bottom) / 2 };
  return { a, b, c, vs };
}

const ms = (v: number) => `${Math.max(0, Math.round(v))}ms`;

export default function LaunchVeil({
  launch,
  byId,
  division,
  onFly,
  onLand,
  onGone,
  onCovered,
}: {
  launch: LaunchState;
  byId: ReadonlyMap<string, AwardEntry>;
  division: Division;
  /** 날기 시작(카드 누르기 시계를 맞춘다) */
  onFly: () => void;
  /** 착지: 막을 걷고 진짜 카드를 보인다 */
  onLand: () => void;
  /** 실패 뒤 막이 다 걷힘 */
  onGone: () => void;
  /** 막이 다 덮임(위촉장은 이때 닫는다. 그 전에 닫으면 밝은 무대가 비친다) */
  onCovered?: () => void;
}) {
  const { plan, t0, origin, drawAt, failed, ringIds, first } = launch;
  const [step, setStep] = useState<Exclude<Phase, 'fail'>>('intro');
  // 막이 다 덮이기 전에는 실패해도 걷지 않는다(덮이다 말고 걷히면 번쩍인다). 막 opacity는 오르기만 하다가 덮인 뒤에 내려간다
  const [covered, setCovered] = useState(plan.veilDur === 0);
  const phase: Phase = failed && covered ? 'fail' : step;
  /** 후보 칸을 숨긴 채 붙여 미리 그려 둘 때가 됐는가(plan.prepAt) */
  const [prep, setPrep] = useState(plan.prepAt <= 0);
  const [geo] = useState(() => ringGeometry(window.innerWidth, window.innerHeight));
  const [target, setTarget] = useState<Target | null>(null);
  const [startSlot, setStartSlot] = useState(0);
  const [note, setNote] = useState(false);
  const waitAt = useRef<number | null>(null);
  /** 첫 판 두 장 그림 decode가 끝난 때(t0 기준 ms) */
  const decodedAt = useRef<number | null>(null);
  const cb = useRef({ onFly, onLand, onGone, onCovered });
  useEffect(() => {
    cb.current = { onFly, onLand, onGone, onCovered };
  });
  useEffect(() => {
    if (covered) {
      cb.current.onCovered?.();
      return;
    }
    // animationend를 놓쳐도(탭 숨김 등) 위촉장이 남지 않게
    const t = window.setTimeout(() => setCovered(true), Math.max(0, plan.veilAt + plan.veilDur + 400 - (performance.now() - t0)));
    return () => window.clearTimeout(t);
  }, [covered, plan, t0]);
  useEffect(() => {
    if (prep) return;
    const t = window.setTimeout(() => setPrep(true), Math.max(0, plan.prepAt - (performance.now() - t0)));
    return () => window.clearTimeout(t);
  }, [prep, plan, t0]);

  // 대진을 알면 첫 판 두 장을 먼저, 나머지 칸 그림을 뒤이어 decode한다(같은 주소·referrerPolicy라 카드 <img>가 메모리 캐시를 쓴다).
  // 착지까지 참조를 들고 있는다
  const firstA = first?.a;
  const firstB = first?.b;
  useEffect(() => {
    if (firstA === undefined || firstB === undefined) return;
    const imgs: HTMLImageElement[] = [];
    const decode = (id: string) => {
      const entry = byId.get(id);
      const url = entry === undefined ? null : preloadUrl(entry);
      if (url === null) return Promise.resolve();
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = url;
      imgs.push(img);
      return img.decode().catch(() => {});
    };
    let live = true;
    void Promise.all([decode(firstA), decode(firstB)]).then(() => {
      if (live) decodedAt.current = performance.now() - t0;
    });
    for (const id of ringIds) if (id !== firstA && id !== firstB) void decode(id);
    // 칸·카드의 밝기 상한도 미리 잰다(공전 중에 재면 칸마다 다시 그려지고 filter가 바뀐다)
    for (const id of ringIds) {
      const entry = byId.get(id);
      const url = entry === undefined ? null : preloadUrl(entry);
      if (url !== null) void measureBrightness(url);
    }
    return () => {
      live = false;
      imgs.length = 0;
    };
  }, [firstA, firstB, ringIds, byId, t0]);

  // 대결 화면이 막 아래에 붙으면 카드 그림 칸·VS 링 자리를 잰다(링이 그 자리에서 열리고 닫힌다)
  const mounted = drawAt !== null && !failed;
  useEffect(() => {
    if (!mounted) return;
    let raf = 0;
    let found = 0;
    const tick = () => {
      // 대결 화면은 막이 다 덮인 뒤(plan.mountAt) 붙으니 그때까지 기다리고, 붙은 뒤 몇 프레임 더 잰다(폰트·레이아웃)
      const m = measure();
      if (m !== null) {
        found++;
        setTarget((prev) => (prev !== null && prev.c.x === m.c.x && prev.c.y === m.c.y && prev.a.width === m.a.width ? prev : m));
      }
      if (found < 8) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mounted]);

  // 관문: 대진이 아직이면 링+이름에서 버티며 점이 링 위를 돈다. 오래 걸리면 문구
  useEffect(() => {
    if (drawAt !== null || failed) return;
    const now = () => performance.now() - t0;
    const t1 = window.setTimeout(() => {
      waitAt.current = now();
      setStep('wait');
    }, Math.max(0, plan.gate - now()));
    const t2 = window.setTimeout(() => setNote(true), Math.max(0, plan.gate + plan.waitNote - now()));
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [drawAt, failed, plan, t0]);

  // 대진이 오고 자리를 재면: 공전 → 날기 → 착지
  const ready = drawAt !== null && target !== null && !failed;
  const slots = ringIds.length;
  useEffect(() => {
    if (!ready || drawAt === null) return;
    const now = () => performance.now() - t0;
    const at = (when: number, fn: () => void) => timers.push(window.setTimeout(fn, Math.max(0, when - now())));
    const timers: number[] = [];
    const lapStart = Math.max(lapStartAt(plan, drawAt), now());
    at(lapStart, () => {
      if (waitAt.current !== null) setStartSlot(lapStartSlot(now() - waitAt.current, plan.waitLap, Math.max(1, slots)));
      setNote(false);
      setStep('lap');
      const fly = Math.max(flyStartAt(plan, lapStart, drawAt, decodedAt.current), now());
      at(fly, () => {
        const m = measure();
        if (m !== null) setTarget(m);
        setStep('fly');
        cb.current.onFly();
        at(landAt(plan, fly), () => cb.current.onLand());
      });
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [ready, drawAt, plan, t0, slots]);

  useEffect(() => {
    if (phase !== 'fail') return;
    const t = window.setTimeout(() => cb.current.onGone(), 450);
    return () => window.clearTimeout(t);
  }, [phase]);

  const center = target?.c ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const from = origin ?? center;
  const n = ringIds.length;
  const k = target === null ? 0.1 : geo.poster / target.a.width;
  const lapStartAngle = n > 0 ? slotAngle(startSlot, n) : 0;
  const [eyebrow, title] = CATEGORY_CARD[division];

  const rootStyle = {
    '--cx': `${center.x}px`,
    '--cy': `${center.y}px`,
    '--ox': `${from.x}px`,
    '--oy': `${from.y}px`,
    '--rd': `${geo.ring}px`,
    '--vs-d': `${target?.vs ?? 0}px`,
    '--vs-o': target !== null && target.vs > 0 ? 0.85 : 0,
    '--veil-at': ms(plan.veilAt),
    '--veil-dur': ms(plan.veilDur),
    '--dot-at': ms(plan.dotAt),
    '--dot-dur': ms(plan.dotDur),
    '--mount-at': ms(plan.mountAt),
    '--dot-go-at': ms(plan.dotGoAt),
    '--dot-go': ms(plan.ringAt - plan.dotGoAt),
    '--ring-at': ms(plan.ringAt),
    '--ring-dur': ms(plan.ringDur),
    '--name-at': ms(plan.nameAt),
    '--name-dur': ms(plan.nameDur),
    '--wait-lap': ms(plan.waitLap),
    '--lap': ms(plan.lap),
    '--slot-dur': ms(plan.slotDur),
    '--retire': ms(plan.retire),
    '--fly': ms(plan.fly),
    '--veil-out-at': ms(plan.veilOutAt),
    '--veil-out-dur': ms(plan.veilOutDur),
    '--a0': `${lapStartAngle}deg`,
  } as CSSProperties;

  const slotStyle = (id: string, i: number): CSSProperties => {
    const p = n > 0 ? slotPoint(i, n, geo.orbit) : { x: 0, y: 0 };
    const flying = phase === 'fly' && target !== null && first !== null && (id === first.a || id === first.b);
    const r = flying ? (id === first.a ? target.a : target.b) : null;
    return {
      width: target?.a.width,
      height: target?.a.height,
      '--x': `${r ? r.left + r.width / 2 : center.x + p.x}px`,
      '--y': `${r ? r.top + r.height / 2 : center.y + p.y}px`,
      '--k': r ? 1 : k,
      '--d': ms(n > 0 ? slotDelay(i, n, startSlot, plan.lap) : 0),
      // 카드 안 크기 변수(사진 꼬리말 자리 등)를 진짜 카드와 같게
      '--cw': target === null ? undefined : `${target.a.width}px`,
      '--ch': target === null ? undefined : `${target.a.height}px`,
    } as CSSProperties;
  };

  return (
    <div
      className={styles.launch}
      data-phase={phase}
      data-mode={plan.mode}
      data-vs-none={target !== null && target.vs === 0 ? '' : undefined}
      style={rootStyle}
      aria-hidden="true"
    >
      <div
        className={styles.launchVeil}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setCovered(true);
        }}
      />
      {plan.dotAt >= 0 && <span className={styles.launchDot} />}
      <span className={styles.launchRing} />
      {phase === 'wait' && (
        <span className={styles.launchOrbit} data-wait="">
          <span className={styles.launchOrbitDot} />
        </span>
      )}
      {phase === 'lap' && n > 0 && plan.lap > 0 && (
        <span className={styles.launchOrbit}>
          <span className={styles.launchOrbitDot} />
        </span>
      )}
      <p className={styles.launchName}>
        <span className={styles.launchEyebrow}>{eyebrow}</span>
        <span className={styles.launchTitle}>{title}</span>
      </p>
      {note && <p className={styles.launchNote}>{DRAW_LOADING_TEXT}</p>}
      {/* 칸은 링·이름이 다 뜬 뒤(prepAt, 멈춘 화면) 거의 투명하게 붙여 그려 둔다. 공전 때 처음 그리면 16장 래스터가 공전을 멈췄다 */}
      {target !== null &&
        prep &&
        (plan.lap > 0 ? ringIds : first === null ? [] : [first.a, first.b]).map((id, i) => {
          const entry = byId.get(id);
          if (entry === undefined) return null;
          const isFirst = first !== null && (id === first.a || id === first.b);
          return (
            <span key={id} className={styles.launchSlot} data-first={isFirst || undefined} data-bare={plan.lap === 0 || undefined} style={slotStyle(id, i)}>
              <span className={styles.cardCover}>
                <AwardArt entry={entry} />
              </span>
            </span>
          );
        })}
    </div>
  );
}
