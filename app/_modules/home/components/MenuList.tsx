import { cx, type Lang } from '@ui';
import { CATEGORIES, MENU_ITEMS } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import { FeaturedBanner, ProductCard } from './ProductCard';
import styles from './home.module.css';

interface MenuListProps {
  t: HomeStrings;
  lang: Lang;
  onSelect: (item: (typeof MENU_ITEMS)[number]) => void;
}

/** Per section: one ad-style banner on top, the rest in a swipeable row. */
export function MenuList({ t, lang, onSelect }: MenuListProps) {
  return (
    <div>
      {CATEGORIES.map((category, index) => {
        const items = MENU_ITEMS.filter((item) => item.category === category.id);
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
              onOpen={() => onSelect(banner)}
            />

            {rest.length > 0 && (
              <ul
                className={cx(
                  '-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1',
                  styles.noScrollbar,
                )}
              >
                {rest.map((item) => (
                  <li key={item.id} className="w-40 shrink-0 snap-start">
                    <ProductCard
                      item={item}
                      t={t}
                      lang={lang}
                      onOpen={() => onSelect(item)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
