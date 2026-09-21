import { formatNumber, type Lang } from '@ui';
import { CakeSlice, Clock, CupSoda, Info, Plus, Soup, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import { addItem } from '@cart';
import type { MenuItemView, CategoryId } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import styles from './home.module.css';

export const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  starter: Soup,
  main: UtensilsCrossed,
  dessert: CakeSlice,
  drink: CupSoda,
};

interface CardProps {
  item: MenuItemView;
  t: HomeStrings;
  lang: Lang;
  onOpen: () => void;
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

/** Ad-style spotlight banner — the visual layer is image-ready for v2. */
export function FeaturedBanner({ item, t, lang, onOpen }: CardProps) {
  const Icon = CATEGORY_ICONS[item.category];
  const name = lang === 'fa' ? lang === 'fa' ? item.nameFa : item.nameEn : lang === 'fa' ? item.nameFa : item.nameEnEn;

  return (
    <article className="relative flex h-40 flex-col justify-between overflow-hidden rounded-3xl border border-line bg-card p-4 shadow-sm">
      <div aria-hidden className={styles.adScene} />
      <Icon aria-hidden size={110} strokeWidth={0.8} className="absolute -bottom-5 -end-2 text-brand/15" />

      <div className="relative flex items-start justify-between">
        <span className="flex items-center gap-1 rounded-full border border-line bg-card/70 px-2.5 py-1 text-[11px] text-ink-muted backdrop-blur-sm">
          <Clock size={12} aria-hidden />
          <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
          <span>{t.minutesShort}</span>
        </span>
        <button
          type="button"
          aria-label={`${t.details} — ${name}`}
          className="grid size-8 place-items-center rounded-full border border-line bg-card/70 text-ink backdrop-blur-sm transition-transform active:scale-90"
          onClick={onOpen}
        >
          <Info size={14} aria-hidden />
        </button>
      </div>

      <div className="relative flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold text-ink">{name}</h3>
          <Price item={item} t={t} />
        </div>
        <button
          type="button"
          aria-label={`${t.addToCartLabel} — ${name}`}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-contrast shadow-md transition-transform active:scale-90"
          onClick={() => addItem({ id: item.id, nameFa: lang === 'fa' ? item.nameFa : item.nameEn, nameEn: lang === 'fa' ? item.nameFa : item.nameEnEn, price: item.price })}
        >
          <Plus size={18} aria-hidden />
        </button>
      </div>
    </article>
  );
}

/** Compact carousel card — tapping the visual well opens the detail sheet. */
export function ProductCard({ item, t, lang, onOpen }: CardProps) {
  const Icon = CATEGORY_ICONS[item.category];
  const name = lang === 'fa' ? lang === 'fa' ? item.nameFa : item.nameEn : lang === 'fa' ? item.nameFa : item.nameEnEn;

  return (
    <article className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-card p-3 shadow-sm">
      <button
        type="button"
        aria-label={`${t.details} — ${name}`}
        className="flex h-14 items-center justify-center rounded-xl bg-brand-soft text-brand transition-transform active:scale-95"
        onClick={onOpen}
      >
        <Icon size={22} strokeWidth={1.5} aria-hidden />
      </button>
      <h3 className="truncate text-sm font-medium text-ink">{name}</h3>
      <p className="flex items-center gap-1 text-[11px] text-ink-muted">
        <Clock size={12} aria-hidden />
        <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
        <span>{t.minutesShort}</span>
      </p>
      <div className="mt-auto flex items-end justify-between">
        <Price item={item} t={t} />
        <button
          type="button"
          aria-label={`${t.addToCartLabel} — ${name}`}
          className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
          onClick={() => addItem({ id: item.id, nameFa: lang === 'fa' ? item.nameFa : item.nameEn, nameEn: lang === 'fa' ? item.nameFa : item.nameEnEn, price: item.price })}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </article>
  );
}
