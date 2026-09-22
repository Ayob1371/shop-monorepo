'use client';

import { useEffect } from 'react';
import { LanguageToggle, LiveClock, useLang } from '@ui';
import { seedDemoPosOrders, spawnSimulatedOrder } from '../data/orders';
import { usePosOrders } from '../hooks/usePosOrders';
import { getPosStrings } from '../lib/i18n';
import { PosOrderCard } from './PosOrderCard';
import styles from './pos.module.css';

/**
 * The cashier surface: active shift orders with their money actions.
 * Section 2 of the POS contract — check-in/folio lands in batch 3.
 * Seeds the mock store post-mount (hydration-safe); the 30s pulse
 * refreshes elapsed minutes across every card.
 */
export function PosView() {
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const state = usePosOrders();

  useEffect(() => {
    seedDemoPosOrders();
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>{strings.title}</h1>
          <p className={styles.subtitle}>{strings.subtitle}</p>
        </div>
        <div className={styles.toolbarActions}>
          <LiveClock />
          <LanguageToggle />
        </div>
      </div>

      <div className={styles.simRow}>
        <button type="button" className={styles.simulate} onClick={spawnSimulatedOrder}>
          {strings.simulate}
        </button>
      </div>

      {state.orders.length === 0 ? (
        <p className={styles.empty}>{strings.empty}</p>
      ) : (
        <div className={styles.cards}>
          {state.orders.map((order) => (
            <PosOrderCard
              key={order.id}
              order={order}
              discountApplied={state.discounts.get(order.id)}
            />
          ))}
        </div>
      )}
    </main>
  );
}
