import { formatNumber, type Lang } from '@ui';
import { CakeSlice, Clock, CupSoda, Plus, Soup, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import { addToCart } from '../hooks/useCartCount';
import type { MenuItemView, CategoryId } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';

const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  starter: Soup,
  main: UtensilsCrossed,
  dessert: CakeSlice,
  drink: CupSoda,
};

interface ProductCardProps {
  item: MenuItemView;
  t: HomeStrings;
  lang: Lang;
}

/** Price corner: small, normal weight, LTR digits with the currency word. */
function Price({ item, t }: { item: MenuItemView; t: HomeStrings }) {
  return (
    <div className="flex flex-col">
      {item.msrp !== undefined && item.msrp > item.price && (
        <s aria-hidden className="text-[10px] text-ink-muted">
          <span dir="ltr">{formatNumber(item.msrp, 'en-US')}</span>
        </s>
      )}
      <p className="flex items-baseline gap-1 text-xs font-normal text-ink-muted">
        <span>{t.currency}</span>
        <span dir="ltr" className="text-brand">
          {formatNumber(item.price, 'en-US')}
        </span>
      </p>
    </div>
  );
}

export function ProductCard({ item, t, lang }: ProductCardProps) {
  const Icon = CATEGORY_ICONS[item.category];
  const name = lang === 'fa' ? item.name : item.nameEn;
  const minutes = (
    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
      <Clock size={12} aria-hidden />
      <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
      <span>{t.minutesShort}</span>
    </p>
  );

  if (item.featured === true) {
    /* Asymmetric spotlight: full-width horizontal card. */
    return (
      <article className="flex items-stretch gap-3 rounded-2xl border border-line bg-card p-3 shadow-sm transition-transform active:scale-[0.98]">
        <div
          aria-hidden
          className="flex w-16 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"
        >
          <Icon size={26} strokeWidth={1.5} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-sm font-semibold text-ink">{name}</h3>
            {minutes}
          </div>
          <div className="flex items-end justify-between">
            <Price item={item} t={t} />
            <button
              type="button"
              aria-label={`${t.addToCartLabel} — ${name}`}
              className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
              onClick={addToCart}
            >
              <Plus size={16} aria-hidden />
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-3 shadow-sm transition-transform active:scale-[0.98]">
      <div
        aria-hidden
        className="flex h-14 items-center justify-center rounded-xl bg-brand-soft text-brand"
      >
        <Icon size={22} strokeWidth={1.5} />
      </div>
      <h3 className="truncate text-sm font-medium text-ink">{name}</h3>
      {minutes}
      <div className="flex items-end justify-between">
        <Price item={item} t={t} />
        <button
          type="button"
          aria-label={`${t.addToCartLabel} — ${name}`}
          className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
          onClick={addToCart}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </article>
  );
}
