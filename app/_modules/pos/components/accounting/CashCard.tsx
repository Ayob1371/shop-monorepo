'use client';

/**
 * صندوق نقدی — ورود/خروج نقدی با دلیل. رکوردها حذف نمی‌شوند؛
 * پولِ اضافه یا کسری صندوق اینجا ثبت و همیشه قابل پیگیری است.
 */
import { useCallback, useEffect, useState } from 'react';
import { cx, formatPrice, useLang } from '@ui';
import { createCashMovement, listCash, type CashRow } from '../../data/accApi';
import styles from './accounting.module.css';

const IN_REASONS = ['فروش نقدی روز', 'دریافت از مشتری', 'شارژ صندوق'];
const OUT_REASONS = ['واریز به بانک', 'خرج روزانه', 'پرداخت نقدی به فروشنده', 'انعام و متفرقه'];

export function CashCard() {
  const { lang } = useLang();
  const [rows, setRows] = useState<CashRow[] | null>(null);
  const [kind, setKind] = useState<'IN' | 'OUT'>('OUT');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const label = (fa: string, en: string) => (lang === 'fa' ? fa : en);

  const load = useCallback(async () => {
    setRows(await listCash(7));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setMsg({ ok: false, text: label('مبلغ را درست بنویسید', 'Enter a valid amount') });
      return;
    }
    if (reason.trim().length < 2) {
      setMsg({ ok: false, text: label('دلیل را بنویسید', 'Write the reason') });
      return;
    }
    setBusy(true);
    const res = await createCashMovement({ kind, amount: value, reason: reason.trim() });
    setBusy(false);
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setAmount('');
      setReason('');
      await load();
    }
  };

  const faFull = (iso: string) => new Date(iso).toLocaleString('fa-IR');
  const inSum = (rows ?? []).filter((r) => r.kind === 'IN').reduce((s, r) => s + r.amount, 0);
  const outSum = (rows ?? []).filter((r) => r.kind === 'OUT').reduce((s, r) => s + r.amount, 0);

  return (
    <div className={styles.card}>
      <div className={styles.periodRow}>
        <h2 className={styles.cardTitle}>{label('جریان نقدی ۷ روز اخیر', 'Cash flow — last 7 days')}</h2>
        <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => void load()}>
          {label('به‌روزرسانی', 'Refresh')}
        </button>
        <span className={cx(styles.chip, styles.kindIn)}>
          + {formatPrice(inSum)}
        </span>
        <span className={cx(styles.chip, styles.kindOut)}>
          − {formatPrice(outSum)}
        </span>
      </div>

      <div className={styles.periodRow}>
        <button
          type="button"
          className={cx(styles.periodBtn, kind === 'OUT' && styles.periodActive)}
          onClick={() => setKind('OUT')}
        >
          {label('خروج از صندوق', 'Cash out')}
        </button>
        <button
          type="button"
          className={cx(styles.periodBtn, kind === 'IN' && styles.periodActive)}
          onClick={() => setKind('IN')}
        >
          {label('ورود به صندوق', 'Cash in')}
        </button>
      </div>

      <div className={styles.formGrid}>
        <div className={styles.field}>
          <span className={styles.label}>{label('مبلغ (تومان)', 'Amount (Toman)')}</span>
          <input className={styles.input} inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{label('دلیل', 'Reason')}</span>
          <input
            className={styles.input}
            list={kind === 'IN' ? 'acc-cash-in' : 'acc-cash-out'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={kind === 'IN' ? label('مثلاً فروش نقدی روز', 'e.g. daily cash sales') : label('مثلاً واریز به بانک', 'e.g. bank deposit')}
          />
          <datalist id="acc-cash-in">
            {IN_REASONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <datalist id="acc-cash-out">
            {OUT_REASONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.btn} disabled={busy} onClick={() => void submit()}>
            {busy ? label('در حال ثبت…', 'Saving…') : label('ثبت حرکت نقدی', 'Record movement')}
          </button>
        </div>
      </div>
      {msg !== null ? <p className={msg.ok ? styles.msgOk : styles.msgErr}>{msg.text}</p> : null}

      {rows === null ? (
        <p className={styles.msgErr}>{label('دسترسی یا ارتباط برقرار نشد', 'Access or connection failed')}</p>
      ) : rows.length === 0 ? (
        <p className={styles.empty}>{label('حرکتی ثبت نشده', 'No movements recorded')}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{label('زمان', 'Time')}</th>
                <th>{label('نوع', 'Kind')}</th>
                <th>{label('مبلغ', 'Amount')}</th>
                <th>{label('دلیل', 'Reason')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{faFull(r.createdAtISO)}</td>
                  <td className={r.kind === 'IN' ? styles.kindIn : styles.kindOut}>
                    {r.kind === 'IN' ? label('ورود', 'In') : label('خروج', 'Out')}
                  </td>
                  <td className={styles.num}>{formatPrice(r.amount)}</td>
                  <td>{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
