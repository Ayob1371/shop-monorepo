'use client';

/**
 * هزینه‌ها — ثبت، فهرست و حذف با دلیل (در لاگ حسابرسی می‌ماند).
 */
import { useCallback, useEffect, useState } from 'react';
import { cx, formatPrice, useLang } from '@ui';
import { createExpense, listExpenses, removeExpense, type ExpenseRow } from '../../data/accApi';
import styles from './accounting.module.css';

const SUGGESTIONS = ['مواد اولیه', 'اجاره', 'حقوق پرسنل', 'آب و برق و گاز', 'تعمیرات', 'حمل‌ونقل', 'متفرقه'];

export function ExpensesCard() {
  const { lang } = useLang();
  const [rows, setRows] = useState<ExpenseRow[] | null>(null);
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const label = (fa: string, en: string) => (lang === 'fa' ? fa : en);

  const load = useCallback(async () => {
    setRows(await listExpenses(30));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const value = Number(amount);
    if (category.trim().length < 2) {
      setMsg({ ok: false, text: label('دستهٔ هزینه را بنویسید', 'Write the expense category') });
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setMsg({ ok: false, text: label('مبلغ را درست بنویسید', 'Enter a valid amount') });
      return;
    }
    setBusy(true);
    const res = await createExpense({ category: category.trim(), amount: value, note: note.trim() || undefined });
    setBusy(false);
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setCategory('');
      setAmount('');
      setNote('');
      await load();
    }
  };

  const del = async (id: string) => {
    const reason = window.prompt(label('دلیل حذف این هزینه؟ (در لاگ حسابرسی ثبت می‌شود)', 'Why remove this expense? (kept in the audit log)'));
    if (reason === null || reason.trim().length < 3) return;
    const res = await removeExpense(id, reason.trim());
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) await load();
  };

  const faDate = (iso: string) => new Date(iso).toLocaleDateString('fa-IR');
  const total = (rows ?? []).reduce((s, r) => s + r.amount, 0);

  return (
    <div className={styles.card}>
      <div className={styles.periodRow}>
        <h2 className={styles.cardTitle}>{label('هزینه‌های ۳۰ روز اخیر', 'Expenses — last 30 days')}</h2>
        <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => void load()}>
          {label('به‌روزرسانی', 'Refresh')}
        </button>
        <span className={cx(styles.chip, styles.num)}>
          <strong>{label('جمع:', 'Total:')} {formatPrice(total)}</strong>
        </span>
      </div>

      <div className={styles.formGrid}>
        <div className={styles.field}>
          <span className={styles.label}>{label('دسته', 'Category')}</span>
          <input
            className={styles.input}
            list="acc-expense-cats"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder={label('مثلاً مواد اولیه', 'e.g. ingredients')}
          />
          <datalist id="acc-expense-cats">
            {SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{label('مبلغ (تومان)', 'Amount (Toman)')}</span>
          <input className={styles.input} inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{label('یادداشت (اختیاری)', 'Note (optional)')}</span>
          <input className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.btn} disabled={busy} onClick={() => void submit()}>
            {busy ? label('در حال ثبت…', 'Saving…') : label('ثبت هزینه', 'Add expense')}
          </button>
        </div>
      </div>
      {msg !== null ? <p className={msg.ok ? styles.msgOk : styles.msgErr}>{msg.text}</p> : null}

      {rows === null ? (
        <p className={styles.msgErr}>{label('دسترسی یا ارتباط برقرار نشد', 'Access or connection failed')}</p>
      ) : rows.length === 0 ? (
        <p className={styles.empty}>{label('هزینه‌ای ثبت نشده', 'No expenses recorded')}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{label('تاریخ', 'Date')}</th>
                <th>{label('دسته', 'Category')}</th>
                <th>{label('مبلغ', 'Amount')}</th>
                <th>{label('یادداشت', 'Note')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{faDate(r.createdAtISO)}</td>
                  <td>{r.category}</td>
                  <td className={styles.num}>{formatPrice(r.amount)}</td>
                  <td>{r.note || '—'}</td>
                  <td>
                    <button type="button" className={styles.btnDanger} onClick={() => void del(r.id)}>
                      {label('حذف', 'Remove')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
