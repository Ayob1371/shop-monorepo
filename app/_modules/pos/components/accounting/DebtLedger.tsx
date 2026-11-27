'use client';

/**
 * دفتر بدهی — مشتری‌های ثابت با ماندهٔ باز، بزرگ‌ترین بدهکار اول.
 * انتخاب هر ردیف = کارتکس کامل + ثبت پرداخت (FIFO) + ثبت فروش قرضی جدید.
 */
import { useCallback, useEffect, useState } from 'react';
import { cx, formatPrice, useLang } from '@ui';
import {
  fetchDebts,
  fetchDebtDetail,
  settleDebt,
  type DebtDetail,
  type DebtRow,
} from '../../data/accApi';
import { NewCreditOrder } from './NewCreditOrder';
import styles from './accounting.module.css';

export function DebtLedger() {
  const { lang } = useLang();
  const [rows, setRows] = useState<DebtRow[] | null>(null);
  const [detail, setDetail] = useState<DebtDetail | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'CARD'>('CASH');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newForm, setNewForm] = useState(false);

  const label = (fa: string, en: string) => (lang === 'fa' ? fa : en);

  const loadList = useCallback(async () => {
    setRows(await fetchDebts());
  }, []);

  const loadDetail = useCallback(async (customerId: string) => {
    setDetail(await fetchDebtDetail(customerId));
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openDetail = (row: DebtRow) => {
    setSelected(row.id);
    setMsg(null);
    setAmount(String(row.debt));
    setNote('');
    void loadDetail(row.id);
  };

  const submitSettle = async () => {
    if (selected === null || detail === null) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setMsg({ ok: false, text: label('مبلغ را درست بنویسید', 'Enter a valid amount') });
      return;
    }
    setBusy(true);
    const res = await settleDebt({ customerId: selected, amount: value, method, note: note.trim() || undefined });
    setBusy(false);
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      await loadDetail(selected);
      await loadList();
    }
  };

  const faDate = (iso: string) => new Date(iso).toLocaleDateString('fa-IR');

  return (
    <>
      <div className={styles.card}>
        <div className={styles.periodRow}>
          <h2 className={styles.cardTitle}>{label('مشتری‌های بدهکار', 'Customers with open debt')}</h2>
          <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => void loadList()}>
            {label('به‌روزرسانی', 'Refresh')}
          </button>
          <button type="button" className={styles.btn} onClick={() => setNewForm((v) => !v)}>
            {newForm ? label('بستن فرم فروش قرضی', 'Close credit form') : label('+ فروش قرضی جدید', '+ New credit sale')}
          </button>
        </div>

        {newForm ? (
          <NewCreditOrder
            onDone={async (ok, text) => {
              setMsg({ ok, text });
              if (ok) {
                setNewForm(false);
                await loadList();
              }
            }}
          />
        ) : null}

        {rows === null ? (
          <p className={styles.msgErr}>{label('دسترسی یا ارتباط برقرار نشد', 'Access or connection failed')}</p>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>{label('بدهی بازی ثبت نشده است', 'No open debt recorded')}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{label('مشتری', 'Customer')}</th>
                  <th>{label('ماندهٔ بدهی', 'Balance')}</th>
                  <th>{label('تعداد سفارش باز', 'Open orders')}</th>
                  <th>{label('قدیمی‌ترین', 'Oldest')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={row.id === selected ? styles.debtSelected : undefined}>
                    <td>
                      <button type="button" className={styles.rowBtn} onClick={() => openDetail(row)}>
                        <span className={styles.debtName}>{row.name}</span>
                        <span className={styles.debtPhone} dir="ltr">
                          {row.phone}
                        </span>
                      </button>
                    </td>
                    <td>
                      <span className={styles.debtAmount}>{formatPrice(row.debt)}</span>
                    </td>
                    <td className={styles.num}>{row.ordersCount.toLocaleString('fa-IR')}</td>
                    <td>{faDate(row.oldestISO)}</td>
                    <td>
                      <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => openDetail(row)}>
                        {label('کارتکس', 'Ledger')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected !== null && detail !== null ? (
        <div className={styles.card}>
          <div className={styles.periodRow}>
            <h2 className={styles.cardTitle}>
              {label('کارتکس', 'Ledger')} — {detail.customer.name}
            </h2>
            <span className={styles.balanceBadge}>
              {label('مانده:', 'Balance:')} {formatPrice(detail.balance)}
            </span>
          </div>

          <h3 className={styles.subHead}>{label('سفارش‌های باز', 'Open orders')}</h3>
          {detail.orders.length === 0 ? (
            <p className={styles.empty}>{label('سفارش بازی نیست', 'No open orders')}</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{label('کد', 'Code')}</th>
                    <th>{label('تاریخ', 'Date')}</th>
                    <th>{label('مبلغ', 'Total')}</th>
                    <th>{label('پرداخت‌شده', 'Paid')}</th>
                    <th>{label('مانده', 'Remain')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.orders.map((o) => (
                    <tr key={o.id}>
                      <td dir="ltr">#{o.id.slice(0, 4).toUpperCase()}</td>
                      <td>{faDate(o.createdAtISO)}</td>
                      <td className={styles.num}>{formatPrice(o.total)}</td>
                      <td className={styles.num}>{formatPrice(o.paid)}</td>
                      <td className={styles.num}>{formatPrice(o.remain)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className={styles.subHead}>{label('پرداخت‌های ثبت‌شده', 'Recorded payments')}</h3>
          {detail.payments.length === 0 ? (
            <p className={styles.empty}>{label('هنوز پرداختی ثبت نشده', 'No payments yet')}</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{label('تاریخ', 'Date')}</th>
                    <th>{label('مبلغ', 'Amount')}</th>
                    <th>{label('روش', 'Method')}</th>
                    <th>{label('یادداشت', 'Note')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.payments.map((p) => (
                    <tr key={p.id}>
                      <td>{faDate(p.createdAtISO)}</td>
                      <td className={styles.num}>{formatPrice(p.amount)}</td>
                      <td>{p.method === 'CASH' ? label('نقدی', 'Cash') : label('کارت‌خوان', 'Card')}</td>
                      <td>{p.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className={styles.subHead}>{label('ثبت پرداخت جدید', 'Record a new payment')}</h3>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <span className={styles.label}>{label('مبلغ (تومان)', 'Amount (Toman)')}</span>
              <input
                className={styles.input}
                inputMode="numeric"
                dir="ltr"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <span className={styles.label}>{label('روش', 'Method')}</span>
              <select className={styles.select} value={method} onChange={(e) => setMethod(e.target.value as 'CASH' | 'CARD')}>
                <option value="CASH">{label('نقدی', 'Cash')}</option>
                <option value="CARD">{label('کارت‌خوان', 'Card')}</option>
              </select>
            </div>
            <div className={styles.field}>
              <span className={styles.label}>{label('یادداشت (اختیاری)', 'Note (optional)')}</span>
              <input className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.btn} disabled={busy} onClick={() => void submitSettle()}>
                {busy ? label('در حال ثبت…', 'Saving…') : label('ثبت پرداخت', 'Record payment')}
              </button>
            </div>
          </div>
          {msg !== null ? <p className={msg.ok ? styles.msgOk : styles.msgErr}>{msg.text}</p> : null}
        </div>
      ) : null}

      {msg !== null && selected === null ? <p className={msg.ok ? styles.msgOk : styles.msgErr}>{msg.text}</p> : null}
    </>
  );
}
