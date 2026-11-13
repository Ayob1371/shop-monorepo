'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  CreditCard,
  Crosshair,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Smartphone,
  Trash2,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { cx, formatNumber, type Lang } from '@ui';
import type { PaymentMethod } from '@contracts';
import { clearCart, removeItem, setQuantity, useCart } from '../hooks/useCart';
import {
  requestDeviceLocation,
  reverseGeocode,
  type DeliveryAddress,
  type GeoStatus,
} from '../data/address';
import { placeOrder } from '@orders';
import { trpcClient } from '@api';
import { earnOrderPoints, getCachedMember } from '@club';
import { useTableContext } from '@dinein';
import { getCartStrings } from '../lib/i18n';
import styles from './cart.module.css';

type Step = 'items' | 'address' | 'payment' | 'done';
type PayChoice = 'online' | 'pos';

interface CartDrawerProps {
  lang: Lang;
  onClose: () => void;
}

/**
 * Bottom drawer — the full checkout flow:
 * items → address form (delivery) OR straight to payment (dine-in)
 * → payment method → confirmation.
 */
export function CartDrawer({ lang, onClose }: CartDrawerProps) {
  const { lines, count, total } = useCart();
  const t = getCartStrings(lang);
  const router = useRouter();
  const { table } = useTableContext();
  const dining = table !== null;

  const [step, setStep] = useState<Step>('items');
  const [geo, setGeo] = useState<GeoStatus>({ status: 'idle', address: null });
  const [manualLabel, setManualLabel] = useState('');
  const [note, setNote] = useState('');
  const [addressConfirmed, setAddressConfirmed] = useState<DeliveryAddress | null>(null);
  const [payChoice, setPayChoice] = useState<PayChoice | null>(null);
  const [placedId, setPlacedId] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  async function handleGps(): Promise<void> {
    setGeo({ status: 'locating', address: null });
    try {
      const { lat, lng } = await requestDeviceLocation();
      let label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      try {
        label = await reverseGeocode(lat, lng);
      } catch {
        // Coordinates are still valid without a readable address.
      }
      setGeo({ status: 'ready', address: { lat, lng, label, source: 'gps' } });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed';
      setGeo({ status: message === 'denied' ? 'denied' : 'failed', address: null });
    }
  }

  function proceedFromItems(): void {
    // Dine-in: no address step — the table label rides with the order.
    if (dining && table !== null) {
      setAddressConfirmed({ label: table.displayName, source: 'manual' });
      setStep('payment');
      return;
    }
    setStep('address');
  }

  function proceedFromAddress(): void {
    const address = confirmAddress();
    if (address !== null) {
      setAddressConfirmed(address);
      setStep('payment');
    }
  }

  function confirmAddress(): DeliveryAddress | null {
    if (geo.address !== null) return geo.address;
    if (manualLabel.trim() !== '') {
      return { label: manualLabel.trim(), note: note.trim() || undefined, source: 'manual' };
    }
    return null;
  }

  function handlePay(method: PayChoice): void {
    if (addressConfirmed === null) return;
    // ثبت واقعی سفارش در بک‌اند — قیمت و وضعیت از سرور اعتبار می‌گیرد؛
    // در نبود شبکه، نسخه محلی با همان رفتار قبلی جایگزین می‌شود.
    void (async () => {
      let serverId: string | undefined;
      try {
        const res = await trpcClient.aram.dineIn.submit.mutate({
          tableId: dining && table !== null ? table.refId : undefined,
          note: dining && table !== null ? table.displayName : undefined,
          items: lines.map((line) => ({ menuItemId: line.id, quantity: line.quantity })),
        });
        serverId = res.orderId;
      } catch {
        serverId = undefined;
      }
      const order = placeOrder({
        lines: lines.map((line) => ({ ...line })),
        address: addressConfirmed,
        paymentMethod: method,
        channel: dining ? 'dine-in' : 'delivery',
        tableLabel: dining && table !== null ? table.displayName : undefined,
        id: serverId,
      });
      setPlacedId(order.id);
      clearCart();
      setStep('done');
      // باشگاه آرام: امتیاز سفارش برای اعضا — بی‌صدا و بدون وقفه
      const member = getCachedMember();
      if (member) {
        earnOrderPoints(member.phone, order.id, order.total).catch(() => undefined);
      }
    })();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className={cx('absolute inset-0 bg-ink/40', styles.fadeIn)}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.title}
        className={cx(
          'relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t border-line bg-card/95 p-5 pb-8 backdrop-blur-xl',
          styles.drawerIn,
        )}
      >
        <span aria-hidden className="mx-auto mb-4 block h-1 w-10 rounded-full bg-line" />
        <button
          type="button"
          aria-label={t.close}
          onClick={onClose}
          className="absolute end-4 top-4 grid size-8 place-items-center rounded-full border border-line bg-surface text-ink-muted transition-transform active:scale-90"
        >
          <X size={16} aria-hidden />
        </button>

        {step === 'done' ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
              <CheckCircle2 size={28} aria-hidden />
            </span>
            <h3 className="text-lg font-bold text-ink">{t.orderPlaced}</h3>
            {placedId !== null && (
              <p dir="ltr" className="text-xs font-bold tracking-wide text-brand">
                {placedId}
              </p>
            )}
            {payChoice === 'online' && (
              <p className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink-muted">
                {t.payOnlineNote}
              </p>
            )}
            {payChoice === 'pos' && (
              <p className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink-muted">
                {t.payPosNote}
              </p>
            )}
            <p className="text-xs text-ink-muted">{t.orderNote}</p>
            <button
              type="button"
              onClick={() => router.push(`/receipt/${encodeURIComponent(placedId ?? '')}?auto=1`)}
              className="mt-2 h-10 w-full rounded-2xl border border-line bg-surface text-sm font-bold text-ink transition-transform active:scale-[0.98]"
            >
              🖨️ چاپ فاکتور
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push('/orders');
              }}
              className="mt-2 h-10 w-full rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98]"
            >
              {t.myOrders}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push('/');
              }}
              className="h-10 w-full rounded-2xl border border-line bg-surface text-sm font-bold text-ink"
            >
              {t.backHome}
            </button>
          </div>
        ) : step === 'payment' ? (
          <>
            <h3 className="text-lg font-bold text-ink">{t.payTitle}</h3>

            {dining && table !== null && (
              <p className="mt-2 flex w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-ink">
                <Utensils size={12} aria-hidden className="text-brand" />
                {table.displayName} · {t.dineIn}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                aria-pressed={payChoice === 'online'}
                onClick={() => setPayChoice('online')}
                className={cx(
                  'flex items-start gap-3 rounded-2xl border p-4 text-start transition-transform active:scale-[0.98]',
                  payChoice === 'online' ? 'border-brand bg-brand-soft' : 'border-line bg-surface',
                )}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <CreditCard size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{t.payOnline}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{t.payOnlineNote}</span>
                </span>
                {payChoice === 'online' && (
                  <CheckCircle2 size={18} aria-hidden className="shrink-0 text-brand" />
                )}
              </button>

              <button
                type="button"
                aria-pressed={payChoice === 'pos'}
                onClick={() => setPayChoice('pos')}
                className={cx(
                  'flex items-start gap-3 rounded-2xl border p-4 text-start transition-transform active:scale-[0.98]',
                  payChoice === 'pos' ? 'border-brand bg-brand-soft' : 'border-line bg-surface',
                )}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Smartphone size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">
                    {dining ? t.payPos : t.payPosDelivery}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    {dining ? t.payPosNote : t.payPosNoteDelivery}
                  </span>
                </span>
                {payChoice === 'pos' && (
                  <CheckCircle2 size={18} aria-hidden className="shrink-0 text-brand" />
                )}
              </button>

              <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 opacity-50">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Wallet size={18} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{t.payWallet}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{t.payWalletSoon}</span>
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl border border-line bg-surface px-3 py-2.5">
              <span className="text-xs text-ink-muted">{t.total}</span>
              <p className="flex items-baseline gap-1">
                <span dir="ltr" className="font-bold text-brand">
                  {formatNumber(total, 'en-US')}
                </span>
                <span className="text-xs text-ink-muted">{t.currency}</span>
              </p>
            </div>

            <button
              type="button"
              disabled={payChoice === null}
              onClick={() => {
                if (payChoice !== null) handlePay(payChoice);
              }}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98] disabled:opacity-40"
            >
              {t.placeOrder}
            </button>
          </>
        ) : step === 'address' ? (
          <>
            <h3 className="text-lg font-bold text-ink">{t.addressTitle}</h3>
            <p className="mt-1 text-xs text-ink-muted">{t.addressIntro}</p>

            <button
              type="button"
              onClick={() => void handleGps()}
              disabled={geo.status === 'locating'}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {geo.status === 'locating' ? (
                <Loader2 size={18} aria-hidden className="animate-spin" />
              ) : (
                <Crosshair size={18} aria-hidden />
              )}
              {geo.status === 'locating' ? t.gpsLocating : t.gpsButton}
            </button>

            {geo.status === 'ready' && geo.address !== null && (
              <div className="mt-3 rounded-2xl border border-line bg-surface p-3">
                <p className="flex items-start gap-2 text-xs text-ink">
                  <Navigation size={14} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                  {geo.address.label}
                </p>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-brand">
                  <CheckCircle2 size={12} aria-hidden />
                  {t.coordsLabel}
                  <span dir="ltr" className="text-ink-muted">
                    ({geo.address.lat?.toFixed(5)}, {geo.address.lng?.toFixed(5)})
                  </span>
                </p>
              </div>
            )}

            {(geo.status === 'denied' || geo.status === 'failed') && (
              <p role="alert" className="mt-3 text-xs text-danger">
                {geo.status === 'denied' ? t.gpsDenied : t.gpsFailed}
              </p>
            )}

            <div className="mt-4">
              <label htmlFor="manual-address" className="text-xs text-ink-muted">
                {t.manualLabel}
              </label>
              <input
                id="manual-address"
                value={manualLabel}
                onChange={(event) => setManualLabel(event.target.value)}
                placeholder={t.manualPlaceholder}
                className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-2 focus:outline-brand"
              />
            </div>

            <div className="mt-3">
              <label htmlFor="order-note" className="text-xs text-ink-muted">
                {t.noteLabel}
              </label>
              <input
                id="order-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t.notePlaceholder}
                className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-2 focus:outline-brand"
              />
            </div>

            <button
              type="button"
              disabled={geo.address === null && manualLabel.trim() === ''}
              onClick={proceedFromAddress}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98] disabled:opacity-40"
            >
              {t.checkout}
            </button>
          </>
        ) : (
          <>
            <h3 className="text-lg font-bold text-ink">{t.title}</h3>

            {lines.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <p className="text-sm text-ink-muted">{t.empty}</p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push('/');
                  }}
                  className="h-10 rounded-2xl border border-line bg-surface px-5 text-sm font-bold text-ink"
                >
                  {t.browseMenu}
                </button>
              </div>
            ) : (
              <>
                <ul className="mt-4 flex flex-col gap-3">
                  {lines.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {lang === 'fa' ? line.nameFa : line.nameEn}
                        </p>
                        <p className="mt-0.5 flex items-baseline gap-1 text-xs text-ink-muted">
                          <span dir="ltr">{formatNumber(line.price, 'en-US')}</span>
                          <span>{t.currency}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="−"
                          onClick={() => setQuantity(line.id, line.quantity - 1)}
                          className="grid size-7 place-items-center rounded-full border border-line bg-card text-ink transition-transform active:scale-90"
                        >
                          <Minus size={12} aria-hidden />
                        </button>
                        <span dir="ltr" className="w-5 text-center text-sm font-bold text-ink">
                          {formatNumber(line.quantity, 'en-US')}
                        </span>
                        <button
                          type="button"
                          aria-label="+"
                          onClick={() => setQuantity(line.id, line.quantity + 1)}
                          className="grid size-7 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
                        >
                          <Plus size={12} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="🗑"
                          onClick={() => removeItem(line.id)}
                          className="grid size-7 place-items-center rounded-full border border-line bg-card text-ink-muted transition-transform active:scale-90"
                        >
                          <Trash2 size={12} aria-hidden />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex items-center justify-between rounded-2xl border border-line bg-surface px-3 py-2.5">
                  <span className="text-xs text-ink-muted">{t.total}</span>
                  <p className="flex items-baseline gap-1">
                    <span dir="ltr" className="font-bold text-brand">
                      {formatNumber(total, 'en-US')}
                    </span>
                    <span className="text-xs text-ink-muted">{t.currency}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={proceedFromItems}
                  className="mt-4 flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98]"
                >
                  {t.checkout}
                </button>
                <p className="mt-2 text-center text-[10px] text-ink-muted">
                  {formatNumber(count, 'en-US')} × {t.title}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
