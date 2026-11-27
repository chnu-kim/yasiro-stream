'use client';

import { useId, useState } from 'react';
import { ONCE_LABEL, ONCE_LESS_LABEL, onceMoreText } from '@/lib/awards/client';
import { ONCE_FOLD_COMPACT, ONCE_FOLD_WIDE, onceColumns, onceFold } from '@/lib/awards/rankings';
import styles from './rankings.module.css';

// 우승 1회 이름 목록(가나다순, 이름만). 길면 앞의 몇 개만 보이고 "그 밖에 N편 보기"로 펼친다(lib onceFold).
// 서버 렌더라 화면 폭을 모르므로 넓은 화면(ONCE_FOLD_WIDE)·모바일(ONCE_FOLD_COMPACT) 값을 둘 다 표시해 두고 CSS가 고른다:
// 접힌 동안 data-fold-wide / data-fold-compact 줄을 그 화면에서 숨기고, 버튼 문구도 화면별로 하나만 보인다.
// 펼침은 이 화면 안의 상태뿐(URL을 바꾸지 않는다). 버튼은 aria-expanded·aria-controls, 초점은 버튼에 남는다.
export default function OnceList({ names }: { names: readonly { id: string; name: string }[] }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const wide = onceFold(names.length, ONCE_FOLD_WIDE);
  const compact = onceFold(names.length, ONCE_FOLD_COMPACT);
  const foldable = wide.hidden > 0 || compact.hidden > 0;

  return (
    <section className={styles.ones} aria-labelledby="rank-once">
      <h2 id="rank-once" className={styles.onesLabel}>
        {ONCE_LABEL}
      </h2>
      <ul id={listId} className={styles.names} data-cols={onceColumns(names.length)} data-open={open || undefined}>
        {names.map((e, i) => (
          <li key={e.id} data-fold-wide={i >= wide.shown || undefined} data-fold-compact={i >= compact.shown || undefined}>
            {e.name}
          </li>
        ))}
      </ul>
      {foldable && (
        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          aria-controls={listId}
          data-wide={wide.hidden > 0 || undefined}
          data-compact={compact.hidden > 0 || undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? (
            ONCE_LESS_LABEL
          ) : (
            <>
              <span className={styles.moreWide}>{onceMoreText(wide.hidden)}</span>
              <span className={styles.moreCompact}>{onceMoreText(compact.hidden)}</span>
            </>
          )}
        </button>
      )}
    </section>
  );
}
