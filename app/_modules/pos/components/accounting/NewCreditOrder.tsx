'use client';

/**
 * فروش قرضی جدید — مشتری با شماره پیدا/ساخته می‌شود، آیتم‌ها از منوی واقعی
 * انتخاب و با قیمتِ سمت سرور به‌عنوان سفارش اعتباری ثبت می‌شود.
 */
import { useEffect, useMemo, useState } from 'react';
import { cx, formatPrice, useLang } from '@ui';
import { chargeCreditOrder, fetchMenu, findOrCreateCustomer, type MenuItemLite } from '../../data/accApi';
import styles from './accounting.module.css';

export function NewCreditOrder({ onDone }: { onDone: (ok: boolean, text: string) => void }) {
  const { lang } = useLang();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [menu, setMenu] = useState<MenuItemLite[]>([]);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Array<{ item: MenuItemLite; qty: number }>>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const label = (fa: string, en: string) => (lang === 'fa' ? fa : en);

  useEffect(() => {
    void (async () => setMenu(await fetchMenu()))();
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q === '' ? menu : menu.filter((m) => m.nameFa.includes(query.trim()) || m.nameEn.toLowerCase().includes(q));
    return base.slice(0, 8);
  }, [menu, query]);

  const total = cart.reduce((s, c) => s + c.item.price * c.qty, 0);

  const prepareCustomer = async () => {
    setErr('');
    const res = await findOrCreateCustomer({ phone: phone.trim(), name: name.trim() || undefined });
    if (!res.ok || res.id === undefined) {
      setErr(res.message);
      return null;
    }
    setCustomerId(res.id);
    setCustomerName(res.name ?? '');
    return res.id;
  };

  const submit = async () => {
    if (cart.length === 0) {
      setErr(label('حداقل یک آیتم اضافه کنید', 'Add at least one item'));
      return;
    }
    const cid = customerId ?? (await prepareCustomer());
    if (cid === null) return;
    setBusy(true);
    const res = await chargeCreditOrder({
      customerId: cid,
      items: cart.map((c) => ({ menuItemId: c.item.id, quantity: c.qty })),
    });
    setBusy(false);
    onDone(res.ok, res.message);
    if (res.ok) {
      setCart([]);
      setPhone('');
      setName('');
      setCustomerId(null);
      setCustomerName('');
    }
  };

  const addItem = (item: MenuItemLite) => {
    setCart((cur) => {
      const found = cur.find((c) => c.item.id === item.id);
      if (found !== undefined) {
        return cur.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...cur, { item, qty: 1 }];
    });
  };

  const bump = (id: string, delta: number) => {
    setCart((cur) =>
      cur
        .map((c) => (c.item.id === id ? { ...c, qty: Math.max(0, c.qty + delta) } : c))
        .filter((c) => c.qty > 0),
    );
  };

  return (
    <div className={cx(styles.card)}>
      <div className={styles.formGrid}>
        <div className={styles.field}>
          <span className={styles.label}>{label('شمارهٔ مشتری', 'Customer phone')}</span>
          <input
            className={styles.input}
            dir="ltr"
            inputMode="numeric"
            placeholder="09…"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setCustomerId(null);
            }}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>
            {label('نام', 'Name')} {customerId === null ? label('(برای مشتری تازه لازم است)', '(required for new)') : `— ${customerName}`}
          </span>
          <input
            className={styles.input}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setCustomerId(null);
            }}
          />
        </div>
        <div className={styles.actions}>
          <button type="button" className={cx(styles.btn, styles.btnGhost)} disabled={busy} onClick={() => void prepareCustomer()}>
            {customerId !== null ? label('مشتری تأیید شد ✓', 'Customer ready ✓') : label('یافتن/ساخت مشتری', 'Find/create customer')}
          </button>
        </div>
      </div>

      <div className={styles.field}>
        <span className={styles.label}>{label('انتخاب آیتم از منو', 'Pick menu items')}</span>
        <input
          className={styles.input}
          placeholder={label('جستجوی نام غذا…', 'Search dishes…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {matches.length > 0 ? (
        <div className={styles.chipRow}>
          {matches.map((m) => (
            <button key={m.id} type="button" className={styles.chip} onClick={() => addItem(m)}>
              <span>{lang === 'fa' ? m.nameFa : m.nameEn || m.nameFa}</span>
              <span className={styles.muted}>{formatPrice(m.price)}</span>
              <span aria-hidden="true">+</span>
            </button>
          ))}
        </div>
      ) : null}

      {cart.length > 0 ? (
        <div className={styles.chipRow}>
          {cart.map((c) => (
            <span key={c.item.id} className={styles.chip}>
              <span>{lang === 'fa' ? c.item.nameFa : c.item.nameEn || c.item.nameFa}</span>
              <button type="button" className={styles.chipX} onClick={() => bump(c.item.id, -1)} aria-label="−">
                −
              </button>
              <span className={styles.num}>{c.qty.toLocaleString('fa-IR')}</span>
              <button type="button" className={styles.chipX} onClick={() => bump(c.item.id, +1)} aria-label="+">
                +
              </button>
              <span className={styles.muted}>{formatPrice(c.item.price * c.qty)}</span>
            </span>
          ))}
          <span className={cx(styles.chip, styles.num)}>
            <strong>{label('جمع:', 'Total:')} {formatPrice(total)}</strong>
          </span>
        </div>
      ) : null}

      {err !== '' ? <p className={styles.msgErr}>{err}</p> : null}

      <div className={styles.actions}>
        <button type="button" className={styles.btn} disabled={busy} onClick={() => void submit()}>
          {busy ? label('در حال ثبت…', 'Saving…') : label('ثبت فروش اعتباری', 'Record credit sale')}
        </button>
        <span className={styles.muted}>
          {label(
            'سفارش با قیمت سمت سرور ثبت می‌شود و مستقیم به دفتر بدهی همین مشتری می‌رود.',
            'Prices are resolved server-side; the order lands straight in this customer’s debt ledger.',
          )}
        </span>
      </div>
    </div>
  );
}
