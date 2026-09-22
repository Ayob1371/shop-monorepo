'use client';

import { useEffect, useRef, useState } from 'react';
import type { PaymentSettlement } from '@contracts';
import { cx, formatPrice, useElapsedTick, useLang } from '@ui';
import type { SeatedSessionRecord } from '../data/sessions';
import {
  checkOut,
  previewCheckout,
  settleSessionOrder,
  spawnSimulatedSessionOrder,
  type CheckoutPreview,
} from '../data/sessions';
import { sendToCardPos } from '../data/posDevice';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface SessionCardProps {
  session: SeatedSessionRecord;
}

/**
 * Folio-local overlay: the per-order settle chooser, the cancelable
 * terminal wait, or the device failure reply. orderId === null means
 * the whole-folio checkout charge (checkout preview is open then).
 */
type Overlay =
  | { kind: 'settle'; orderId: string }
  | { kind: 'awaiting'; orderId: string | null; amount: number; code: string }
  | { kind: 'fail'; orderId: string | null; reason: string }
  | null;

/**
 * One hotel-style folio: guest identity, live duration, and every order
 * with its two badges — kitchen stage AND payment. Each UNPAID order can
 * be settled MID-STAY (the scanned-invoice flow: send to terminal /
 * confirm printed receipt / cash) through a CANCELABLE device wait — a
 * stale terminal reply can never paint a paid state. Checkout is
 * two-phase: preview the time surcharge, then settle everything unpaid
 * in one charge and hand over the physical menu. Closing never deletes:
 * the folio leaves Active and lives on in history, freeing the table
 * for the next guest.
 */
export function SessionCard({ session }: SessionCardProps) {
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const [checkout, setCheckout] = useState<CheckoutPreview | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const awaitingRef = useRef<{ canceled: boolean } | null>(null);

  useEffect(() => {
    return () => {
      if (awaitingRef.current !== null) awaitingRef.current.canceled = true;
    };
  }, []);

  if (session.status !== 'ACTIVE') return null;

  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(session.checkedInAtISO).getTime()) / 60_000),
  );
  const paidSoFar = session.orders
    .filter((order) => order.paymentStatus === 'PAID')
    .reduce((sum, order) => sum + order.total, 0);
  const remaining = session.orders
    .filter((order) => order.paymentStatus !== 'PAID')
    .reduce((sum, order) => sum + order.total, 0);

  const cancelWait = () => {
    if (awaitingRef.current !== null) awaitingRef.current.canceled = true;
    awaitingRef.current = null;
    setOverlay(null);
  };

  const beginSoftPos = (orderId: string | null, amount: number, code: string) => {
    const token = { canceled: false };
    awaitingRef.current = token;
    setOverlay({ kind: 'awaiting', orderId, amount, code });
    void sendToCardPos({ orderId: orderId ?? session.id, orderCode: code, amount }).then(
      (result) => {
        if (token.canceled) return;
        awaitingRef.current = null;
        if (result.success) {
          if (orderId === null) checkOut(session.id, 'soft-pos', result.rrn);
          else settleSessionOrder(session.id, orderId, 'soft-pos', result.rrn);
          setCheckout(null);
          setOverlay(null);
        } else {
          setOverlay({ kind: 'fail', orderId, reason: result.failedReason });
        }
      },
    );
  };

  const commitCheckout = (settlement: PaymentSettlement) => {
    checkOut(session.id, settlement);
    setCheckout(null);
    setOverlay(null);
  };

  const renderOrderAction = (order: SeatedSessionRecord['orders'][number]) => {
    if (checkout !== null || overlay === null) {
      if (order.paymentStatus !== 'PAID') {
        return (
          <button
            type="button"
            className={styles.ghostButton}
            onClick={() => setOverlay({ kind: 'settle', orderId: order.id })}
          >
            {strings.pay.open}
          </button>
        );
      }
      return null;
    }
    if (overlay.kind === 'settle' && overlay.orderId === order.id) {
      return (
        <span className={styles.actionsRow}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => beginSoftPos(order.id, order.total, order.code)}
          >
            {strings.pay.softPos}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              settleSessionOrder(session.id, order.id, 'manual-card');
              setOverlay(null);
            }}
          >
            {strings.pay.manualCard}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              settleSessionOrder(session.id, order.id, 'cash');
              setOverlay(null);
            }}
          >
            {strings.pay.cash}
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setOverlay(null)}>
            {strings.discount.back}
          </button>
        </span>
      );
    }
    if (overlay.kind === 'awaiting' && overlay.orderId === order.id) {
      return (
        <span className={styles.awaitingRow} role="status">
          <span className={styles.spinner} aria-hidden="true" />
          <span dir="auto">{strings.pay.awaiting}</span>
          <button type="button" className={styles.ghostButton} onClick={cancelWait}>
            {strings.pay.cancelWait}
          </button>
        </span>
      );
    }
    if (overlay.kind === 'fail' && overlay.orderId === order.id) {
      return (
        <span className={styles.failNote} dir="auto">
          {strings.pay.failed}: {overlay.reason}
        </span>
      );
    }
    return null;
  };

  return (
    <article className={styles.sessionCard}>
      <div className={styles.sessionHead}>
        <span className={styles.tableChip} dir="auto">
          {session.tableRef.displayName}
        </span>
        <span className={styles.sessionGuest} dir="auto">
          {strings.session.folioGuest}: {session.customerName}
        </span>
        <span className={styles.minutes}>{strings.duration(minutes)}</span>
        {checkout === null && overlay === null && (
          <button type="button" className={styles.ghostButton} onClick={() => setCheckout(previewCheckout(session.id))}>
            {strings.session.settle}
          </button>
        )}
      </div>

      {session.orders.length === 0 ? (
        <p className={styles.sessionEmpty}>{strings.empty}</p>
      ) : (
        <ul className={styles.lines}>
          {session.orders.map((order) => (
            <li key={order.id} className={styles.line}>
              <span className={styles.qty}>{order.code}</span>
              <span dir="auto">
                {order.lines
                  .map((line) => `${line.quantity}× ${lang === 'en' ? line.nameEn : line.nameFa}`)
                  .join('، ')}
              </span>
              <span className={styles.badgePair}>
                {order.status !== "CANCELLED" && (
                <span className={styles.statusChip}>{strings.status[order.status]}</span>
              )}
                <span
                  className={cx(
                    styles.payBadge,
                    order.paymentStatus === 'PAID' ? styles.payPaid : styles.payUnpaid,
                  )}
                >
                  {strings.payment[order.paymentStatus === 'PAID' ? 'PAID' : 'UNPAID']}
                </span>
              </span>
              <span className={styles.linePrice}>{formatPrice(order.total)}</span>
              {renderOrderAction(order)}
            </li>
          ))}
        </ul>
      )}

      <div className={styles.sessionFoot}>
        <button
          type="button"
          className={styles.simulate}
          onClick={() => spawnSimulatedSessionOrder(session.id)}
        >
          {strings.session.simulateOrder}
        </button>
        <span className={styles.folioMoney}>
          <span>
            {strings.session.paidSoFar}: <strong>{formatPrice(paidSoFar)}</strong>
          </span>
          {remaining > 0 && (
            <span className={styles.folioDue}>
              {strings.session.remaining}: <strong>{formatPrice(remaining)}</strong>
            </span>
          )}
        </span>
      </div>

      {checkout !== null && (
        <div className={styles.overlay}>
          <h3 className={styles.closeHeading}>{strings.session.previewTitle}</h3>
          <div className={styles.previewGrid}>
            <div className={styles.previewRow}>
              <span className={styles.previewLabel}>{strings.session.durationLabel}</span>
              <span className={styles.previewValue}>{strings.duration(checkout.durationMinutes)}</span>
            </div>
            <div className={styles.previewRow}>
              <span className={styles.previewLabel}>{strings.session.surchargeHoursLabel}</span>
              <span className={styles.previewValue}>{checkout.startedHoursPastGrace}</span>
            </div>
            <div className={styles.previewRow}>
              <span className={styles.previewLabel}>{strings.session.surchargeLabel}</span>
              <span className={styles.previewValue}>{formatPrice(checkout.surcharge)}</span>
            </div>
            <div className={styles.previewRow}>
              <span className={styles.previewLabel}>{strings.session.grandTotalLabel}</span>
              <span className={cx(styles.previewValue, styles.folioDue)}>
                {formatPrice(checkout.grandTotal)}
              </span>
            </div>
          </div>
          <p className={styles.fieldHint}>{strings.session.graceNote}</p>
          {overlay?.kind === 'awaiting' && overlay.orderId === null ? (
            <div className={styles.awaitingRow} role="status">
              <span className={styles.spinner} aria-hidden="true" />
              <span dir="auto">{strings.pay.awaiting}</span>
              <button type="button" className={styles.ghostButton} onClick={cancelWait}>
                {strings.pay.cancelWait}
              </button>
            </div>
          ) : (
            <>
              <div className={styles.actionsRow}>
                <button
                  type="button"
                  className={cx(styles.primaryButton, styles.readyButton)}
                  disabled={checkout.grandTotal <= 0}
                  onClick={() => beginSoftPos(null, checkout.grandTotal, session.tableRef.refId)}
                >
                  {strings.pay.softPos}
                </button>
                <button
                  type="button"
                  className={cx(styles.primaryButton, styles.readyButton)}
                  disabled={checkout.grandTotal <= 0}
                  onClick={() => commitCheckout('manual-card')}
                >
                  {strings.pay.manualCard}
                </button>
                <button
                  type="button"
                  className={cx(styles.primaryButton, styles.readyButton)}
                  disabled={checkout.grandTotal <= 0}
                  onClick={() => commitCheckout('cash')}
                >
                  {strings.pay.cash}
                </button>
                <button type="button" className={styles.ghostButton} onClick={() => setCheckout(null)}>
                  {strings.discount.back}
                </button>
              </div>
              <button
                type="button"
                className={styles.handoverButton}
                disabled={checkout.grandTotal > 0}
                onClick={() => commitCheckout('cash')}
              >
                {strings.session.handover}
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
