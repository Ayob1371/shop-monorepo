'use client';

import { useEffect, useState } from 'react';
import { useElapsedTick, useLang } from '@ui';
import styles from './shifts.module.css';

export interface FlipDigitProps {
  value: string;
}

/**
 * One split-flap cell: a keyed remount on value change replays the
 * page-turn entrance, so ONLY the digit that actually changed flips —
 * the flip-clock charm. Stateless by itself; the clock drives it.
 */
function FlipDigit({ value }: FlipDigitProps) {
  return (
    <span className={styles.flipCell}>
      <span key={value} className={styles.flipCard}>
        {value}
      </span>
    </span>
  );
}

/**
 * Ambient wall clock for the shift toolbar — 24h HH:MM, always Latin
 * digits (operational surfaces read digits, matching ORD/#ticket codes),
 * locked LTR so the RTL page can never mirror the face. Device time is
 * client-only knowledge: SSR renders an honest "--:--" and the face
 * flips to life right after mount — that mount guard is also the fix
 * for the Date.now() hydration mismatch. No aria-live by design: an
 * operational surface stays quiet.
 */
export function LiveClock() {
  useElapsedTick(1_000);
  const { lang } = useLang();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const now = new Date();
  const hh = mounted ? String(now.getHours()).padStart(2, '0') : '--';
  const mm = mounted ? String(now.getMinutes()).padStart(2, '0') : '--';

  const caption = mounted
    ? new Intl.DateTimeFormat(
        lang === 'fa' ? 'fa-IR' : 'en-GB',
        { weekday: 'long', day: 'numeric', month: 'long' },
      ).format(now)
    : '\u00A0'; // hold the caption row height during SSR

  return (
    <div className={styles.clock}>
      <time className={styles.clockTime} dir="ltr">
        <FlipDigit value={hh[0] ?? '-'} />
        <FlipDigit value={hh[1] ?? '-'} />
        <span className={styles.colon} aria-hidden="true">
          :
        </span>
        <FlipDigit value={mm[0] ?? '-'} />
        <FlipDigit value={mm[1] ?? '-'} />
      </time>
      <span className={styles.clockDate} dir="auto">
        {caption}
      </span>
    </div>
  );
}
