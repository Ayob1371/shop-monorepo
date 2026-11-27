'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  expireLapsed,
  findByGuest,
  getHoldsState,
  getServerHoldsState,
  seedDemoHolds,
  subscribeHolds,
  type HoldRecord,
} from '@dinein';
import { formatNumber, LanguageToggle, LiveClock, useLang } from '@ui';
import {
  findActiveByRefId,
  getSessionsState,
  getServerSessionsState,
  seedDemoSessions,
  subscribeSessions,
} from '../data/sessions';
import { refreshPosOrders, usePosOrdersLive } from '../data/posApi';
import { getPosStrings } from '../lib/i18n';
import { CheckInForm } from './CheckInForm';
import { PosOrderCard } from './PosOrderCard';
import { SessionCard } from './SessionCard';
import { SessionModal } from './SessionModal';
import { TableMap } from './TableMap';
import styles from './pos.module.css';
import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';
import { StaffShell } from './StaffShell';
import { AccountingView } from './accounting/AccountingView';
import { fetchMySections } from '../data/accApi';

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

/** زون رمز — همان کارت تغییر رمز، این‌بار در تب خودش تا صفحهٔ صندوق شلوغ نشود */
function PasswordZone() {
  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <ChangePasswordCard />
    </div>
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
  const state = usePosOrdersLive();
  const sessions = useSyncExternalStore(
    subscribeSessions,
    getSessionsState,
    getServerSessionsState,
  );
  const [checkinPrefill, setCheckinPrefill] = useState<string | undefined>(undefined);
  const [modalSessionId, setModalSessionId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<{ key: number; message: string } | null>(null);
  const holds = useSyncExternalStore(subscribeHolds, getHoldsState, getServerHoldsState);
  const [guestQuery, setGuestQuery] = useState('');
  const [tab, setTab] = useState<'orders' | 'accounting' | 'password'>('orders');
  const [mySections, setMySections] = useState<string[] | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchMySections().then((sections) => {
      if (alive) setMySections(sections);
    });
    return () => {
      alive = false;
    };
  }, []);
  const accAllowed = mySections?.includes('accounting') === true;
  const guestMatches: HoldRecord[] = findByGuest(holds, guestQuery);

  useEffect(() => {
    seedDemoSessions();
    seedDemoHolds();
  }, []);

  const handleScan = (refId: string) => {
    const active = findActiveByRefId(getSessionsState(), refId);
    if (active !== undefined) {
      setModalSessionId(active.id);
      setCheckinPrefill(undefined);
    } else {
      setCheckinPrefill(refId);
    }
  };

  const fireToast = (kind: 'settled' | 'paid') => {
    setToast({ key: Date.now(), message: kind === 'settled' ? strings.session.modalSettled : strings.session.modalPaid });
  };

  useEffect(() => {
    const id = setInterval(() => {
      const lapsed = expireLapsed();
      if (lapsed.length > 0) {
        setToast({ key: Date.now(), message: lapsed.map((hold) => strings.session.expiredToast(hold.tableRef.displayName)).join(' — ') });
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [strings]);

  useEffect(() => {
    if (toast === null) return;
    const id = setTimeout(() => setToast(null), 2_500);
    return () => clearTimeout(id);
  }, [toast]);

  const activeSessions = sessions.sessions.filter((session) => session.status === 'ACTIVE');
  const closedSessions = sessions.sessions.filter((session) => session.status === 'CLOSED');

  const modalSession = modalSessionId !== undefined
    ? activeSessions.find((session) => session.id === modalSessionId)
    : undefined;

  const desk = (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>{strings.title}</h1>
          <p className={styles.subtitle}>{strings.subtitle}</p>
        </div>
        <div className={styles.toolbarActions}>
          <LiveClock />
          <LanguageToggle />
          <LogoutButton />
        </div>
      </div>

      <div className={styles.simRow}>
        <Link href="/print/tables" className={styles.simulate} dir="auto">
          {strings.session.printButton}
        </Link>
      </div>

      <TableMap
        onOpenSession={(sessionId) => {
          setModalSessionId(sessionId);
          setCheckinPrefill(undefined);
        }}
        onCheckIn={(refId) => {
          setModalSessionId(undefined);
          setCheckinPrefill(refId);
        }}
      />

      <section className={styles.zone}>
        <Scanner onScan={handleScan} />
        <div className={styles.scanRow}>
          <span className={styles.scanLabel}>{strings.session.searchLabel}</span>
          <input
            className={styles.numberInput}
            value={guestQuery}
            placeholder={strings.session.searchPlaceholder}
            autoComplete="off"
            aria-label={strings.session.searchLabel}
            onChange={(event) => setGuestQuery(event.target.value)}
          />
          {guestQuery.trim() !== '' && guestMatches.length === 0 && (
            <span className={styles.scanHint} dir="auto">{strings.session.searchNone}</span>
          )}
        </div>
        {guestMatches.map((hold) => (
          <p key={hold.tableRef.refId} className={styles.scanFound} dir="auto">
            {strings.session.searchFound}: {hold.guestName} · {hold.tableRef.displayName} · {hold.guestPhone}
          </p>
        ))}

        {checkinPrefill !== undefined && (
          <>
            <p className={styles.scanFound} dir="auto">{strings.session.scanNoSession}</p>
            <CheckInForm state={sessions} prefilledRefId={checkinPrefill} onDone={() => setCheckinPrefill(undefined)} />
          </>
        )}
        {checkinPrefill === undefined && <CheckInForm state={sessions} onDone={() => undefined} />}
      </section>

      <section className={styles.zone}>
        <div className={styles.zoneHead}>
          <h2 className={styles.closeHeading}>{strings.subtitle}</h2>
          <button type="button" className={styles.simulate} onClick={refreshPosOrders}>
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
                  {strings.session.surchargeLabel}: <strong>{formatNumber(session.timeSurcharge, lang === 'en' ? 'en-US' : 'fa-IR')}</strong>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {modalSession !== undefined && (
        <SessionModal
          session={modalSession}
          onScan={handleScan}
          onClose={() => setModalSessionId(undefined)}
          onToast={fireToast}
        />
      )}

      {toast !== null && (
        <div key={toast.key} className={styles.toast} role="status" dir="auto">
          {toast.message}
        </div>
      )}

      </div>
  );

  const items: Array<{ key: 'orders' | 'accounting' | 'password'; label: string; hint?: string }> = [
    { key: 'orders', label: lang === 'fa' ? 'صندوق' : 'Counter', hint: lang === 'fa' ? 'سفارش‌ها و میزها' : 'Orders & tables' },
    ...(accAllowed
      ? [{ key: 'accounting' as const, label: lang === 'fa' ? 'حسابداری' : 'Accounting', hint: lang === 'fa' ? 'فقط صندوقدار ارشد' : 'Senior cashier only' }]
      : []),
    { key: 'password', label: lang === 'fa' ? 'تغییر رمز' : 'Password', hint: lang === 'fa' ? 'امنیت حساب من' : 'Account security' },
  ];

  return (
    <StaffShell items={items} activeKey={tab} onChange={(key) => setTab(key as 'orders' | 'accounting' | 'password')}>
      {tab === 'orders' ? desk : tab === 'accounting' ? <AccountingView /> : <PasswordZone />}
    </StaffShell>
  );
}

