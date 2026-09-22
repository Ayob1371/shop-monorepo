'use client';

import { useEffect, useRef, useState } from 'react';
import type { SeatedSessionRecord } from '../data/sessions';
import {
  checkOut,
  previewCheckout,
  settleSessionOrder,
  type CheckoutPreview,
} from '../data/sessions';
import { sendToCardPos } from '../data/posDevice';
import { cx, formatPrice, useLang } from '@ui';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface SessionModalProps {
  session: SeatedSessionRecord;
  /** Scanner-like input INSIDE the modal: next scan never closes it. */
  onScan: (refId: string) => void;
  onClose: () => void;
  /** Fire the POS toast — message key chosen by the action. */
  onToast: (kind: 'settled' | 'paid') => void;
}

type Overlay =
  | { kind: 'settle'; orderId: string }
  | { kind: 'awaiting'; orderId: string | null; amount: number; code: string }
  | { kind: 'fail'; orderId: string | null; reason: string }
  | null;

/**
 * The scanned-invoice window: a smaller dialog OVER the desk (never a
 * navigation) holding the full folio of one table stay. A barcode
 * scanner "types" refId + Enter, so the modal carries its own scan
 * input and swaps content in place — the operator scans table after
 * table without closing anything. Esc / backdrop / × close it; a
 * completed checkout closes it AND fires the freed-table toast.
 * a11y: role=dialog + aria-modal, focus lands on the inner scan input,
 * Esc handled on the document while open.
 */
export function SessionModal({ session, onScan, onClose, onToast }: SessionModalProps) {
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const [scanValue, setScanValue] = useState('');
  const [checkout, setCheckout] = useState<CheckoutPreview | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const awaitingRef = useRef<{ canceled: boolean } | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    scanInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (awaitingRef.current !== null) awaitingRef.current.canceled = true;
    };
  }, []);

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
          if (orderId === null) {
            checkOut(session.id, 'soft-pos', result.rrn);
            setCheckout(null);
            setOverlay(null);
            onToast('settled');
          } else {
            settleSessionOrder(session.id, orderId, 'soft-pos', result.rrn);
            setOverlay(null);
            onToast('paid');
          }
        } else {
          setOverlay({ kind: 'fail', orderId, reason: result.failedReason });
        }
      },
    );
  };

  const commitCheckout = (settlement: 'cash' | 'manual-card') => {
    checkOut(session.id, settlement);
    setCheckout(null);
    setOverlay(null);
    onToast('settled');
  };

  return (
    <div
      className={styles.modalBackdrop}
      onClick={onClose}
      role="presentation"
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={`${session.tableRef.displayName} — ${session.customerName}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <span className={styles.tableChip} dir="auto">{session.tableRef.displayName}</span>
          <span className={styles.sessionGuest} dir="auto">{session.customerName}</span>
          <span className={styles.minutes}>{strings.duration(minutes)}</span>
          <button
            type="button"
            className={styles.ghostButton}
            aria-label={strings.session.modalClose}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form
          className={styles.scanRow}
          onSubmit={(event) => {
            event.preventDefault();
            const refId = scanValue.trim();
            if (refId !== '') onScan(refId);
            setScanValue('');
          }}
        >
          <input
            ref={scanInputRef}
            className={styles.numberInput}
            value={scanValue}
            placeholder={strings.session.scanPlaceholder}
            dir="ltr"
            autoComplete="off"
            aria-label={strings.session.scanLabel}
            onChange={(event) => setScanValue(event.target.value)}
          />
          <span className={styles.scanHint}>{strings.session.scanHint}</span>
        </form>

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
                  {order.status !== 'CANCELLED' && (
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
                {order.paymentStatus !== 'PAID' && overlay === null && (
                  <button
                    type="button"
                    className={styles.ghostButton}
                    onClick={() => setOverlay({ kind: 'settle', orderId: order.id })}
                  >
                    {strings.pay.open}
                  </button>
                )}
                {overlay?.kind === 'settle' && overlay.orderId === order.id && (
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
                        onToast('paid');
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
                        onToast('paid');
                      }}
                    >
                      {strings.pay.cash}
                    </button>
                  </span>
                )}
                {overlay?.kind === 'awaiting' && overlay.orderId === order.id && (
                  <span className={styles.awaitingRow} role="status">
                    <span className={styles.spinner} aria-hidden="true" />
                    <span dir="auto">{strings.pay.awaiting}</span>
                    <button type="button" className={styles.ghostButton} onClick={cancelWait}>
                      {strings.pay.cancelWait}
                    </button>
                  </span>
                )}
                {overlay?.kind === 'fail' && overlay.orderId === order.id && (
                  <span className={styles.failNote} dir="auto">
                    {strings.pay.failed}: {overlay.reason}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className={styles.sessionFoot}>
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
          {checkout === null && overlay === null && (
            <button
              type="button"
              className={styles.ghostButton}
              onClick={() => setCheckout(previewCheckout(session.id))}
            >
              {strings.session.checkout}
            </button>
          )}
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
          </div>
        )}
      </div>
    </div>
  );
}
