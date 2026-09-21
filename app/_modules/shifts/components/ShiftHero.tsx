'use client';

import type { ShiftLiveSummaryContract } from '@contracts';
import { cx, formatNumber, formatPrice, useElapsedTick, useLang } from '@ui';
import type { ShiftContract } from '../data/shifts';
import { getShiftStrings } from '../lib/i18n';
import styles from './shifts.module.css';

export interface ShiftHeroProps {
  shift: ShiftContract;
  summary: ShiftLiveSummaryContract;
  onBeginClose: () => void;
}

/**
 * The live shift card: relative duration (from the shared 30s pulse),
 * money, and the close entry point. Absolute wall time lives in the
 * toolbar clock — two signals, never crowded into one card.
 */
export function ShiftHero({ shift, summary, onBeginClose }: ShiftHeroProps) {
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getShiftStrings(lang);

  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(shift.openedAtISO).getTime()) / 60_000),
  );

  return (
    <section className={cx(styles.hero, styles.heroLive)} aria-label={strings.hero.liveBadge}>
      <div className={styles.heroHead}>
        <span className={styles.liveBadge}>{strings.hero.liveBadge}</span>
        <span className={styles.duration}>
          {strings.hero.durationLabel}: {strings.duration(minutes)}
        </span>
      </div>

      <dl className={styles.heroStats}>
        <div className={styles.stat}>
          <dt>{strings.hero.openingFloat}</dt>
          <dd>{formatPrice(shift.openingFloat)}</dd>
        </div>
        <div className={styles.stat}>
          <dt>{strings.hero.paidSales}</dt>
          <dd>{formatPrice(summary.paidSalesTotal)}</dd>
        </div>
        <div className={styles.stat}>
          <dt>{strings.hero.orderCount}</dt>
          <dd>{formatNumber(summary.orderCount)}</dd>
        </div>
      </dl>

      <button type="button" className={styles.dangerButton} onClick={onBeginClose}>
        {strings.hero.close}
      </button>
    </section>
  );
}
