'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cx, formatNumber, useElapsedTick, useLang } from '@ui';
import type { PosOrderRecord } from '../data/orders';
import { applyManualDiscount, finalizeOrder, markPaid, previewDiscount } from '../data/posApi';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface PosOrderCardProps {
  order: PosOrderRecord;
  discountApplied?: number;
}

/** Card-local action overlay; null = just show the order. */
function formatOrderAmount(amount: number, unit: 'RIAL' | 'TOMAN' | null, lang: string): string {
  const locale = lang === 'en' ? 'en-US' : 'fa-IR';
  const number = formatNumber(amount, locale);
  if (unit === null) return lang === 'en' ? `${number} (unit unknown)` : `${number} (واحد نامشخص)`;
  const label = unit === 'RIAL'
    ? (lang === 'en' ? 'Rial' : 'ریال')
    : (lang === 'en' ? 'Toman' : 'تومان');
  return `${number} ${label}`;
}

type Overlay =
  | { kind: 'pay' }
  | { kind: 'discount' }
  | { kind: 'fail'; reason: string }
  | null;

/**
 * One counter order with its money actions. Card-terminal paths remain
 * disabled until a real device/provider adapter is configured. Discount is two-phase (amount →
 * 9%-tax preview → apply), mirroring OrderService math exactly.
 */
export function PosOrderCard({ order, discountApplied }: PosOrderCardProps) {
  useElapsedTick(30_000);
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [amountInput, setAmountInput] = useState('');
  const [appliedFlash, setAppliedFlash] = useState(false);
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

  const payCash = async () => {
    try {
      await markPaid(order.id, 'cash');
      setOverlay(null);
    } catch (error) {
      setOverlay({
        kind: 'fail',
        reason: error instanceof Error ? error.message : (lang === 'en' ? 'Cash payment could not be recorded.' : 'ثبت دریافت نقدی انجام نشد.'),
      });
    }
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
            <span className={styles.linePrice}>{formatOrderAmount(line.unitPrice * line.quantity, order.amountUnit, lang)}</span>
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
              {formatOrderAmount(order.subtotal, order.amountUnit, lang)} + {formatOrderAmount(order.tax, order.amountUnit, lang)}
            </span>
          )}
          {formatOrderAmount(order.total, order.amountUnit, lang)}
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
          <Link className={styles.ghostButton} href={`/receipt/${encodeURIComponent(order.id)}?auto=1`}>
            {lang === 'en' ? 'Print receipt' : 'چاپ فاکتور'}
          </Link>
        </div>
      )}

      {overlay?.kind === 'pay' && (
        <div className={styles.overlay}>
          <p className={styles.auditNote} role="note">{strings.pay.terminalUnavailable}</p>
          <button type="button" className={styles.primaryButton} onClick={() => void payCash()}>
            {strings.pay.cash}
          </button>
          <button type="button" className={styles.ghostButton} disabled title={strings.pay.terminalUnavailable}>
            {strings.pay.softPos}
          </button>
          <button type="button" className={styles.ghostButton} disabled title={strings.pay.terminalUnavailable}>
            {strings.pay.manualCard}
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
                {formatOrderAmount(preview.newSubtotal, order.amountUnit, lang)} + {formatOrderAmount(preview.newTax, order.amountUnit, lang)} ={' '}
                {formatOrderAmount(preview.newTotal, order.amountUnit, lang)}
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
