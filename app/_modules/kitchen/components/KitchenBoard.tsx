'use client';

import { useEffect, useMemo, useState } from 'react';
import type { KitchenChannel } from '@contracts';
import { cx, EmptyState, LanguageToggle, useElapsedTick, useLang } from '@ui';
import { advanceTicketApi, cancelTicketApi, refreshBoard } from '../hooks/useKitchenTickets';
import { useKitchenTickets } from '../hooks/useKitchenTickets';
import { getKitchenStrings } from '../lib/i18n';
import { TicketCard } from './TicketCard';
import styles from './kitchen.module.css';
import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';

type ChannelFilter = 'all' | KitchenChannel;

/** The three live stages a ticket travels; terminal states leave the board. */
const COLUMNS = ['PENDING', 'PREPARING', 'READY'] as const;

const FILTERS: readonly ChannelFilter[] = ['all', 'dine-in', 'delivery', 'pickup'];

/**
 * The live kitchen board: three stage columns, a channel filter, and a
 * demo-only spawn button. Seeds the mock store post-mount so SSR HTML
 * and the first client render agree (hydration-safe). The 30s elapsed
 * pulse lives HERE — one interval drives freshness for every card.
 */
export function KitchenBoard() {
  const { lang } = useLang();
  const strings = getKitchenStrings(lang);
  const { tickets, refresh } = useKitchenTickets();
  useElapsedTick(30_000);
  const [filter, setFilter] = useState<ChannelFilter>('all');

  const visible = useMemo(
    () => (filter === 'all' ? tickets : tickets.filter((t) => t.channel === filter)),
    [tickets, filter],
  );

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>{strings.title}</h1>
          <p className={styles.subtitle}>{strings.subtitle}</p>
        </div>
        <div className={styles.toolbarActions}>
          <LanguageToggle />
          <LogoutButton />
          <button type="button" className={styles.simulate} onClick={refreshBoard}>
            {strings.simulate}
          </button>
        </div>
      </div>

      <div className={styles.chips} role="group" aria-label={strings.filterLabel}>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={cx(styles.chip, filter === f && styles.chipActive)}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {strings.channels[f]}
          </button>
        ))}
      </div>

      <div className={styles.board}>
        {COLUMNS.map((status) => {
          const columnTickets = visible.filter((ticket) => ticket.status === status);
          return (
            <section key={status} className={styles.column} aria-label={strings.columns[status]}>
              <div className={styles.columnTitle}>
                {strings.columns[status]}
                <span className={styles.count}>{columnTickets.length}</span>
              </div>
              <div className={styles.cards}>
                {columnTickets.length === 0 ? (
                  <EmptyState title={strings.emptyColumn} />
                ) : (
                  columnTickets.map((ticket) => (
                    <TicketCard
                      key={ticket.id}
                      ticket={ticket}
                      onAdvance={(id) => void advanceTicketApi(id).then(refresh)}
                      onCancel={(id) => void cancelTicketApi(id).then(refresh)}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      <div className="mt-6 flex justify-center">
        <ChangePasswordCard />
      </div>
    </main>
  );
}
