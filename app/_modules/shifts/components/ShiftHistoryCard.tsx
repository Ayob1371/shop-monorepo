'use client';

import { cx, formatDate, formatPrice, useLang } from '@ui';
import type { ShiftContract } from '../data/shifts';
import { getShiftStrings } from '../lib/i18n';
import styles from './shifts.module.css';

export interface ShiftHistoryCardProps {
  shift: ShiftContract;
  /** Signed cash discrepancy (Toman) — undefined means clean. */
  discrepancy?: number;
}

/**
 * A closed shift row in the history list. The discrepancy badge exists
 * only when the backend AuditLog would exist — parity with the mock
 * discrepancies map. Clean shifts stay visually quiet.
 */
export function ShiftHistoryCard({ shift, discrepancy }: ShiftHistoryCardProps) {
  const { lang } = useLang();
  const strings = getShiftStrings(lang);

  const flagged = discrepancy !== undefined && Math.abs(discrepancy) > 0.01;
  const amount =
    discrepancy === undefined
      ? ''
      : discrepancy > 0
        ? strings.close.over(formatPrice(discrepancy))
        : strings.close.short(formatPrice(Math.abs(discrepancy)));

  return (
    <article className={styles.historyCard}>
      <div className={styles.historyDates}>
        <span>
          {formatDate(shift.openedAtISO)}
          <span aria-hidden="true"> ← </span>
          {formatDate(shift.closedAtISO ?? '')}
        </span>
        <span className={styles.historyMoney}>
          {strings.history.openingFloat}: {formatPrice(shift.openingFloat)}
          {' · '}
          {strings.history.closingFloat}: {formatPrice(shift.closingFloat ?? 0)}
        </span>
      </div>
      {flagged && (
        <span className={cx(styles.discBadge, styles.discWarn)} dir="auto">
          {amount}
        </span>
      )}
      {!flagged && (
        <span className={cx(styles.discBadge, styles.discClean)}>
          {strings.history.closedClean}
        </span>
      )}
    </article>
  );
}
