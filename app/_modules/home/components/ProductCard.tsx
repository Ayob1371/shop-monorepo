'use client';

import Image from 'next/image';
import { cx, formatNumber, type Lang } from '@ui';
import {
  CakeSlice,
  Clock,
  CupSoda,
  Fish,
  Flame,
  Heart,
  Info,
  Leaf,
  Plus,
  Soup,
  Sparkles,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { addItem } from '@cart';
import type { MenuItemTag } from '@contracts';
import type { MenuItemView, CategoryId } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import styles from './home.module.css';

export const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  starter: Soup,
  main: UtensilsCrossed,
  dessert: CakeSlice,
  drink: CupSoda,
};

export const TAG_ICONS: Record<MenuItemTag, LucideIcon> = {
  spicy: Flame,
  vegan: Leaf,
  popular: Star,
  new: Sparkles,
  seafood: Fish,
};

const TAG_TEXT: Record<MenuItemTag, string> = {
  spicy: 'text-danger',
  vegan: 'text-success',
  popular: 'text-warning',
  new: 'text-brand',
  seafood: 'text-accent',
};

interface CardProps {
  item: MenuItemView;
  t: HomeStrings;
  lang: Lang;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onOpen: () => void;
}

function HeartButton({
  isFavorite,
  label,
  onToggle,
}: {
  isFavorite: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isFavorite}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className="grid size-8 place-items-center rounded-full border border-line bg-card/80 backdrop-blur-sm transition-transform active:scale-90"
    >
      <Heart
        size={15}
        aria-hidden
        className={cx(
          'transition-colors',
          isFavorite ? 'fill-brand text-brand' : 'text-ink-muted',
        )}
      />
    </button>
  );
}

/** Tag pill(s) over a photo — max 2, glassy, direction-safe. */
function TagPills({ item, t }: { item: MenuItemView; t: HomeStrings }) {
  const tags = (item.tags ?? []).slice(0, 2);
  if (tags.length === 0) return null;
  return (
    <div className="absolute start-2 top-2 flex flex-col gap-1">
      {tags.map((tag) => {
        const Icon = TAG_ICONS[tag];
        return (
          <span
            key={tag}
            className="flex w-fit items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-ink shadow-sm backdrop-blur-sm"
          >
            <Icon size={10} aria-hidden className={TAG_TEXT[tag]} />
            {t.tagLabels[tag]}
          </span>
        );
      })}
    </div>
  );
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

/** Light price variant for photo backdrops — white, always readable. */
function PriceOnPhoto({ item, t }: { item: MenuItemView; t: HomeStrings }) {
  return (
    <div className="flex flex-col">
      {item.msrp !== undefined && item.msrp > item.price && (
        <s aria-hidden className="text-[10px] text-white/70">
          <span dir="ltr">{formatNumber(item.msrp, 'en-US')}</span>
        </s>
      )}
      <p className="flex items-baseline gap-1 text-xs font-normal text-white/85">
        <span>{t.currency}</span>
        <span dir="ltr" className="font-semibold text-white">
          {formatNumber(item.price, 'en-US')}
        </span>
      </p>
    </div>
  );
}

/** Photo backdrop with graceful icon fallback when imageUrl is absent. */
function PhotoWell({
  item,
  name,
  className,
  iconSize,
}: {
  item: MenuItemView;
  name: string;
  className?: string;
  iconSize?: number;
}) {
  const Icon = CATEGORY_ICONS[item.category];
  if (item.imageUrl !== undefined) {
    return (
      <Image
        src={item.imageUrl}
        alt={name}
        fill
        priority
        sizes="(max-width: 640px) 100vw, 620px"
        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
      />
    );
  }
  return (
    <div aria-hidden className={cx('absolute inset-0', styles.adScene)}>
      <Icon
        size={iconSize ?? 40}
        strokeWidth={1.2}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-brand/60"
      />
    </div>
  );
}

/** Ad-style spotlight banner — full-bleed photo, glass chips on top. */
export function FeaturedBanner({ item, t, lang, isFavorite, onToggleFavorite, onOpen }: CardProps) {
  const name = lang === 'fa' ? item.nameFa : item.nameEn;

  return (
    <article
      className="group relative flex h-48 flex-col justify-between overflow-hidden rounded-3xl border border-line shadow-sm transition-shadow hover:shadow-lg"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label={`${t.details} — ${name}`}
    >
      <PhotoWell item={item} name={name} iconSize={110} />
      {item.imageUrl !== undefined && (
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent"
        />
      )}

      <div className="relative flex items-start justify-between p-4 pb-0">
        <span className="flex items-center gap-1 rounded-full border border-line bg-card/70 px-2.5 py-1 text-[11px] text-ink-muted backdrop-blur-sm">
          <Clock size={12} aria-hidden />
          <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
          <span>{t.minutesShort}</span>
        </span>
        <div className="flex items-center gap-2">
          <HeartButton
            isFavorite={isFavorite}
            label={`${t.favorite} — ${name}`}
            onToggle={onToggleFavorite}
          />
          <button
            type="button"
            aria-label={`${t.details} — ${name}`}
            className="grid size-8 place-items-center rounded-full border border-line bg-card/70 text-ink backdrop-blur-sm transition-transform active:scale-90"
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
          >
            <Info size={14} aria-hidden />
          </button>
        </div>
      </div>

      <div className="relative flex items-end justify-between gap-2 p-4">
        <div className="min-w-0">
          {item.tags !== undefined && item.tags.length > 0 && (
            <div className="mb-1.5 flex gap-1.5">
              {item.tags.slice(0, 2).map((tag) => {
                const Icon = TAG_ICONS[tag];
                return (
                  <span
                    key={tag}
                    className="flex w-fit items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-ink backdrop-blur-sm"
                  >
                    <Icon size={10} aria-hidden className={TAG_TEXT[tag]} />
                    {t.tagLabels[tag]}
                  </span>
                );
              })}
            </div>
          )}
          <h3
            className={cx(
              'truncate text-lg font-bold drop-shadow-sm',
              item.imageUrl !== undefined ? 'text-white' : 'text-ink',
            )}
          >
            {name}
          </h3>
          {item.imageUrl !== undefined ? (
            <PriceOnPhoto item={item} t={t} />
          ) : (
            <Price item={item} t={t} />
          )}
        </div>
        <button
          type="button"
          aria-label={`${t.addToCartLabel} — ${name}`}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-contrast shadow-md transition-transform active:scale-90"
          onClick={(event) => {
            event.stopPropagation();
            addItem({ id: item.id, nameFa: item.nameFa, nameEn: item.nameEn, price: item.price, imageUrl: item.imageUrl, prepMinutes: item.prepMinutes });
          }}
        >
          <Plus size={18} aria-hidden />
        </button>
      </div>
    </article>
  );
}

/** Compact carousel card — photo on top, actions below. */
export function ProductCard({ item, t, lang, isFavorite, onToggleFavorite, onOpen }: CardProps) {
  const name = lang === 'fa' ? item.nameFa : item.nameEn;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition-shadow hover:shadow-lg">
      <div className="relative h-28 shrink-0 cursor-pointer sm:h-32" onClick={onOpen}>
        <PhotoWell item={item} name={name} iconSize={36} />
        <TagPills item={item} t={t} />
        <span className="absolute -top-1.5 pe-0.5" style={{ insetInlineEnd: 4 }}>
          <HeartButton
            isFavorite={isFavorite}
            label={`${t.favorite} — ${name}`}
            onToggle={onToggleFavorite}
          />
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="truncate text-sm font-medium text-ink">{name}</h3>
        <p className="flex items-center gap-1 text-[11px] text-ink-muted">
          <Clock size={12} aria-hidden />
          <span dir="ltr">{formatNumber(item.prepMinutes, 'en-US')}</span>
          <span>{t.minutesShort}</span>
        </p>
        <div className="mt-auto flex items-end justify-between pt-1">
          <Price item={item} t={t} />
          <button
            type="button"
            aria-label={`${t.addToCartLabel} — ${name}`}
            className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90"
            onClick={() =>
              addItem({ id: item.id, nameFa: item.nameFa, nameEn: item.nameEn, price: item.price, imageUrl: item.imageUrl, prepMinutes: item.prepMinutes })
            }
          >
            <Plus size={16} aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
