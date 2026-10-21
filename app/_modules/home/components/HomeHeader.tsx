'use client';

import { useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { formatNumber, LanguageToggle, ThemeToggle, useLang } from '@ui';
import { CartDrawer, useCart } from '@cart';
import { DesktopNav } from './DesktopNav';
import { getHomeStrings } from '../lib/i18n';
import styles from './home.module.css';

/** Adaptive header — mobile: cart button; desktop: nav links between
 *  brand and cart. Structure identical, presentation via lg: classes. */
export function HomeHeader() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const { count } = useCart();
  const [cartOpen, setCartOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur-md lg:h-14 lg:px-8">
        <p className="text-sm font-bold text-ink">{t.shopName}</p>

        <div className="hidden lg:block">
          <DesktopNav />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggle />
            <LanguageToggle />
          </div>

          <button
            type="button"
            aria-label={`${t.cart} — ${formatNumber(count, 'en-US')}`}
            className="relative transition-transform active:scale-90"
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={20} aria-hidden className="text-ink" />
            {count > 0 && (
              <span
                key={count}
                className={`${styles.cartPop} absolute -end-2 -top-2 grid size-5 place-items-center rounded-full bg-brand text-[10px] font-bold text-brand-contrast`}
              >
                {formatNumber(count, 'en-US')}
              </span>
            )}
          </button>
        </div>
      </header>

      {cartOpen && <CartDrawer lang={lang} onClose={() => setCartOpen(false)} />}
    </>
  );
}
