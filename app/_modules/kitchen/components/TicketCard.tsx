'use client';

import { useState } from 'react';
import type { KitchenChannel, PaymentStatus } from '@contracts';
import { cx, useLang } from '@ui';
import type { KitchenTicket } from '../data/tickets';
import { getKitchenStrings, type KitchenStrings } from '../lib/i18n';
import styles from './kitchen.module.css';

export interface TicketCardProps {
  ticket: KitchenTicket;
  onAdvance: (id: string) => void;
  onCancel: (id: string) => void;
}

const PAYMENT_LABEL: Record<PaymentStatus, keyof KitchenStrings['payment']> = {
  PAID: 'paid',
  PARTIALLY_PAID: 'partial',
  UNPAID: 'onDelivery',
  REFUNDED: 'refunded',
};

const CHANNEL_BADGE: Record<KitchenChannel, string> = {
  'dine-in': styles.badgeDineIn,
  delivery: styles.badgeDelivery,
  pickup: styles.badgePickup,
};

/**
 * One live ticket. Freshness of the elapsed timer comes from the board's
 * 30s pulse re-render — the card itself owns no interval. A11y rides on
 * semantics (visible button labels, article/ul/li); no aria-live by
 * design — an operational board must stay quiet. Cancel is two-phase
 * with purely local UI state; the store still re-validates the stages.
 */
export function TicketCard({ ticket, onAdvance, onCancel }: TicketCardProps) {
  const { lang } = useLang();
  const strings = getKitchenStrings(lang);
  const [confirming, setConfirming] = useState(false);

  const minutes = elapsedMinutesSince(ticket.createdAtISO);
  const urgencyClass =
    minutes >= 10 ? styles.cardUrgent : minutes >= 5 ? styles.cardWarm : '';
  const elapsedClass =
    minutes >= 10 ? styles.elapsedUrgent : minutes >= 5 ? styles.elapsedWarm : '';

  const inventoryBlocked = ticket.status === 'PENDING' && ticket.inventoryState !== 'READY';
  const inventoryMessage = ticket.inventoryState === 'FAILED'
    ? strings.inventory.failed
    : ticket.inventoryState === 'WAITING' ? strings.inventory.waiting : null;

  const nextAction =
    ticket.status === 'PENDING'
      ? strings.actions.start
      : ticket.status === 'PREPARING'
        ? strings.actions.ready
        : strings.actions.served;
  const canCancel = ticket.status === 'PENDING' || ticket.status === 'PREPARING';

  return (
    <article className={cx(styles.card, urgencyClass)}>
      <div className={styles.cardHead}>
        <span className={styles.code}>{ticket.code}</span>
        <span className={cx(styles.badge, CHANNEL_BADGE[ticket.channel])}>
          {strings.channels[ticket.channel]}
        </span>
        {ticket.tableLabel != null && (
          <span className={styles.tableChip} dir="auto">
            {ticket.tableLabel}
          </span>
        )}
      </div>

      <ul className={styles.lines}>
        {ticket.lines.map((line) => (
          <li key={line.productId} className={styles.line}>
            <span className={styles.qty}>{line.quantity}×</span>
            <span>
              <span dir="auto">{lang === 'en' ? line.nameEn : line.nameFa}</span>
              {line.notes != null && (
                <span className={styles.note} dir="auto">
                  {line.notes}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      {inventoryMessage != null && (
        <p className={styles.note} role="status">
          {inventoryMessage}{ticket.inventoryFailureReason ? `: ${ticket.inventoryFailureReason}` : ''}
        </p>
      )}

      <div className={styles.cardFoot}>
        <span className={cx(styles.elapsedPill, elapsedClass)}>
          {strings.elapsed(minutes)}
        </span>
        <span className={styles.payBadge}>
          {strings.payment[PAYMENT_LABEL[ticket.paymentStatus]]}
        </span>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primaryAction}
          disabled={inventoryBlocked}
          aria-disabled={inventoryBlocked}
          onClick={() => onAdvance(ticket.id)}
        >
          {nextAction}
        </button>
        {canCancel && !confirming && (
          <button
            type="button"
            className={styles.ghostAction}
            onClick={() => setConfirming(true)}
          >
            {strings.actions.cancel}
          </button>
        )}
        {confirming && (
          <>
            <button
              type="button"
              className={styles.dangerAction}
              onClick={() => onCancel(ticket.id)}
            >
              {strings.actions.confirmCancel}
            </button>
            <button
              type="button"
              className={styles.ghostAction}
              onClick={() => setConfirming(false)}
            >
              {strings.actions.keep}
            </button>
          </>
        )}
      </div>
    </article>
  );
}

/** Whole minutes since creation, clamped at zero against clock skew. */
function elapsedMinutesSince(iso: string): number {
  const created = new Date(iso).getTime();
  return Math.max(0, Math.floor((Date.now() - created) / 60_000));
}
