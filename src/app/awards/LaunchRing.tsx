import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CATEGORY_CARD } from '@/lib/awards/labels';
import { DRAW_LOADING_TEXT } from '@/lib/awards/client';
import { cssDelay, frontRingPx, LAUNCH_PLANS, squeezeTarget, WAIT_NOTICE_AFTER, type Circle, type LaunchKind } from '@/lib/awards/launch';
import type { Division } from '@/lib/awards/types';
import styles from './awards.module.css';

// 출발 A안의 2D 링(장식, aria-hidden). 무대 3D 아치가 정면에 선 순간(ringIn) 같은 자리·같은 크기로 겹쳐 이어받고,
// 아래 틈을 닫아 정원이 되고, 빛 한 점이 한 바퀴 훑고, 링 안에 부문 이름(상아)이 뜬다.
// 대진이 오면(squeezeAt) 대결 화면 VS 링 자리(모바일은 두 카드 사이 점)로 조여지고 그 아래 DOM 링에 자리를 넘긴다.
// 무대 언마운트 경계를 넘는 유일한 요소라 AwardsApp이 화면 둘 바깥에 그린다. 시각은 모두 lib/awards/launch.
export default function LaunchRing({
  kind,
  t0,
  division,
  squeezeAt,
  failed,
}: {
  kind: LaunchKind;
  /** 출발 시각(performance.now, ms). 이 컴포넌트는 출발과 같은 커밋에 붙어 CSS 지연의 기준이 같다 */
  t0: number;
  division: Division;
  /** 조임 시작(출발 기준 초). 모르면 null(링 + 부문 이름에서 기다린다) */
  squeezeAt: number | null;
  /** 대진 실패: 링이 흐려지며 사라진다(무대는 심사위원석으로 돌아간다) */
  failed: boolean;
}) {
  const plan = LAUNCH_PLANS[kind];
  // 링이 정면에서 보이는 자리: 무대(화면 전체) 가운데, 지름 frontRingPx(createStage가 같은 값으로 카메라 거리를 정한다)
  const [front] = useState<Circle>(() => ({ x: window.innerWidth / 2, y: window.innerHeight / 2, d: frontRingPx(window.innerWidth, window.innerHeight) }));
  // 대결 화면이 붙은 뒤(같은 커밋, 그리기 전) VS 자리를 재고 링 상자를 그 자리로 옮긴다. 조임 시각까지 남은 시간이 transition 지연이다.
  // 렌더 값(정면 자리)은 바뀌지 않으므로 React가 이 값을 다시 덮지 않는다
  const ref = useRef<HTMLDivElement>(null);
  // 붙은 시각(출발 기준 초). 위촉장이 닫힌 뒤(dialogOut) 붙으므로 CSS 지연을 이만큼 당긴다
  const [since] = useState(() => (performance.now() - t0) / 1000);
  useLayoutEffect(() => {
    const el = ref.current;
    if (squeezeAt === null || el === null) return;
    const vr = document.querySelector('[data-launch-anchor="vs"]')?.getBoundingClientRect();
    const gr = document.querySelector('[data-launch-anchor="gap"]')?.getBoundingClientRect();
    const target = squeezeTarget(
      vr === undefined ? null : { x: vr.left + vr.width / 2, y: vr.top + vr.height / 2, d: vr.width },
      gr === undefined ? null : { x: gr.left, y: gr.top },
      front,
    );
    el.style.setProperty('--squeeze-delay', cssDelay(squeezeAt, (performance.now() - t0) / 1000));
    el.dataset.squeeze = '';
    if (target.d === 0) el.dataset.point = '';
    el.style.left = `${target.x}px`;
    el.style.top = `${target.y}px`;
    el.style.width = `${target.d}px`;
    el.style.height = `${target.d}px`;
  }, [squeezeAt, front, t0]);

  const c = front;
  const [eyebrow, title] = CATEGORY_CARD[division];
  const style = {
    left: c.x,
    top: c.y,
    width: c.d,
    height: c.d,
    '--ring-in': cssDelay(plan.ringIn, since),
    '--ring-close': `${plan.closeDur}s`,
    '--sweep-at': cssDelay(plan.ringIn + plan.closeDur, since),
    '--sweep': `${plan.sweepDur}s`,
    '--title-in': cssDelay(plan.titleIn, since),
    '--wait-in': cssDelay(plan.squeezeAt + WAIT_NOTICE_AFTER, since),
    '--squeeze': `${plan.squeeze}s`,
    '--hand-off': `${plan.handOffAfter}s`,
  } as CSSProperties;

  return (
    <div ref={ref} className={styles.launchRing} style={style} data-failed={failed || undefined} aria-hidden="true">
      <span className={styles.launchGlow} />
      <svg className={styles.launchCircle} viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="49.5" pathLength={360} />
      </svg>
      <div className={styles.launchFade}>
        <span className={styles.launchSweep} data-short={plan.sweepDur === 0 || undefined}>
          <span />
        </span>
        <p className={styles.launchTitle}>
          <span className={styles.launchEyebrow}>{eyebrow}</span>
          <span className={styles.launchName}>{title}</span>
        </p>
        <p className={styles.launchWait}>{DRAW_LOADING_TEXT}</p>
      </div>
    </div>
  );
}
