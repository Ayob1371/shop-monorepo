'use client';

import { useSyncExternalStore } from 'react';
import { cx, useElapsedTick, useLang } from '@ui';
import {
  DINE_IN_TABLES,
  getHoldsState,
  getServerHoldsState,
  subscribeHolds,
} from '@dinein';
import {
  subscribeSessions,
  getSessionsState,
  getServerSessionsState,
} from '../data/sessions';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface TableMapProps {
  /** Occupied card → folio modal. */
  onOpenSession: (sessionId: string) => void;
  /** Free card → prefill check-in. */
  onCheckIn: (refId: string) => void;
}

/**
 * The oversight map, three card states from two registries — both
 * consumed directly with the house store pattern (no props, no
 * injected readers):
 * - sessions (../data/sessions) → LIVE cards: an ACTIVE seated guest,
 *   folio modal opens on tap.
 * - holds (@dinein door) → HELD cards: an unexpired reservation with
 *   guest name/phone + until-time, NOT openable as a session — the
 *   desk can call the guest.
 * Everything else is FREE and prefills check-in. Status is never
 * color-alone; the shared 30s pulse keeps durations live (hold expiry
 * itself is driven by PosView's pulse → expireLapsed).
 */
export function TableMap({ onOpenSession, onCheckIn }: TableMapProps) {
  const sessionsSnapshot = useSyncExternalStore(
    subscribeSessions,
    getSessionsState,
    getServerSessionsState,
  );
  const holdsSnapshot = useSyncExternalStore(
    subscribeHolds,
    getHoldsState,
    getServerHoldsState,
  );
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const tables = DINE_IN_TABLES;

  const rows = tables.map((table) => {
    const live = sessionsSnapshot.sessions.find(
      (session) => session.status === 'ACTIVE' && session.tableRef.refId === table.refId,
    );
    if (live !== undefined) return { table, live };
    const hold = holdsSnapshot.holds.find(
      (candidate) => candidate.tableRef.refId === table.refId,
    );
    if (hold !== undefined && new Date(hold.untilISO).getTime() > Date.now()) {
      return { table, hold };
    }
    return { table };
  });
  const freeCount = rows.filter((row) => row.live === undefined && row.hold === undefined).length;

  return (
    <section className={styles.zone}>
      <div className={styles.zoneHead}>
        <h2 className={styles.closeHeading}>{strings.session.mapHeading}</h2>
        <span className={styles.mapCount} dir="auto">
          {strings.session.mapCount(freeCount, tables.length)}
        </span>
      </div>
      <div className={styles.mapGrid}>
        {rows.map((row) => {
          const label = row.table.displayName;
          if (row.live !== undefined) {
            const minutes = Math.max(
              0,
              Math.floor((Date.now() - new Date(row.live.checkedInAtISO).getTime()) / 60_000),
            );
            return (
              <button
                key={row.table.refId}
                type="button"
                className={cx(styles.mapCard, styles.mapCardBusy)}
                aria-label={`${label} — ${strings.session.liveStatus}: ${row.live.customerName}`}
                onClick={() => onOpenSession(row.live?.id ?? '')}
              >
                <span className={styles.mapName} dir="auto">{label}</span>
                <span className={cx(styles.mapStatus, styles.mapStatusBusy)}>
                  {strings.session.liveStatus}
                </span>
                <span className={styles.mapGuest} dir="auto">
                  {row.live.customerName} · {strings.duration(minutes)}
                </span>
              </button>
            );
          }
          if (row.hold !== undefined) {
            const untilTime = new Date(row.hold.untilISO).toTimeString().slice(0, 5);
            return (
              <div
                key={row.table.refId}
                className={cx(styles.mapCard, styles.mapCardHold)}
                role="status"
                aria-label={`${label} — ${strings.session.holdStatus} ${strings.session.holdUntil(untilTime)}`}
              >
                <span className={styles.mapName} dir="auto">{label}</span>
                <span className={cx(styles.mapStatus, styles.mapStatusHold)}>
                  {strings.session.holdStatus}
                </span>
                <span className={styles.mapGuest} dir="auto">
                  {row.hold.guestName} · {row.hold.guestPhone}
                </span>
                <span className={styles.mapGuest} dir="auto">
                  {strings.session.holdUntil(untilTime)}
                </span>
              </div>
            );
          }
          return (
            <button
              key={row.table.refId}
              type="button"
              className={cx(styles.mapCard, styles.mapCardFree)}
              aria-label={`${label} — ${strings.session.free}`}
              onClick={() => onCheckIn(row.table.refId)}
            >
              <span className={styles.mapName} dir="auto">{label}</span>
              <span className={cx(styles.mapStatus, styles.mapStatusFree)}>
                {strings.session.free}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
