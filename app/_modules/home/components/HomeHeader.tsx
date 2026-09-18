'use client';

import { formatNumber, LanguageToggle, useLang } from '@ui';
import { ShoppingBag } from 'lucide-react';
import { useCartCount } from '../hooks/useCartCount';
import { getHomeStrings } from '../lib/i18n';
import styles from './home.module.css';

export function HomeHeader() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const count = useCartCount();

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur-md">
      <p className="text-sm font-bold text-ink">{t.shopName}</p>

      {/* The shared glass toggle — lives in the header flow, never overlaps. */}
      <LanguageToggle />

      <div className="relative">
        <ShoppingBag size={20} aria-hidden className="text-ink" />
        {count > 0 && (
          <span
            /* key-remount restarts the pop animation on EVERY add. */
            key={count}
            className={`${styles.cartPop} absolute -end-2 -top-2 grid size-5 place-items-center rounded-full bg-brand text-[10px] font-bold text-brand-contrast`}
          >
            {formatNumber(count, 'en-US')}
          </span>
        )}
      </div>
    </header>
  );
}
