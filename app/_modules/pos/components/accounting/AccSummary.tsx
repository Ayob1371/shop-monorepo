'use client';

/**
 * خلاصهٔ مالی — فروش بر پایهٔ وضعیت پرداخت + هزینه‌ها + جریان نقدی.
 * بازهٔ زمانی: امروز / ۷ روز / ۳۰ روز.
 */
import { useCallback, useEffect, useState } from 'react';
import { cx, formatPrice, useLang } from '@ui';
import { fetchAccSummary, type AccSummaryData } from '../../data/accApi';
import styles from './accounting.module.css';

const PERIODS = [1, 7, 30] as const;

export function AccSummary() {
  const { lang } = useLang();
  const [days, setDays] = useState<number>(1);
  const [data, setData] = useState<AccSummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (d: number) => {
    setLoading(true);
    setData(await fetchAccSummary(d));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const rows = data?.orders ?? {};
  const totalSales = Object.values(rows).reduce((s, r) => s + r.total, 0);
  const collected = Object.values(rows).reduce((s, r) => s + r.paid, 0);
  const openDebt =
    (rows.UNPAID?.total ?? 0) - (rows.UNPAID?.paid ?? 0) +
    (rows.PARTIALLY_PAID?.total ?? 0) - (rows.PARTIALLY_PAID?.paid ?? 0);
  const orderCount = Object.values(rows).reduce((s, r) => s + r.count, 0);
  const netCash = (data?.cashIn ?? 0) - (data?.cashOut ?? 0);

  const label = (fa: string, en: string) => (lang === 'fa' ? fa : en);

  return (
    <div className={styles.card}>
      <div className={styles.periodRow}>
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            className={cx(styles.periodBtn, days === p && styles.periodActive)}
            onClick={() => setDays(p)}
          >
            {p === 1 ? label('امروز', 'Today') : label(`${p} روز`, `${p} days`)}
          </button>
        ))}
        <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => void load(days)}>
          {label('به‌روزرسانی', 'Refresh')}
        </button>
      </div>

      {loading ? (
        <p className={styles.empty}>{label('در حال دریافت…', 'Loading…')}</p>
      ) : data === null ? (
        <p className={styles.msgErr}>{label('دسترسی یا ارتباط برقرار نشد', 'Access or connection failed')}</p>
      ) : (
        <div className={styles.statGrid}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{label('فروش ثبت‌شده', 'Recorded sales')}</span>
            <span className={styles.statValue}>{formatPrice(totalSales)}</span>
          </div>
          <div className={cx(styles.stat, styles.statSuccess)}>
            <span className={styles.statLabel}>{label('وصول‌شده', 'Collected')}</span>
            <span className={styles.statValue}>{formatPrice(collected)}</span>
          </div>
          <div className={cx(styles.stat, styles.statDanger)}>
            <span className={styles.statLabel}>{label('بدهی باز مشتری‌ها', 'Open customer debt')}</span>
            <span className={styles.statValue}>{formatPrice(openDebt)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{label('تسویهٔ بدهی‌ها', 'Debt settlements')}</span>
            <span className={styles.statValue}>{formatPrice(data.settlements)}</span>
          </div>
          <div className={cx(styles.stat, styles.statDanger)}>
            <span className={styles.statLabel}>{label('هزینه‌ها', 'Expenses')}</span>
            <span className={styles.statValue}>{formatPrice(data.expenses)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{label('ورود نقدی', 'Cash in')}</span>
            <span className={styles.statValue}>{formatPrice(data.cashIn)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{label('خروج نقدی', 'Cash out')}</span>
            <span className={styles.statValue}>{formatPrice(data.cashOut)}</span>
          </div>
          <div className={cx(styles.stat, netCash >= 0 ? styles.statSuccess : styles.statDanger)}>
            <span className={styles.statLabel}>{label('ماندهٔ جریان نقدی', 'Net cash flow')}</span>
            <span className={styles.statValue}>{formatPrice(netCash)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{label('تعداد سفارش', 'Order count')}</span>
            <span className={styles.statValue}>{orderCount.toLocaleString('fa-IR')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
