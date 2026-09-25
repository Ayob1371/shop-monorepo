'use client';

import { useSyncExternalStore } from 'react';
import { formatPrice, useLang } from '@ui';
import {
  adminCancelOrder,
  getPosState,
  getServerPosState,
  subscribePosOrders,
} from '@pos';
import { getAdminStrings } from '../lib/i18n';
import styles from './admin.module.css';

/**
 * Operations control: every active order with a one-tap ADMIN cancel —
 * the financial void that was reserved for this panel (guest flows
 * never cancel paid orders). Cancelled orders move to the analytics
 * counters, never deleted.
 */
export function ManageOrders() {
  const { lang } = useLang();
  const strings = getAdminStrings(lang);
  const state = useSyncExternalStore(subscribePosOrders, getPosState, getServerPosState);

  if (state.orders.length === 0) {
    return <p className={styles.empty}>{strings.manage.empty}</p>;
  }

  return (
    <ul className={styles.manageList}>
      {state.orders.map((order) => (
        <li key={order.id} className={styles.manageRow}>
          <span className={styles.manageCode}>{order.code}</span>
          <span dir="auto" className={styles.manageGuest}>{order.lines.length}×</span>
          <span className={styles.manageTotal} dir="ltr">{formatPrice(order.total)}</span>
          <button
            type="button"
            className={styles.dangerButton}
            onClick={() => adminCancelOrder(order.id)}
          >
            {strings.manage.cancel}
          </button>
        </li>
      ))}
    </ul>
  );
}
