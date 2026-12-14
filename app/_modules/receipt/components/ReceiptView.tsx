'use client';

import { useEffect, useState } from 'react';
import { Button, LanguageToggle, formatNumber } from '@ui';
import {
  buildEscPosReceipt,
  connectThermalPrinter,
  fetchReceipt,
  paymentFa,
  toReceiptDisplayUnit,
  type ReceiptData,
} from '../data/receiptApi';
import styles from '../receipt.module.css';
import type { AmountUnit } from '../../../../modules/core-finance/domain/amount-unit';

function formatReceiptAmount(amount: number, unit: 'RIAL' | 'TOMAN' | null): string {
  const suffix = unit === 'RIAL' ? 'ریال' : unit === 'TOMAN' ? 'تومان' : 'واحد نامشخص';
  return `${formatNumber(amount, 'fa-IR')} ${suffix}`;
}

export interface ReceiptViewProps {
  orderId: string;
  /** ?auto=1 — دیالوگ چاپ بلافاصله باز می‌شود (جریان صندوق) */
  auto?: boolean;
}

/**
 * فاکتور حرارتی ۸۰ میلی‌متری رستوران آرام.
 * چاپ مرورگر (فارسی کامل) + چاپ مستقیم ESC/POS روی پرینتر USB.
 */
export function ReceiptView({ orderId, auto }: ReceiptViewProps) {
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [displayUnit, setDisplayUnit] = useState<AmountUnit | null>(null);
  const [missing, setMissing] = useState(false);
  const [printerMsg, setPrinterMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchReceipt(orderId).then((r) => {
      if (cancelled) return;
      if (r) {
        setReceipt(r);
        setDisplayUnit(r.displayAmountUnit ?? r.amountUnit);
        if (auto) {
          // بعد از رندر، دیالوگ چاپ باز شود
          window.setTimeout(() => window.print(), 600);
        }
      } else {
        setMissing(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [orderId, auto]);

  const displayReceipt = receipt && displayUnit && receipt.amountUnit !== null
    ? toReceiptDisplayUnit(receipt, displayUnit) ?? receipt
    : receipt;

  const handleBrowserPrint = () => window.print();

  const handleDirectPrint = async () => {
    if (!displayReceipt) return;
    setBusy(true);
    setPrinterMsg(null);
    try {
      const printer = await connectThermalPrinter();
      await printer.print(buildEscPosReceipt(displayReceipt));
      setPrinterMsg(`به «${printer.deviceName}» فرستاده شد ✓`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'اتصال پرینتر ناموفق بود';
      setPrinterMsg(message);
    } finally {
      setBusy(false);
    }
  };

  if (missing) {
    return (
      <main className={styles.page}>
        <div className={styles.screenCard}>
          <h1>فاکتوری برای این کد پیدا نشد</h1>
          <p>کد سفارش را از صفحه پیگیری سفارش‌ها بردارید.</p>
          <a className={styles.linkBtn} href="/orders">رفتن به سفارش‌ها</a>
        </div>
      </main>
    );
  }

  if (!receipt || !displayReceipt) {
    return (
      <main className={styles.page}>
        <div className={styles.screenCard}>
          <p>در حال آماده‌سازی فاکتور…</p>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      {/* نوار عملیات — در چاپ مخفی می‌شود */}
      <div className={styles.actionBar}>
        <div>
          <h1 className={styles.screenTitle}>فاکتور سفارش</h1>
          <span className={styles.sourceTag}>
            {displayReceipt.source === 'LIVE' ? 'متصل به سرور' : 'نسخه محلی'}
          </span>
        </div>
        <LanguageToggle />
      </div>

      <div className={styles.actions}>
        {displayReceipt.amountUnit !== null ? (
          <div role="group" aria-label="واحد نمایش فاکتور" className={styles.actions}>
            <span>واحد نمایش:</span>
            <Button variant="secondary" onClick={() => setDisplayUnit('RIAL')}>ریال{displayUnit === 'RIAL' ? ' ✓' : ''}</Button>
            <Button variant="secondary" onClick={() => setDisplayUnit('TOMAN')}>تومان{displayUnit === 'TOMAN' ? ' ✓' : ''}</Button>
          </div>
        ) : (
          <p role="note">واحد مبلغ این سفارش مشخص نیست؛ تبدیل ریال/تومان برای آن فعال نیست.</p>
        )}
        <Button onClick={handleBrowserPrint} size="lg">🖨️ چاپ فاکتور (فارسی)</Button>
        <Button variant="secondary" onClick={handleDirectPrint} loading={busy}>
          چاپ مستقیم روی پرینتر حرارتی
        </Button>
        <a className={styles.linkBtn} href="/orders">مشاهده پیگیری سفارش</a>
      </div>
      {printerMsg ? <p className={styles.printerMsg}>{printerMsg}</p> : null}

      {/* برگ فاکتور ۸۰mm — این بخش فقط همین در چاپ دیده می‌شود */}
      <div className={styles.paperWrap}>
        <div className={styles.paper} dir="rtl">
          <div className={styles.paperHead}>
            <div className={styles.paperLogo}>آ</div>
            <strong className={styles.paperBrand}>رستوران سنتی آرام</strong>
            <span className={styles.paperSub}>شبانکاره · حیاط سنتی · تخت پذیرایی و آلاچیق</span>
          </div>

          <div className={styles.paperMeta}>
            <span>شماره سفارش: <b dir="ltr">{displayReceipt.id}</b></span>
            <span>تاریخ: {new Date(displayReceipt.createdAtISO).toLocaleString('fa-IR')}</span>
            {displayReceipt.tableLabel ? <span>میز/آلاچیق: {displayReceipt.tableLabel}</span> : null}
            {displayReceipt.address ? <span>نشانی ارسال: {displayReceipt.address}</span> : null}
            {displayReceipt.customerName ? <span>مهمان: {displayReceipt.customerName}</span> : null}
            <span>وضعیت پرداخت: {displayReceipt.source === 'LIVE' ? displayReceipt.paymentMethod : paymentFa(displayReceipt.paymentMethod)}</span>
          </div>

          <table className={styles.paperTable}>
            <thead>
              <tr>
                <th>قلم</th>
                <th>تعداد</th>
                <th>فی ({displayReceipt.amountUnit === 'RIAL' ? 'ریال' : displayReceipt.amountUnit === 'TOMAN' ? 'تومان' : 'واحد نامشخص'})</th>
                <th>جمع</th>
              </tr>
            </thead>
            <tbody>
              {displayReceipt.lines.map((line, i) => (
                <tr key={`${line.name}-${i}`}>
                  <td className={styles.itemName}>
                    {line.name}
                    {line.notes ? <em className={styles.itemNote}>{line.notes}</em> : null}
                  </td>
                  <td dir="ltr">{line.quantity.toLocaleString('fa-IR')}</td>
                  <td dir="ltr">{formatReceiptAmount(line.unitPrice, displayReceipt.amountUnit)}</td>
                  <td dir="ltr">{formatReceiptAmount(line.unitPrice * line.quantity, displayReceipt.amountUnit)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className={styles.paperTotals}>
            <div><span>جمع اقلام</span><b dir="ltr">{formatReceiptAmount(displayReceipt.subtotal, displayReceipt.amountUnit)}</b></div>
            <div><span>مالیات و خدمات ۹٪</span><b dir="ltr">{formatReceiptAmount(displayReceipt.tax, displayReceipt.amountUnit)}</b></div>
            <div className={styles.grandRow}><span>مبلغ قابل پرداخت</span><b dir="ltr">{formatReceiptAmount(displayReceipt.total, displayReceipt.amountUnit)}</b></div>
          </div>

          <div className={styles.paperFoot}>
            <span className={styles.trackCode}>کد پیگیری: {displayReceipt.id}</span>
            <span>ممنون از همراهی‌تان — منتظر دیدارتان در حیاط آرام هستیم 🌿</span>
          </div>
        </div>
      </div>
    </main>
  );
}
