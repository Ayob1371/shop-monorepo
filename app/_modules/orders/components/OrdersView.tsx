'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Bike, Home as HomeIcon, ReceiptText, ShoppingBag, Utensils } from 'lucide-react';
import { formatNumber, LanguageToggle, useElapsedTick, useLang, type Lang } from '@ui';
import { useOrders, type OrderRecord } from '../hooks/useOrders';
import { getOrdersStrings } from '../lib/i18n';
import { trackingStage } from '../lib/tracking';
import { OrderTracker } from './OrderTracker';
import { DeliveryRating } from './DeliveryRating';

/** Order hub — live tracker on top, history below. Bilingual, RTL-aware. */
export function OrdersView() {
  const { lang, dir } = useLang();
  const t = getOrdersStrings(lang);
  const router = useRouter();
  const { orders } = useOrders();

  // One shared wall-clock beat for the whole view (tracker + split).
  useElapsedTick(1000);
  const now = Date.now();

  const active = orders.filter((order) => {
    if (order.tracking === undefined) return false;
    return trackingStage(order.tracking, now).stage !== 'done';
  });
  const history = orders.filter((order) => {
    if (order.tracking === undefined) return true; // legacy records
    return trackingStage(order.tracking, now).stage === 'done';
  });

  return (
    <div dir={dir} className="relative min-h-dvh overflow-x-clip bg-surface text-ink">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, var(--scene-sky-from) 0%, var(--scene-sky-to) 40%, var(--color-surface) 100%)',
        }}
      />

      <div className="relative z-10">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur-md">
          <button
            type="button"
            aria-label={t.backHome}
            onClick={() => router.push('/')}
            className="grid size-9 place-items-center rounded-full border border-line bg-card text-ink transition-transform active:scale-90"
          >
            <HomeIcon size={16} aria-hidden />
          </button>
          <p className="text-sm font-bold text-ink">{t.title}</p>
          <LanguageToggle />
        </header>

        <main className="mx-auto w-full max-w-md px-4 pb-10 lg:max-w-5xl">
          <div className="py-5 text-center">
            <p className="text-lg font-bold text-ink lg:text-2xl">{t.title}</p>
            <p className="mt-1 text-xs text-ink-muted">{t.subtitle}</p>
          </div>

          {orders.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <ReceiptText aria-hidden size={44} className="text-ink-muted/50" />
              <p className="text-sm text-ink-muted">{t.empty}</p>
              <button
                type="button"
                onClick={() => router.push('/')}
                className="h-10 rounded-2xl border border-line bg-card px-5 text-sm font-bold text-ink"
              >
                {t.emptyCta}
              </button>
            </div>
          ) : (
            <>
              {active.length > 0 && (
                <section className="mt-1">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                    <span aria-hidden className="relative flex size-2">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                      <span className="relative inline-flex size-2 rounded-full bg-success" />
                    </span>
                    {t.activeTitle}
                  </h2>
                  <div className="flex flex-col gap-4">
                    {active.map((order) => (
                      <OrderTracker key={order.id} order={order} />
                    ))}
                  </div>
                </section>
              )}

              {history.length > 0 && (
                <section className="mt-8">
                  <h2 className="mb-3 flex items-baseline gap-2 text-sm font-bold text-ink">
                    <span aria-hidden className="text-[10px] tracking-widest text-brand">
                      {active.length > 0 ? '—' : ''}
                    </span>
                    {t.historyTitle}
                  </h2>
                  <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
                    {history.map((order) => (
                      <HistoryCard key={order.id} order={order} lang={lang} />
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/* ── History card (photo row + status chip + totals) ───────────────── */

function HistoryCard({ order, lang }: { order: OrderRecord; lang: Lang }) {
  const t = getOrdersStrings(lang);
  const ChannelIcon =
    order.channel === 'delivery' ? Bike : order.channel === 'pickup' ? ShoppingBag : Utensils;

  return (
    <li className="rounded-3xl border border-line bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <ReceiptText size={14} aria-hidden className="text-brand" />
          {t.orderNo} {order.id}
        </p>
        <span dir="ltr" className="text-[11px] text-ink-muted">
          {new Date(order.createdAtISO).toLocaleString(
            lang === 'fa' ? 'fa-IR' : 'en-US',
            { dateStyle: 'short', timeStyle: 'short' },
          )}
        </span>
      </div>

      {/* thumbnails */}
      {order.lines.some((line) => line.imageUrl !== undefined) && (
        <div className="mt-3 flex gap-2">
          {order.lines.slice(0, 5).map((line) =>
            line.imageUrl !== undefined ? (
              <span key={line.id} className="relative size-11 overflow-hidden rounded-xl border border-line">
                <Image
                  src={line.imageUrl ?? ''}
                  alt={t.thumbAlt(lang === 'fa' ? line.nameFa : line.nameEn)}
                  fill
                  sizes="44px"
                  className="object-cover"
                />
              </span>
            ) : null,
          )}
        </div>
      )}

      <ul className="mt-3 flex flex-col gap-1">
        {order.lines.map((line) => (
          <li key={line.id} className="flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate text-ink">
              {lang === 'fa' ? line.nameFa : line.nameEn}
              <span dir="ltr" className="text-ink-muted">
                {' '}×{formatNumber(line.quantity, 'en-US')}
              </span>
            </span>
            <span dir="ltr" className="shrink-0 text-ink-muted">
              {formatNumber(line.price * line.quantity, 'en-US')}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2">
        <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
          <ChannelIcon size={11} aria-hidden className="text-brand" />
          {order.channel !== undefined
            ? t.channelLabels[order.channel]
            : `${t.addressLabel}: ${order.address.label}`}
        </span>
        {order.tracking !== undefined && order.tracking.tableLabel !== undefined && (
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
            {order.tracking.tableLabel}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-ink-muted">{t.total}</span>
        <p className="flex items-baseline gap-1">
          <span dir="ltr" className="font-bold text-brand">
            {formatNumber(order.total, 'en-US')}
          </span>
          <span className="text-xs text-ink-muted">{t.currency}</span>
        </p>
      </div>

      {/* امتیاز به ارسال — سفارش‌های پیک‌دارِ تمام‌شده (درخواست مالک) */}
      {order.channel === 'delivery' && <DeliveryRating order={order} t={t} />}
    </li>
  );
}
