'use client';

import { useElapsedTick, useLang } from '@ui';
import styles from './shifts.module.css';

/**
 * Ambient wall clock for the shift toolbar: absolute time, the counterpart
 * of the hero card's relative shift duration. 24h HH:MM — no seconds,
 * nothing on this surface decides in sub-minute time. Hour and minute
 * digits render as separate text nodes with the blinking decorative colon
 * BETWEEN them (aria-hidden). Uses the shared 1s pulse (dogfooding the
 * elevated primitive); tabular-nums in CSS keep digit changes from
 * jittering. No aria-live by design — an operational surface stays quiet.
 */
export function LiveClock() {
  useElapsedTick(1_000);
  const { lang } = useLang();

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const digits = lang === 'fa' ? toFa : identity;

  const caption = new Intl.DateTimeFormat(
    lang === 'fa' ? 'fa-IR' : 'en-GB',
    { weekday: 'long', day: 'numeric', month: 'long' },
  ).format(now);

  return (
    <div className={styles.clock}>
      <time className={styles.clockTime}>
        <span>{digits(hh)}</span>
        <span className={styles.colon} aria-hidden="true">
          :
        </span>
        <span>{digits(mm)}</span>
      </time>
      <span className={styles.clockDate} dir="auto">
        {caption}
      </span>
    </div>
  );
}

/** Latin digits → Persian digits for the clock face. */
function toFa(value: string): string {
  return value.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function identity(value: string): string {
  return value;
}
