'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';
import { cx, formatNumber, type Lang } from '@ui';
import { addItem } from '@cart';
import { TAG_ICONS } from './ProductCard';
import type { MenuItemView } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import styles from './home.module.css';

interface ProductSheetProps {
  item: MenuItemView;
  t: HomeStrings;
  lang: Lang;
  onClose: () => void;
}

/** Glass bottom sheet: photo hero, story, tags, quantity stepper, live total. */
export function ProductSheet({ item, t, lang, onClose }: ProductSheetProps) {
  const [quantity, setQuantity] = useState(1);
  const name = lang === 'fa' ? item.nameFa : item.nameEn;
  const description = lang === 'fa' ? item.descFa : item.descEn;
  const hasPhoto = item.imageUrl !== undefined;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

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
        aria-label={name}
        className={cx(
          'relative w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t border-line bg-card/95 pb-8 backdrop-blur-xl',
          styles.sheetIn,
        )}
      >
        {/* Photo hero — bleeds under the glass, close button floats above */}
        <div className="relative h-44 w-full overflow-hidden sm:rounded-t-3xl">
          {hasPhoto ? (
            <Image
              src={item.imageUrl ?? ''}
              alt={name}
              fill
              sizes="(max-width: 640px) 100vw, 448px"
              className="object-cover"
              priority
            />
          ) : (
            <div aria-hidden className={cx('absolute inset-0', styles.adScene)} />
          )}
          {hasPhoto && (
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
          )}
          <button
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className="absolute end-4 top-4 grid size-8 place-items-center rounded-full border border-line bg-card/85 text-ink backdrop-blur-sm transition-transform active:scale-90"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="p-5">
          <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line sm:hidden" />

          {item.tags !== undefined && item.tags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {item.tags.map((tag) => {
                const Icon = TAG_ICONS[tag];
                return (
                  <span
                    key={tag}
                    className="flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-bold text-brand"
                  >
                    <Icon size={11} aria-hidden />
                    {t.tagLabels[tag]}
                  </span>
                );
              })}
            </div>
          )}

          <h3 className="text-xl font-bold text-ink">{name}</h3>

          {description !== undefined && (
            <p className="mt-2 text-xs leading-5 text-ink-muted">{description}</p>
          )}

          <div className="mt-3 flex items-center gap-3">
            <p className="flex items-center gap-1 text-xs text-ink-muted">
              <Clock size={12} aria-hidden />
              <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
              <span>{t.minutesShort}</span>
            </p>
            <span aria-hidden className="h-3.5 w-px bg-line" />
            <div className="flex items-baseline gap-2">
              {item.msrp !== undefined && item.msrp > item.price && (
                <s className="text-xs text-ink-muted">
                  <span dir="ltr">{formatNumber(item.msrp, 'en-US')}</span>
                </s>
              )}
              <p className="flex items-baseline gap-1 text-sm text-ink">
                <span>{t.currency}</span>
                <span dir="ltr" className="font-bold text-brand">
                  {formatNumber(item.price, 'en-US')}
                </span>
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-2xl border border-line bg-surface px-3 py-2">
            <span className="text-xs text-ink-muted">{t.sheet.quantity}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={`− ${t.sheet.quantity}`}
                disabled={quantity === 1}
                onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                className="grid size-8 place-items-center rounded-full border border-line bg-card text-ink transition-transform active:scale-90 disabled:opacity-40"
              >
                <Minus size={14} aria-hidden />
              </button>
              <span dir="ltr" className="w-6 text-center text-sm font-bold text-ink">
                {formatNumber(quantity, 'en-US')}
              </span>
              <button
                type="button"
                aria-label={`+ ${t.sheet.quantity}`}
                onClick={() => setQuantity((value) => value + 1)}
                className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
              >
                <Plus size={14} aria-hidden />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98]"
            onClick={() => {
              addItem({ id: item.id, nameFa: item.nameFa, nameEn: item.nameEn, price: item.price }, quantity);
              onClose();
            }}
          >
            <span>{t.addToCartLabel}</span>
            <span aria-hidden>·</span>
            <span className="font-normal opacity-90">{t.sheet.total}:</span>
            <span dir="ltr">{formatNumber(item.price * quantity, 'en-US')}</span>
            <span className="text-xs font-normal opacity-90">{t.currency}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
