'use client';

/**
 * بخش حسابداری — چهار زیرتب با وظیفهٔ روشن:
 * خلاصهٔ مالی، دفتر بدهی مشتری‌های ثابت، هزینه‌ها، جریان نقدی صندوق.
 * فقط برای «صندوقدار ارشد» و مدیران باز می‌شود (گیت سمت سرور: ACC_GATE).
 */
import { useState } from 'react';
import { cx, useLang } from '@ui';
import { AccSummary } from './AccSummary';
import { DebtLedger } from './DebtLedger';
import { ExpensesCard } from './ExpensesCard';
import { CashCard } from './CashCard';
import styles from './accounting.module.css';

const TABS = [
  { key: 'summary', fa: 'خلاصهٔ مالی', en: 'Summary' },
  { key: 'debts', fa: 'دفتر بدهی', en: 'Debt ledger' },
  { key: 'expenses', fa: 'هزینه‌ها', en: 'Expenses' },
  { key: 'cash', fa: 'صندوق نقدی', en: 'Cash box' },
] as const;

export function AccountingView() {
  const { lang } = useLang();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('summary');

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>{lang === 'fa' ? 'حسابداری رستوران' : 'Restaurant accounting'}</h1>
        <p className={styles.sub}>
          {lang === 'fa'
            ? 'چرخهٔ پول: فروش و وصولی، بدهی مشتری‌های ثابت، هزینه‌ها و جریان نقدی — همهٔ تغییرها در لاگ حسابرسی ثبت می‌شود.'
            : 'The money cycle: sales and collections, customer debts, expenses and cash — every change is audit-logged.'}
        </p>
      </header>
      <div className={styles.tabRow} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={cx(styles.tabBtn, tab === t.key && styles.tabActive)}
            onClick={() => setTab(t.key)}
          >
            {lang === 'fa' ? t.fa : t.en}
          </button>
        ))}
      </div>
      {tab === 'summary' ? <AccSummary /> : null}
      {tab === 'debts' ? <DebtLedger /> : null}
      {tab === 'expenses' ? <ExpensesCard /> : null}
      {tab === 'cash' ? <CashCard /> : null}
    </div>
  );
}
