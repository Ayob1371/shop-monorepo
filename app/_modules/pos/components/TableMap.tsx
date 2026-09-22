'use client';

import { cx, useElapsedTick, useLang } from '@ui';
import { getTables } from '../data/sessions';
import type { SessionsState } from '../data/sessions';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface TableMapProps {
  state: SessionsState;
  /** Occupied card → open its folio modal. */
  onOpenSession: (sessionId: string) => void;
  /** Free card → prefill the check-in form with this table. */
  onCheckIn: (refId: string) => void;
}

/**
 * The oversight map: every bed/cabin as one card, free or occupied.
 * Derived view only — getTables() is the inventory, the sessions store
 * says which refIds carry an ACTIVE folio; no new data lives here.
 * Status is never color-alone (text badge always present). Free card
 * click prefills check-in; occupied card click opens the folio modal —
 * exactly the two flows the desk already has. The shared 30s pulse
 * keeps occupied durations live.
 */
export function TableMap({ state, onOpenSession, onCheckIn }: TableMapProps) {
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const tables = getTables();

  const rows = tables.map((table) => {
    const active = state.sessions.find(
      (session) => session.status === 'ACTIVE' && session.tableRef.refId === table.refId,
    );
    const minutes =
      active === undefined
        ? 0
        : Math.max(
            0,
            Math.floor((Date.now() - new Date(active.checkedInAtISO).getTime()) / 60_000),
          );
    return { table, active, minutes };
  });
  const freeCount = rows.filter((row) => row.active === undefined).length;

  return (
    <section className={styles.zone}>
      <div className={styles.zoneHead}>
        <h2 className={styles.closeHeading}>{strings.session.mapHeading}</h2>
        <span className={styles.mapCount} dir="auto">
          {strings.session.mapCount(freeCount, tables.length)}
        </span>
      </div>
      <div className={styles.mapGrid}>
        {rows.map(({ table, active, minutes }) =>
          active === undefined ? (
            <button
              key={table.refId}
              type="button"
              className={cx(styles.mapCard, styles.mapCardFree)}
              aria-label={`${table.displayName} — ${strings.session.free}`}
              onClick={() => onCheckIn(table.refId)}
            >
              <span className={styles.mapName} dir="auto">{table.displayName}</span>
              <span className={cx(styles.mapStatus, styles.mapStatusFree)}>
                {strings.session.free}
              </span>
            </button>
          ) : (
            <button
              key={table.refId}
              type="button"
              className={cx(styles.mapCard, styles.mapCardBusy)}
              aria-label={`${table.displayName} — ${active.customerName}`}
              onClick={() => onOpenSession(active.id)}
            >
              <span className={styles.mapName} dir="auto">{table.displayName}</span>
              <span className={cx(styles.mapStatus, styles.mapStatusBusy)}>
                {strings.session.occupied}
              </span>
              <span className={styles.mapGuest} dir="auto">
                {active.customerName} · {strings.duration(minutes)}
              </span>
            </button>
          ),
        )}
      </div>
    </section>
  );
}
