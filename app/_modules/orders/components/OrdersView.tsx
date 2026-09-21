'use client';

import { useRouter } from 'next/navigation';
import { Home as HomeIcon, MapPin, ReceiptText } from 'lucide-react';
import { formatNumber, LanguageToggle, useLang } from '@ui';
import { useOrders } from '../hooks/useOrders';
import { getOrdersStrings } from '../lib/i18n';

/** Order history — persisted locally, bilingual, direction-aware.
 *  Mobile: single column. Desktop (≥1024px): two-column card grid. */
export function OrdersView() {
  const { lang, dir } = useLang();
  const t = getOrdersStrings(lang);
  const router = useRouter();
  const { orders } = useOrders();

  return (
    <div dir={dir} className="relative min-h-dvh overflow-x-clip bg-surface text-ink">
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#e8f6ff] via-white to-white" />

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
            <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
              {orders.map((order) => (
                <li key={order.id} className="rounded-3xl border border-line bg-card p-4 shadow-sm">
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

                  <p className="mt-2 text-xs text-ink-muted">
                    {formatNumber(
                      order.lines.reduce((sum, line) => sum + line.quantity, 0),
                      'en-US',
                    )}{' '}
                    {t.itemsCount}
                  </p>

                  <ul className="mt-2 flex flex-col gap-1">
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

                  <p className="mt-2 flex items-start gap-1.5 border-t border-line pt-2 text-[11px] text-ink-muted">
                    <MapPin size={12} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                    {t.addressLabel}: {order.address.label}
                  </p>

                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs text-ink-muted">{t.total}</span>
                    <p className="flex items-baseline gap-1">
                      <span dir="ltr" className="font-bold text-brand">
                        {formatNumber(order.total, 'en-US')}
                      </span>
                      <span className="text-xs text-ink-muted">{t.currency}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </main>
      </div>
    </div>
  );
}
