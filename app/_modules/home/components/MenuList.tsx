import type { Lang } from '@ui';
import { CATEGORIES, MENU_ITEMS } from '../data/menu';
import type { HomeStrings } from '../lib/i18n';
import { ProductCard } from './ProductCard';

interface MenuListProps {
  t: HomeStrings;
  lang: Lang;
}

export function MenuList({ t, lang }: MenuListProps) {
  return (
    <div>
      {CATEGORIES.map((category, index) => {
        const items = MENU_ITEMS.filter((item) => item.category === category.id);
        if (items.length === 0) return null;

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
            <ul className="grid grid-cols-2 gap-3">
              {items.map((item) => (
                <li key={item.id} className={item.featured === true ? 'col-span-2' : undefined}>
                  <ProductCard item={item} t={t} lang={lang} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
