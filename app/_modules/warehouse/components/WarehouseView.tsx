'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Input, LanguageToggle } from '@ui';
import {
  fetchOverview,
  moveTypeFa,
  submitMove,
  type WarehouseAccess,
  type WarehouseOverview,
} from '../data/warehouseApi';
import styles from '../warehouse.module.css';
import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';

/**
 * انبار رستوران آرام — موجودی زنده، هشدار کسری، ثبت ورود/خروج/ضایعات
 * و دفتر حرکات. برای انباردار و مدیر.
 */
export function WarehouseView() {
  const [access, setAccess] = useState<WarehouseAccess | null>(null);
  const [data, setData] = useState<WarehouseOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // فرم حرکت موجودی
  const [ingredientId, setIngredientId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [type, setType] = useState<'IN' | 'OUT' | 'WASTE' | 'TRANSFER'>('IN');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const r = await fetchOverview();
    setAccess(r.access);
    setData(r.data);
    if (r.data) {
      setIngredientId((prev) => prev || r.data!.ingredients[0]?.id || '');
      setWarehouseId((prev) => prev || r.data!.warehouses[0]?.id || '');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const lowItems = useMemo(() => data?.stocks.filter((s) => s.low) ?? [], [data]);

  const handleSubmit = async () => {
    const qty = Number(quantity);
    if (!ingredientId || !warehouseId || !Number.isFinite(qty) || qty <= 0) {
      setMsg({ ok: false, text: 'ماده، انبار و مقدار مثبت لازم است' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const r = await submitMove({ ingredientId, warehouseId, quantity: qty, type, note: note.trim() || undefined });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        setQuantity('');
        setNote('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const renderAccess = () => {
    if (!access) return <p className={styles.note}>در حال دریافت موجودی…</p>;
    if (access.authorized) return null;
    return (
      <Card className={styles.notice}>
        <strong>
          {access.reason === 'NO_SESSION'
            ? 'اول وارد شوید'
            : access.reason === 'FORBIDDEN'
              ? 'دسترسی انبار لازم است'
              : 'سرور در دسترس نیست'}
        </strong>
        <p>
          {access.reason === 'FORBIDDEN'
            ? 'این صفحه برای انباردار و مدیر است — با حساب خود از صفحه ورود وارد شوید.'
            : access.reason === 'NO_SESSION'
              ? 'با حساب انباردار/مدیر از صفحه ورود وارد شوید.'
              : 'نمای انبار به اتصال زنده بک‌اند نیاز دارد.'}
        </p>
        <a className={styles.loginLink} href="/login">رفتن به صفحه ورود</a>
      </Card>
    );
  };

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>انبار آرام</h1>
          <p className={styles.subtitle}>موجودی مواد اولیه، ورود و خروج و هشدار کسری</p>
        </div>
        <LanguageToggle />
        <LogoutButton />
      </div>

      {renderAccess()}

      {access?.authorized && data ? (
        <>
          {/* KPI */}
          <div className={styles.kpis}>
            <div className={`${styles.kpi} ${lowItems.length > 0 ? styles.kpiWarn : ''}`}>
              <span className={styles.kpiValue}>{lowItems.length.toLocaleString('fa-IR')}</span>
              <span className={styles.kpiLabel}>ماده در آستانه کسری</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiValue}>{data.stocks.length.toLocaleString('fa-IR')}</span>
              <span className={styles.kpiLabel}>ردیف موجودی</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiValue}>{data.warehouses.length.toLocaleString('fa-IR')}</span>
              <span className={styles.kpiLabel}>انبار فعال</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiValue}>{data.movements.length.toLocaleString('fa-IR')}</span>
              <span className={styles.kpiLabel}>حرکت اخیر</span>
            </div>
          </div>

          {lowItems.length > 0 ? (
            <div className={styles.alertBar}>
              هشدار کسری: {lowItems.map((s) => s.ingredient).slice(0, 4).join('، ')}
              {lowItems.length > 4 ? ' و …' : ''} — سفارش خرید ثبت کنید
            </div>
          ) : null}

          {/* فرم حرکت */}
          <Card className={styles.formCard}>
            <h2>ثبت حرکت موجودی</h2>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>
                ماده اولیه
                <select className={styles.select} value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}>
                  {data.ingredients.map((i) => (
                    <option key={i.id} value={i.id}>{i.name}</option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                انبار
                <select className={styles.select} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                  {data.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                نوع حرکت
                <select className={styles.select} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
                  <option value="IN">ورود (خرید)</option>
                  <option value="OUT">خروج (مصرف)</option>
                  <option value="WASTE">ضایعات</option>
                  <option value="TRANSFER">انتقال</option>
                </select>
              </label>
              <Input label="مقدار" value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" dir="ltr" />
              <Input label="یادداشت / شماره فاکتور" value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختیاری" />
            </div>
            {msg ? <p className={msg.ok ? styles.okMsg : styles.errMsg}>{msg.text}</p> : null}
            <Button onClick={handleSubmit} loading={busy}>ثبت</Button>
          </Card>

          {/* جدول موجودی */}
          <section>
            <h2 className={styles.sectionTitle}>موجودی انبار</h2>
            <div className={styles.stockTable}>
              <div className={`${styles.stockRow} ${styles.stockHead}`}>
                <span>ماده</span>
                <span>انبار</span>
                <span>موجودی</span>
                <span>آستانه</span>
                <span>وضعیت</span>
              </div>
              {data.stocks.map((s) => (
                <div key={s.id} className={`${styles.stockRow} ${s.low ? styles.stockLow : ''}`}>
                  <span className={styles.ingName}>{s.ingredient}</span>
                  <span className={styles.dim}>{s.warehouse}</span>
                  <span dir="ltr" className={styles.qty}>{s.quantity.toLocaleString('fa-IR')} {s.uom}</span>
                  <span dir="ltr" className={styles.dim}>{s.minAlert.toLocaleString('fa-IR')} {s.uom}</span>
                  <Badge variant={s.low ? 'error' : 'success'}>{s.low ? 'کسری' : 'سالم'}</Badge>
                </div>
              ))}
              {data.stocks.length === 0 ? <p className={styles.note}>هنوز موجودی ثبت نشده — اولین «ورود» را ثبت کنید.</p> : null}
            </div>
          </section>

          {/* دفتر حرکات */}
          <section>
            <h2 className={styles.sectionTitle}>دفتر حرکات</h2>
            <div className={styles.movementList}>
              {data.movements.map((m) => (
                <div key={m.id} className={styles.movementRow}>
                  <Badge variant={m.quantity >= 0 ? 'success' : 'warning'}>{moveTypeFa(m.type)}</Badge>
                  <span dir="ltr" className={styles.qty}>{m.quantity >= 0 ? '+' : ''}{m.quantity.toLocaleString('fa-IR')}</span>
                  <span className={styles.dim}>{m.referenceId ?? '—'}</span>
                  <span className={styles.movementTime}>{new Date(m.createdAtISO).toLocaleString('fa-IR')}</span>
                </div>
              ))}
              {data.movements.length === 0 ? <p className={styles.note}>دفتر خالی است.</p> : null}
            </div>
          </section>
        </>
      ) : null}

      <div className="mt-6 flex justify-center">
        <ChangePasswordCard />
      </div>
    </main>
  );
}
