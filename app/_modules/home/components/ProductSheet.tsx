'use client';

import { useEffect, useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';
import { cx, formatNumber, type Lang } from '@ui';
import { addItem } from '@cart';
import { CATEGORY_ICONS } from './ProductCard';
import type { MenuItemView } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import styles from './home.module.css';

interface ProductSheetProps {
  item: MenuItemView;
  t: HomeStrings;
  lang: Lang;
  onClose: () => void;
}

/** Glass bottom sheet: product spotlight, quantity stepper, live total. */
export function ProductSheet({ item, t, lang, onClose }: ProductSheetProps) {
  const [quantity, setQuantity] = useState(1);
  const Icon = CATEGORY_ICONS[item.category];
  const name = lang === 'fa' ? lang === 'fa' ? item.nameFa : item.nameEn : lang === 'fa' ? item.nameFa : item.nameEnEn;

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
    <div className="fixed inset-0 z-50 flex items-end justify-center">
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
          'relative w-full max-w-md rounded-t-3xl border-t border-line bg-card/95 p-5 pb-8 backdrop-blur-xl',
          styles.sheetIn,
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

        <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-2xl">
          <div aria-hidden className={styles.adScene} />
          <Icon aria-hidden size={72} strokeWidth={1} className="relative text-brand" />
        </div>

        <h3 className="mt-4 text-lg font-bold text-ink">{name}</h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
          <Clock size={12} aria-hidden />
          <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
          <span>{t.minutesShort}</span>
        </p>

        <div className="mt-3 flex items-baseline gap-2">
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
            addItem({ id: item.id, nameFa: lang === 'fa' ? item.nameFa : item.nameEn, nameEn: lang === 'fa' ? item.nameFa : item.nameEnEn, price: item.price }, quantity);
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
  );
}
