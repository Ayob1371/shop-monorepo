'use client';

import { useEffect, useMemo, useState } from 'react';
import { trpcClient } from '@api';
import { useLang } from '@ui';
import { refreshPosOrders } from '../data/posApi';
import styles from './pos.module.css';

type OrderChannel = 'dine-in' | 'pickup' | 'delivery';
interface MenuItem {
  id: string;
  nameFa: string;
  nameEn: string;
  category: string;
  price: number;
  priceAmountUnit: 'RIAL' | 'TOMAN' | null;
  imageUrl: string;
  prepMinutes: number;
}
interface CartLine {
  menuItemId: string;
  quantity: number;
  notes: string;
}

const money = (value: number, lang: string) =>
  new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fa-IR').format(value);

export function RestaurantOrderEntry() {
  const { lang } = useLang();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState<OrderChannel>('dine-in');
  const [tableId, setTableId] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isEnglish = lang === 'en';
  const categories = useMemo(() => [...new Set(menu.map((item) => item.category))], [menu]);
  const visibleMenu = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return menu.filter((item) => {
      const matchesCategory = category === 'all' || item.category === category;
      const matchesSearch = !term || item.nameFa.toLocaleLowerCase().includes(term) || item.nameEn.toLocaleLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [menu, search, category]);

  const subtotal = cart.reduce((sum, line) => {
    const item = menu.find((entry) => entry.id === line.menuItemId);
    return sum + (item?.price ?? 0) * line.quantity;
  }, 0);
  const tax = Math.round(subtotal * 0.09);
  const total = subtotal + tax;
  const cartAmountUnit = cart.length > 0
    ? menu.find((item) => item.id === cart[0].menuItemId)?.priceAmountUnit ?? null
    : null;
  const visibleAmountUnit = cartAmountUnit ?? menu.find((item) => item.priceAmountUnit !== null)?.priceAmountUnit ?? null;
  const unitLabel = (unit: 'RIAL' | 'TOMAN' | null) =>
    unit === 'RIAL' ? (isEnglish ? 'Rial' : 'ریال') : unit === 'TOMAN' ? (isEnglish ? 'Toman' : 'تومان') : (isEnglish ? 'Unit unknown' : 'واحد نامشخص');

  useEffect(() => {
    let active = true;
    trpcClient.aram.pos.catalog.query()
      .then((items) => { if (active) setMenu(items as MenuItem[]); })
      .catch(() => { if (active) setError(isEnglish ? 'Could not load this shop menu.' : 'بارگذاری منوی این فروشگاه ناموفق بود.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isEnglish]);

  const addItem = (menuItemId: string) => {
    const selected = menu.find((item) => item.id === menuItemId);
    if (!selected || selected.priceAmountUnit === null) {
      setError(isEnglish ? 'This menu price has no verified unit. Ask a manager to review it.' : 'واحد قیمت این قلم مشخص نیست؛ مدیر باید واحد واقعی آن را تعیین کند.');
      return;
    }
    const currentUnit = cart.length > 0 ? menu.find((item) => item.id === cart[0].menuItemId)?.priceAmountUnit : null;
    if (currentUnit && currentUnit !== selected.priceAmountUnit) {
      setError(isEnglish ? 'All items in one order must use the same amount unit.' : 'واحد قیمت همه اقلام یک سفارش باید یکسان باشد.');
      return;
    }
    setCart((current) => {
      const existing = current.find((line) => line.menuItemId === menuItemId);
      if (existing) return current.map((line) => line.menuItemId === menuItemId ? { ...line, quantity: Math.min(30, line.quantity + 1) } : line);
      return [...current, { menuItemId, quantity: 1, notes: '' }];
    });
    setError('');
    setSuccess('');
  };

  const updateLine = (menuItemId: string, patch: Partial<CartLine>) => {
    setCart((current) => current.map((line) => line.menuItemId === menuItemId ? { ...line, ...patch } : line));
  };

  const submit = async () => {
    setError('');
    setSuccess('');
    if (cart.length === 0) {
      setError(isEnglish ? 'Add at least one menu item.' : 'حداقل یک قلم به سفارش اضافه کنید.');
      return;
    }
    if (channel === 'dine-in' && !tableId.trim()) {
      setError(isEnglish ? 'Enter a table number.' : 'شماره میز را وارد کنید.');
      return;
    }
    if (channel === 'delivery' && deliveryAddress.trim().length < 5) {
      setError(isEnglish ? 'Enter a complete delivery address.' : 'نشانی کامل گیرنده را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const result = await trpcClient.aram.pos.create.mutate({
        channel,
        ...(channel === 'dine-in' ? { tableId: tableId.trim() } : {}),
        ...(channel === 'delivery' ? { deliveryAddress: deliveryAddress.trim() } : {}),
        items: cart.map((line) => ({
          menuItemId: line.menuItemId,
          quantity: line.quantity,
          ...(line.notes.trim() ? { notes: line.notes.trim() } : {}),
        })),
      });
      setCart([]);
      setTableId('');
      setDeliveryAddress('');
      setSuccess((isEnglish ? 'Order ' : 'سفارش ') + result.orderId.slice(0, 8) + (isEnglish ? ' created.' : ' ثبت شد.'));
      refreshPosOrders();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (isEnglish ? 'Order could not be created.' : 'ثبت سفارش انجام نشد.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.zone} aria-labelledby="restaurant-order-entry-title">
      <div className={styles.zoneHead}>
        <div>
          <h2 className={styles.closeHeading} id="restaurant-order-entry-title">{isEnglish ? 'New restaurant order' : 'ثبت سفارش جدید رستوران'}</h2>
          <p className={styles.scanHint}>{isEnglish ? 'Live menu and prices from this shop' : 'منو و قیمت‌ها مستقیماً از اطلاعات فروشگاه'}</p>
        </div>
        <strong>{money(total, lang)} {unitLabel(visibleAmountUnit)}</strong>
      </div>

      <div className={styles.actionsRow} role="group" aria-label={isEnglish ? 'Order type' : 'نوع سفارش'}>
        {([
          ['dine-in', isEnglish ? 'Dine in' : 'حضوری'],
          ['pickup', isEnglish ? 'Takeaway' : 'بیرون‌بر'],
          ['delivery', isEnglish ? 'Delivery' : 'ارسال'],
        ] as const).map(([value, label]) => (
          <button key={value} type="button" className={channel === value ? styles.primaryButton : styles.ghostButton} onClick={() => setChannel(value)}>{label}</button>
        ))}
      </div>

      {channel === 'dine-in' && (
        <label className={styles.fieldLabel}>
          {isEnglish ? 'Table number / code' : 'شماره یا کد میز'}
          <input className={styles.numberInput} value={tableId} onChange={(event) => setTableId(event.target.value)} maxLength={60} placeholder={isEnglish ? 'e.g. T-04' : 'مثلاً میز ۴'} />
        </label>
      )}
      {channel === 'delivery' && (
        <label className={styles.fieldLabel}>
          {isEnglish ? 'Delivery address' : 'نشانی ارسال'}
          <textarea className={styles.numberInput} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} maxLength={500} rows={2} />
        </label>
      )}

      <div className={styles.actionsRow}>
        <input className={styles.numberInput} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isEnglish ? 'Search menu...' : 'جست‌وجو در منو...'} />
        <select className={styles.numberInput} value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">{isEnglish ? 'All categories' : 'همه دسته‌ها'}</option>
          {categories.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </div>

      {loading ? <p className={styles.empty}>{isEnglish ? 'Loading menu...' : 'در حال دریافت منو...'}</p> : visibleMenu.length === 0 ? (
        <p className={styles.empty}>{isEnglish ? 'No menu item found for this shop.' : 'قلمی در منوی این فروشگاه پیدا نشد.'}</p>
      ) : (
        <div className={styles.cards}>
          {visibleMenu.map((item) => (
            <article className={styles.card} key={item.id}>
              <div className={styles.cardHead}>
                <strong>{isEnglish && item.nameEn ? item.nameEn : item.nameFa}</strong>
                <span className={styles.linePrice}>{money(item.price, lang)} {unitLabel(item.priceAmountUnit)}</span>
              </div>
              <div className={styles.cardHead}>
                <span className={styles.scanHint}>{item.category} · {item.prepMinutes} {isEnglish ? 'min' : 'دقیقه'}</span>
                <button type="button" className={styles.primaryButton} disabled={item.priceAmountUnit === null} onClick={() => addItem(item.id)}>{item.priceAmountUnit === null ? (isEnglish ? 'Unit not set' : 'واحد نامشخص') : (isEnglish ? 'Add' : 'افزودن به سفارش')}</button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className={styles.totalRow}>
        <strong>{isEnglish ? 'Order basket' : 'سبد سفارش'} ({cart.reduce((sum, line) => sum + line.quantity, 0)})</strong>
        <span>{isEnglish ? 'Subtotal' : 'جمع جزء'}: {money(subtotal, lang)} {unitLabel(visibleAmountUnit)}</span>
      </div>
      {cart.map((line) => {
        const item = menu.find((entry) => entry.id === line.menuItemId);
        if (!item) return null;
        return (
          <div className={styles.card} key={line.menuItemId}>
            <div className={styles.cardHead}>
              <strong>{isEnglish && item.nameEn ? item.nameEn : item.nameFa}</strong>
              <span className={styles.linePrice}>{money(item.price * line.quantity, lang)} {unitLabel(item.priceAmountUnit)}</span>
            </div>
            <div className={styles.actionsRow}>
              <button type="button" className={styles.ghostButton} onClick={() => line.quantity <= 1 ? setCart((current) => current.filter((entry) => entry.menuItemId !== line.menuItemId)) : updateLine(line.menuItemId, { quantity: line.quantity - 1 })}>−</button>
              <strong className={styles.qty}>{line.quantity}</strong>
              <button type="button" className={styles.ghostButton} disabled={line.quantity >= 30} onClick={() => updateLine(line.menuItemId, { quantity: line.quantity + 1 })}>+</button>
              <button type="button" className={styles.ghostButton} onClick={() => setCart((current) => current.filter((entry) => entry.menuItemId !== line.menuItemId))}>{isEnglish ? 'Remove' : 'حذف'}</button>
            </div>
            <input className={styles.numberInput} value={line.notes} onChange={(event) => updateLine(line.menuItemId, { notes: event.target.value })} maxLength={200} placeholder={isEnglish ? 'Item note (optional)' : 'توضیح این قلم (اختیاری)'} />
          </div>
        );
      })}
      <div className={styles.totalRow}>
        <span>{isEnglish ? 'Tax (9%)' : 'مالیات (۹٪)'}</span><span>{money(tax, lang)} {unitLabel(visibleAmountUnit)}</span>
      </div>
      <div className={styles.totalRow}>
        <strong>{isEnglish ? 'Total' : 'مبلغ نهایی'}</strong><strong className={styles.total}>{money(total, lang)} {unitLabel(visibleAmountUnit)}</strong>
      </div>
      {error && <p className={styles.failNote} role="alert">{error}</p>}
      {success && <p className={styles.appliedNote} role="status">{success}</p>}
      <button type="button" className={styles.primaryButton} disabled={busy || loading || cart.length === 0} onClick={submit}>
        {busy ? (isEnglish ? 'Registering...' : 'در حال ثبت...') : (isEnglish ? 'Register order and send to kitchen' : 'ثبت سفارش و ارسال به آشپزخانه')}
      </button>
    </section>
  );
}
