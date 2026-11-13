'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cx, type Lang } from '@ui';
import { CATEGORIES, type CategoryId, type MenuItemView } from '../data/menu';
import { useMenuItems } from '../data/useMenuItems';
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

/**
 * Menu with live search + favorites filter.
 * Category rail: horizontal, snap-scrolled, with edge fades and an
 * auto-centered active chip — one row on EVERY breakpoint. Item rows
 * stay swipeable horizontally on mobile and become carousels on
 * desktop too (the owner's ask: sub-menus scroll left/right).
 */
export function MenuList({ t, lang, onSelect }: MenuListProps) {
  const { favoriteIds, isFavorite } = useFavorites();
  const menuItems = useMenuItems();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const railRef = useRef<HTMLDivElement>(null);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (filter === 'favorites' && !favoriteIds.includes(item.id)) return false;
      if (filter !== 'all' && filter !== 'favorites' && item.category !== filter) return false;
      if (q === '') return true;
      return (
        item.nameFa.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q)
      );
    });
  }, [query, filter, favoriteIds]);

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: t.filterAll, count: menuItems.length },
    { key: 'favorites', label: t.filterFavorites, count: favoriteIds.length },
    ...CATEGORIES.map((c) => ({
      key: c.id as Filter,
      label: lang === 'fa' ? c.fa : c.en,
      count: menuItems.filter((i) => i.category === c.id).length,
    })),
  ];

  // Keep the active chip visible — centers itself in the rail.
  useEffect(() => {
    const rail = railRef.current;
    if (rail === null) return;
    const active = rail.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    active?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [filter]);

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

      {/* Category rail — always horizontal, snap + soft edge fades */}
      <div className={cx('railMask relative mt-3')}>
        <div
          ref={railRef}
          className={cx(
            'flex gap-2 overflow-x-auto pb-1.5 [scroll-padding-inline:25%]',
            styles.noScrollbar,
          )}
          style={{ scrollSnapType: 'x proximity' }}
        >
          {chips.map((chip) => {
            const active = filter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.key)}
                className={cx(
                  'flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-all active:scale-95',
                  active
                    ? 'border-brand bg-brand text-brand-contrast shadow-md'
                    : 'border-line bg-card text-ink-muted hover:border-brand/40 hover:text-ink',
                )}
                style={{ scrollSnapAlign: 'center' }}
              >
                <span>{chip.label}</span>
                <span
                  className={cx(
                    'grid min-w-4.5 place-items-center rounded-full px-1 text-[10px] font-bold leading-4',
                    active ? 'bg-white/25 text-brand-contrast' : 'bg-brand-soft text-brand',
                  )}
                  dir="ltr"
                >
                  {chip.count > 0 ? chip.count : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">{t.searchEmpty}</p>
      ) : (
        CATEGORIES.map((category, index) => {
          const items = visibleItems.filter((item) => item.category === category.id);
          if (items.length === 0) return null;

          const [banner, ...rest] = items;

          return (
            <section key={category.id} className="mt-7">
              <h2 className="mb-3 flex items-baseline gap-2">
                <span aria-hidden className="text-[10px] font-bold tracking-widest text-brand">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="text-sm font-semibold text-ink">
                  {lang === 'fa' ? category.fa : category.en}
                </span>
                <span aria-hidden className="ms-2 h-px flex-1 bg-line" />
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
                    '-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1.5 lg:mx-0 lg:px-0',
                    styles.noScrollbar,
                  )}
                  style={{ scrollPaddingInline: '1rem' }}
                >
                  {rest.map((item) => (
                    <li key={item.id} className="w-44 shrink-0 snap-start sm:w-52">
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
