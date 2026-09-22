'use client';

import { useEffect, useRef, useState } from 'react';
import type { PaymentSettlement } from '@contracts';
import { cx, formatPrice, useElapsedTick, useLang } from '@ui';
import type { PosOrderRecord } from '../data/orders';
import {
  applyManualDiscount,
  finalizeOrder,
  markPaid,
  previewDiscount,
} from '../data/orders';
import { sendToCardPos } from '../data/posDevice';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface PosOrderCardProps {
  order: PosOrderRecord;
  discountApplied?: number;
}

/** Card-local action overlay; null = just show the order. */
type Overlay =
  | { kind: 'pay' }
  | { kind: 'discount' }
  | { kind: 'awaiting' }
  | { kind: 'fail'; reason: string }
  | null;

/**
 * One counter order with its money actions. The soft-check wait is
 * CANCELABLE: awaitingDevice holds a cancel token and the async reply
 * is discarded if it lands after a cancel — a stale terminal response
 * can never paint a paid state. Discount is two-phase (amount →
 * 9%-tax preview → apply), mirroring OrderService math exactly.
 */
export function PosOrderCard({ order, discountApplied }: PosOrderCardProps) {
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [amountInput, setAmountInput] = useState('');
  const [appliedFlash, setAppliedFlash] = useState(false);
  const awaitingRef = useRef<{ canceled: boolean } | null>(null);

  useEffect(() => {
    return () => {
      if (awaitingRef.current !== null) awaitingRef.current.canceled = true;
    };
  }, []);

  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(order.createdAtISO).getTime()) / 60_000),
  );

  const parsedAmount = Number(amountInput);
  const amountValid =
    amountInput !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0;
  const preview = amountValid && overlay?.kind === 'discount'
    ? previewDiscount(order.id, parsedAmount)
    : null;
  const exceeds = amountValid && preview === null;

  const payNow = (settlement: PaymentSettlement) => {
    if (settlement === 'soft-pos') {
      const token = { canceled: false };
      awaitingRef.current = token;
      setOverlay({ kind: 'awaiting' });
      void sendToCardPos({ orderId: order.id, orderCode: order.code, amount: order.total }).then(
        (result) => {
          if (token.canceled) return;
          awaitingRef.current = null;
          if (result.success) {
            markPaid(order.id, 'soft-pos', result.rrn);
            setOverlay(null);
          } else {
            setOverlay({ kind: 'fail', reason: result.failedReason });
          }
        },
      );
      return;
    }
    markPaid(order.id, settlement);
    setOverlay(null);
  };

  const cancelWait = () => {
    if (awaitingRef.current !== null) awaitingRef.current.canceled = true;
    awaitingRef.current = null;
    setOverlay(null);
  };

  const applyDiscount = () => {
    if (!amountValid || preview === null) return;
    applyManualDiscount(order.id, parsedAmount);
    setAmountInput('');
    setAppliedFlash(true);
    setOverlay(null);
    setTimeout(() => setAppliedFlash(false), 2_500);
  };

  return (
    <article className={cx(styles.card, styles[order.status === 'READY' ? 'cardReady' : 'cardLive'])}>
      <div className={styles.cardHead}>
        <span className={styles.code}>{order.code}</span>
        {order.tableLabel != null && (
          <span className={styles.tableChip} dir="auto">{order.tableLabel}</span>
        )}
        <span className={styles.minutes}>{strings.minutes(minutes)}</span>
        {order.status !== "COMPLETED" && order.status !== "CANCELLED" && (
          <span className={styles.statusChip} dir="auto">{strings.status[order.status]}</span>
        )}
        <span
          className={cx(
            styles.payBadge,
            order.paymentStatus === 'PAID' ? styles.payPaid : styles.payUnpaid,
          )}
        >
          {strings.payment[order.paymentStatus === 'PAID' ? 'PAID' : 'UNPAID']}
        </span>
      </div>

      <ul className={styles.lines}>
        {order.lines.map((line) => (
          <li key={line.productId} className={styles.line}>
            <span className={styles.qty}>{line.quantity}×</span>
            <span dir="auto">{lang === 'en' ? line.nameEn : line.nameFa}</span>
            <span className={styles.linePrice}>{formatPrice(line.unitPrice * line.quantity)}</span>
          </li>
        ))}
      </ul>

      {discountApplied !== undefined && appliedFlash && (
        <p className={styles.appliedNote} dir="auto">{strings.discount.applied}</p>
      )}

      <div className={styles.totalRow}>
        {order.rrn != null && (
          <span className={styles.rrn} dir="ltr">
            {strings.rrn}: {order.rrn}
          </span>
        )}
        <span className={styles.total}>
          {order.subtotal !== order.total && (
            <span className={styles.taxHint}>
              {formatPrice(order.subtotal)} + {formatPrice(order.tax)}
            </span>
          )}
          {formatPrice(order.total)}
        </span>
      </div>

      {overlay === null && (
        <div className={styles.actions}>
          {order.paymentStatus === 'UNPAID' && (
            <button type="button" className={styles.primaryButton} onClick={() => setOverlay({ kind: 'pay' })}>
              {strings.pay.open}
            </button>
          )}
          {order.status === 'READY' && (
            <button
              type="button"
              className={cx(styles.primaryButton, styles.readyButton)}
              onClick={() => finalizeOrder(order.id)}
            >
              {strings.delivery}
            </button>
          )}
          <button type="button" className={styles.ghostButton} onClick={() => setOverlay({ kind: 'discount' })}>
            {strings.discount.open}
          </button>
        </div>
      )}

      {overlay?.kind === 'pay' && (
        <div className={styles.overlay}>
          <button type="button" className={styles.primaryButton} onClick={() => payNow('soft-pos')}>
            {strings.pay.softPos}
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => payNow('manual-card')}>
            {strings.pay.manualCard}
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => payNow('cash')}>
            {strings.pay.cash}
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setOverlay(null)}>
            {strings.discount.back}
          </button>
        </div>
      )}

      {overlay?.kind === 'discount' && (
        <div className={styles.overlay}>
          <label className={styles.fieldLabel} htmlFor={`disc-${order.id}`}>
            {strings.discount.amountLabel}
          </label>
          <input
            id={`disc-${order.id}`}
            className={styles.numberInput}
            inputMode="numeric"
            autoComplete="off"
            value={amountInput}
            placeholder="0"
            onChange={(event) => setAmountInput(event.target.value)}
          />
          {preview !== null && (
            <p className={styles.previewRow}>
              {strings.discount.newTotal}:{' '}
              <strong>
                {formatPrice(preview.newSubtotal)} + {formatPrice(preview.newTax)} ={' '}
                {formatPrice(preview.newTotal)}
              </strong>
            </p>
          )}
          {exceeds && <p className={styles.failNote} dir="auto">{strings.discount.exceeds}</p>}
          <p className={styles.auditNote} dir="auto">{strings.discount.auditNote}</p>
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={preview === null}
              onClick={applyDiscount}
            >
              {strings.discount.confirm}
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setOverlay(null)}>
              {strings.discount.back}
            </button>
          </div>
        </div>
      )}

      {overlay?.kind === 'awaiting' && (
        <div className={styles.overlay}>
          <div className={styles.awaitingRow} role="status">
            <span className={styles.spinner} aria-hidden="true" />
            <span dir="auto">{strings.pay.awaiting}</span>
          </div>
          <button type="button" className={styles.ghostButton} onClick={cancelWait}>
            {strings.pay.cancelWait}
          </button>
        </div>
      )}

      {overlay?.kind === 'fail' && (
        <div className={styles.overlay}>
          <p className={styles.failNote} dir="auto">
            {strings.pay.failed}: {overlay.reason}
          </p>
          <div className={styles.actionsRow}>
            <button type="button" className={styles.primaryButton} onClick={() => setOverlay({ kind: 'pay' })}>
              {strings.pay.open}
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setOverlay(null)}>
              {strings.discount.back}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
