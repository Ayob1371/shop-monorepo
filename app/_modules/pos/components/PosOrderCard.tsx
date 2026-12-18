'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cx, formatNumber, useElapsedTick, useLang } from '@ui';
import type { PosOrderRecord } from '../data/orders';
import { convertAmountUnitForDisplay } from '../../../../modules/core-finance/domain/amount-unit';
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
  // Normalize the optional API field: downstream conversion helpers accept null, not undefined.
  const displayUnit = order.displayAmountUnit ?? order.amountUnit ?? null;
  const sourceDiscount = amountValid && order.amountUnit !== null && displayUnit !== null
    ? convertAmountUnitForDisplay(parsedAmount, displayUnit, order.amountUnit)
    : null;
  const preview = amountValid && sourceDiscount !== null && overlay?.kind === 'discount'
    ? previewDiscount(order.id, sourceDiscount)
    : null;
  const displayPreview = preview && order.amountUnit !== null && displayUnit !== null
    ? {
        newSubtotal: convertAmountUnitForDisplay(preview.newSubtotal, order.amountUnit, displayUnit),
        newTax: convertAmountUnitForDisplay(preview.newTax, order.amountUnit, displayUnit),
        newTotal: convertAmountUnitForDisplay(preview.newTotal, order.amountUnit, displayUnit),
      }
    : null;
  const exceeds = amountValid && sourceDiscount !== null && preview === null;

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


  const applyDiscount = async () => {
    if (!amountValid || preview === null || sourceDiscount === null) return;
    try {
      await applyManualDiscount(order.id, sourceDiscount);
      setAmountInput('');
      setAppliedFlash(true);
      setOverlay(null);
      setTimeout(() => setAppliedFlash(false), 2_500);
    } catch (error) {
      setOverlay({
        kind: 'fail',
        reason: error instanceof Error ? error.message : (lang === 'en' ? 'Discount could not be saved.' : 'ثبت تخفیف انجام نشد.'),
      });
    }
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
            <span className={styles.linePrice}>{formatOrderAmount((order.displayLines?.find((displayLine) => displayLine.productId === line.productId)?.unitPrice ?? line.unitPrice) * line.quantity, displayUnit, lang)}</span>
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
              {formatOrderAmount(order.displaySubtotal ?? order.subtotal, displayUnit, lang)} + {formatOrderAmount(order.displayTax ?? order.tax, displayUnit, lang)}
            </span>
          )}
          {formatOrderAmount(order.displayTotal ?? order.total, displayUnit, lang)}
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
            {strings.discount.amountLabel} ({displayUnit === 'RIAL' ? (lang === 'en' ? 'Rial' : 'ریال') : displayUnit === 'TOMAN' ? (lang === 'en' ? 'Toman' : 'تومان') : (lang === 'en' ? 'unit unknown' : 'واحد نامشخص')})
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
          {displayPreview !== null && displayPreview.newSubtotal !== null && displayPreview.newTax !== null && displayPreview.newTotal !== null && (
            <p className={styles.previewRow}>
              {strings.discount.newTotal}:{' '}
              <strong>
                {formatOrderAmount(displayPreview.newSubtotal, displayUnit, lang)} + {formatOrderAmount(displayPreview.newTax, displayUnit, lang)} ={' '}
                {formatOrderAmount(displayPreview.newTotal, displayUnit, lang)}
              </strong>
            </p>
          )}
          {order.amountUnit === null && <p className={styles.auditNote} role="note">{lang === 'en' ? 'Discount is disabled because this legacy order has no verified amount unit.' : 'به‌دلیل نامشخص بودن واحد مبلغ سفارش قدیمی، ثبت تخفیف غیرفعال است.'}</p>}
          {exceeds && <p className={styles.failNote} dir="auto">{strings.discount.exceeds}</p>}
          <p className={styles.auditNote} dir="auto">{strings.discount.auditNote}</p>
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={preview === null || order.amountUnit === null}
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
