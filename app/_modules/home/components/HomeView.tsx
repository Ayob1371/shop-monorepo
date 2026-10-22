'use client';

import { useState } from 'react';
import { cx, dirOf, SiteNav, useLang } from '@ui';
import { TableBanner } from '@dinein';
import { getHomeStrings } from '../lib/i18n';
import type { MenuItemView } from '../data/menu';
import { HomeHeader } from './HomeHeader';
import { StatusBar } from './StatusBar';
import { LiveMusicBanner } from './LiveMusicBanner';
import { CourtyardBanner } from './CourtyardBanner';
import { MenuList } from './MenuList';
import { SiteFooter } from './SiteFooter';
import { RadialDock } from './RadialDock';
import { ProductSheet } from './ProductSheet';
import styles from './home.module.css';

/**
 * Client root of the home scene. Mobile-first single column; at ≥1024px
 * the same content re-flows into a two-column grid (menu + sticky rail)
 * purely via CSS — one source, two presentations, never a separate site.
 */
export function HomeView() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const [selected, setSelected] = useState<MenuItemView | null>(null);

  return (
    <div id="top" dir={dirOf(lang)} className={cx(
      'relative min-h-dvh overflow-x-clip bg-surface text-ink',
      selected !== null && styles.modalsOpen,
    )}>
      <div aria-hidden className={styles.sky}>
        <span className={cx(styles.blob, styles.blobA)} />
        <span className={cx(styles.blob, styles.blobB)} />
        <span className={cx(styles.blob, styles.blobC)} />
      </div>

      <div className="relative z-10">
        <HomeHeader />
        {/* Quick links strip — every public surface one tap away. */}
        <SiteNav sticky={false} />
        <TableBanner />

        <div className={cx('mx-auto w-full max-w-md px-4 lg:max-w-5xl', styles.contentPad ?? '')}>
          {/* Brand heading — centered on mobile, left-aligned row on desktop */}
          <div className="py-6 text-center lg:text-start">
            <p className="text-lg font-bold text-ink lg:text-2xl">{t.shopName}</p>
            <p className="mt-1 text-xs text-ink-muted lg:text-sm">{t.tagline}</p>
            <span aria-hidden className="mx-auto mt-3 block h-px w-16 bg-brand/60 lg:mx-0" />
          </div>

          <StatusBar />

          {/* Mobile: rail pieces inline in flow. Desktop: two-column grid. */}
          <div className={cx('mt-4', styles.grid)}>
            <div className="min-w-0">
              <MenuList t={t} lang={lang} onSelect={setSelected} />
              {/* Courtyard ambience — inline above the footer on mobile. */}
              <div className="mt-7 lg:hidden">
                <CourtyardBanner />
              </div>
            </div>

            <aside className={cx('contents lg:flex lg:flex-col', styles.rail)}>
              <LiveMusicBanner />
              <div className="hidden lg:block">
                <CourtyardBanner />
              </div>
            </aside>
          </div>
        </div>

        <SiteFooter t={t} />

        <RadialDock />
      </div>

      {selected !== null && (
        <ProductSheet
          item={selected}
          t={t}
          lang={lang}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
