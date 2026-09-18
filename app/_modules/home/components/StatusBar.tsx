'use client';

import { useEffect, useState } from 'react';
import { cx, useLang } from '@ui';
import { getHomeStrings } from '../lib/i18n';
import {
  formatClock,
  getServiceStatus,
  LUNCH_START_MIN,
  minutesOfDay,
} from '../lib/serviceStatus';
import styles from './home.module.css';

/** Floating glass pill, synced with the DEVICE clock — the page breathes. */
export function StatusBar() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  if (now === null) {
    // First paint (and SSR): neutral skeleton — device clock is client-only.
    return (
      <div
        aria-hidden
        className="sticky top-[3.25rem] z-20 mx-auto flex w-fit items-center rounded-full border border-line bg-card/70 px-4 py-1.5 backdrop-blur-md"
      >
        <span className={styles.skeletonText} />
      </div>
    );
  }

  const phase = getServiceStatus(minutesOfDay(now));
  const fmt = (minutes: number) => formatClock(minutes, lang);

  let open = false;
  let message: string;
  switch (phase.kind) {
    case 'open':
      open = true;
      message =
        phase.window === 'lunch'
          ? t.status.lunchUntil(fmt(phase.endMin))
          : t.status.dinnerUntil(fmt(phase.endMin));
      break;
    case 'beforeService':
      message =
        phase.nextStartMin === LUNCH_START_MIN
          ? t.status.lunchFrom(fmt(phase.nextStartMin))
          : t.status.dinnerFrom(fmt(phase.nextStartMin));
      break;
    case 'closedAfterLast':
      message = t.status.afterLast;
      break;
  }

  return (
    <div
      role="status"
      className="sticky top-[3.25rem] z-20 mx-auto flex w-fit items-center gap-2 rounded-full border border-line bg-card/70 px-4 py-1.5 backdrop-blur-md"
    >
      <span
        aria-hidden
        className={cx(
          'size-2 rounded-full',
          open ? 'bg-emerald-400' : 'bg-amber-400',
          styles.dotPulse,
        )}
      />
      <p className="text-xs text-ink">{message}</p>
    </div>
  );
}
