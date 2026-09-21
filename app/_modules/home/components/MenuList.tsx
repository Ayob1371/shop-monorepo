'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cx, type Lang } from '@ui';
import { CATEGORIES, MENU_ITEMS, type CategoryId, type MenuItemView } from '../data/menu';
import { toggleFavorite, useFavorites } from '../hooks/useFavorites';
import type { HomeStrings } from '../lib/i18n';
import { FeaturedBanner, ProductCard } from './ProductCard';
import styles from './home.module.css';

type Filter = 'all' | 'favorites' | CategoryId;

interface MenuListProps {
  t: HomeStrings;
  lang: Lang;
  onSelect: (item: MenuItemView) => void;
}

/** Menu with live search + favorites filter. Sections: one ad banner
 *  on top, the rest in a swipeable row (mobile) / grid (desktop). */
export function MenuList({ t, lang, onSelect }: MenuListProps) {
  const { favoriteIds, isFavorite } = useFavorites();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      if (filter === 'favorites' && !favoriteIds.includes(item.id)) return false;
      if (filter !== 'all' && filter !== 'favorites' && item.category !== filter) return false;
      if (q === '') return true;
      return (
        item.nameFa.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q)
      );
    });
  }, [query, filter, favoriteIds]);

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t.filterAll },
    { key: 'favorites', label: `⭐ ${t.filterFavorites}` },
    ...CATEGORIES.map((c) => ({ key: c.id as Filter, label: lang === 'fa' ? c.fa : c.en })),
  ];

  return (
    <div>
      {/* Live search */}
      <div className="relative">
        <Search
          size={16}
          aria-hidden
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-muted"
          style={{ insetInlineStart: 14 }}
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className="h-11 w-full rounded-2xl border border-line bg-card ps-10 pe-3 text-sm text-ink shadow-sm placeholder:text-ink-muted/60 focus:outline-2 focus:outline-brand"
        />
      </div>

      {/* Filter chips — horizontal scroll on mobile, wrap on desktop */}
      <div className={cx('mt-3 flex gap-2 overflow-x-auto pb-1', styles.noScrollbar, 'lg:flex-wrap lg:overflow-visible')}>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            aria-pressed={filter === chip.key}
            onClick={() => setFilter(chip.key)}
            className={cx(
              'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-transform active:scale-95',
              filter === chip.key
                ? 'border-brand bg-brand text-brand-contrast'
                : 'border-line bg-card text-ink-muted',
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {visibleItems.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">{t.searchEmpty}</p>
      ) : (
        CATEGORIES.map((category, index) => {
          const items = visibleItems.filter((item) => item.category === category.id);
          if (items.length === 0) return null;

          const [banner, ...rest] = items;

          return (
            <section key={category.id} className="mt-6">
              <h2 className="mb-3 flex items-baseline gap-2">
                <span aria-hidden className="text-[10px] font-bold tracking-widest text-brand">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="text-sm font-semibold text-ink">
                  {lang === 'fa' ? category.fa : category.en}
                </span>
              </h2>

              <FeaturedBanner
                item={banner}
                t={t}
                lang={lang}
                isFavorite={isFavorite(banner.id)}
                onToggleFavorite={() => toggleFavorite(banner.id)}
                onOpen={() => onSelect(banner)}
              />

              {rest.length > 0 && (
                <ul
                  className={cx(
                    '-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1',
                    'lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-0',
                    styles.noScrollbar,
                  )}
                >
                  {rest.map((item) => (
                    <li key={item.id} className="w-40 shrink-0 snap-start lg:w-auto">
                      <ProductCard
                        item={item}
                        t={t}
                        lang={lang}
                        isFavorite={isFavorite(item.id)}
                        onToggleFavorite={() => toggleFavorite(item.id)}
                        onOpen={() => onSelect(item)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
