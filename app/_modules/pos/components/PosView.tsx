'use client';

import { useEffect, useState } from 'react';
import type { TableRefContract } from '@contracts';
import { LanguageToggle, LiveClock, useLang } from '@ui';
import {
  findActiveByRefId,
  getSessionsState,
  getServerSessionsState,
  seedDemoSessions,
  subscribeSessions,
} from '../data/sessions';
import { seedDemoPosOrders, spawnSimulatedOrder } from '../data/orders';
import { useSyncExternalStore } from 'react';
import { usePosOrders } from '../hooks/usePosOrders';
import { getPosStrings } from '../lib/i18n';
import { CheckInForm } from './CheckInForm';
import { PosOrderCard } from './PosOrderCard';
import { SessionCard } from './SessionCard';
import styles from './pos.module.css';

export interface ScannerProps {
  onScan: (refId: string) => void;
}

/** The always-ready barcode input — a scanner "types" refId + Enter. */
function Scanner({ onScan }: ScannerProps) {
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const [value, setValue] = useState('');
  return (
    <form
      className={styles.scanRow}
      onSubmit={(event) => {
        event.preventDefault();
        const refId = value.trim();
        if (refId !== '') onScan(refId);
        setValue('');
      }}
    >
      <span className={styles.scanLabel}>{strings.session.scanLabel}</span>
      <input
        className={styles.numberInput}
        value={value}
        placeholder={strings.session.scanPlaceholder}
        dir="ltr"
        autoComplete="off"
        aria-label={strings.session.scanLabel}
        onChange={(event) => setValue(event.target.value)}
      />
      <span className={styles.scanHint}>{strings.session.scanHint}</span>
    </form>
  );
}

/**
 * The cashier desk, three zones of the signed contract:
 * 1) barcode scan / check-in — the session entry point,
 * 2) active shift orders with their money actions,
 * 3) active seated folios + closed history (never deleted).
 * Mock seeds land post-mount (hydration-safe).
 */
export function PosView() {
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const state = usePosOrders();
  const sessions = useSyncExternalStore(
    subscribeSessions,
    getSessionsState,
    getServerSessionsState,
  );
  const [checkinPrefill, setCheckinPrefill] = useState<string | undefined>(undefined);
  const [scannedRefId, setScannedRefId] = useState<string | undefined>(undefined);

  useEffect(() => {
    seedDemoPosOrders();
    seedDemoSessions();
  }, []);

  const handleScan = (refId: string) => {
    const active = findActiveByRefId(getSessionsState(), refId);
    if (active !== undefined) {
      setScannedRefId(active.id);
      setCheckinPrefill(undefined);
    } else {
      setScannedRefId(undefined);
      setCheckinPrefill(refId);
    }
  };

  const activeSessions = sessions.sessions.filter((session) => session.status === 'ACTIVE');
  const closedSessions = sessions.sessions.filter((session) => session.status === 'CLOSED');
  const scannedSession = scannedRefId !== undefined
    ? activeSessions.find((session) => session.id === scannedRefId)
    : undefined;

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

      <section className={styles.zone}>
        <Scanner onScan={handleScan} />
        {scannedSession !== undefined && (
          <p className={styles.scanFound} dir="auto">{strings.session.scanFound}</p>
        )}
        {checkinPrefill !== undefined && (
          <>
            <p className={styles.scanFound} dir="auto">{strings.session.scanNoSession}</p>
            <CheckInForm state={sessions} prefilledRefId={checkinPrefill} onDone={() => setCheckinPrefill(undefined)} />
          </>
        )}
        {checkinPrefill === undefined && scannedSession === undefined && <CheckInForm state={sessions} onDone={() => undefined} />}
      </section>

      <section className={styles.zone}>
        <div className={styles.zoneHead}>
          <h2 className={styles.closeHeading}>{strings.subtitle}</h2>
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
      </section>

      <section className={styles.zone}>
        <h2 className={styles.closeHeading}>{strings.session.activeHeading}</h2>
        {activeSessions.length === 0 ? (
          <p className={styles.empty}>{strings.session.activeEmpty}</p>
        ) : (
          <div className={styles.cards}>
            {activeSessions.map((session) => (
              <SessionCard key={session.id} session={session} />
            ))}
          </div>
        )}
        <h2 className={styles.closeHeading}>{strings.session.historyHeading}</h2>
        {closedSessions.length === 0 ? (
          <p className={styles.empty}>{strings.session.historyEmpty}</p>
        ) : (
          <div className={styles.historyList}>
            {closedSessions.map((session) => (
              <div key={session.id} className={styles.historyCard}>
                <span className={styles.tableChip} dir="auto">{session.tableRef.displayName}</span>
                <span className={styles.sessionGuest} dir="auto">{session.customerName}</span>
                <span className={styles.minutes}>
                  {strings.duration(
                    Math.max(0, Math.round(
                      (new Date(session.closedAtISO ?? '').getTime() -
                        new Date(session.checkedInAtISO).getTime()) / 60_000,
                    )),
                  )}
                </span>
                <span className={styles.folioMoney}>
                  {strings.session.surchargeLabel}: <strong>{formatSurcharge(session.timeSurcharge)}</strong>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function formatSurcharge(value: number): string {
  return value.toLocaleString('fa-IR');
}
