'use client';

import { useState } from 'react';
import { cx, dirOf, useLang } from '@ui';
import { TableBanner } from '@dinein';
import { getHomeStrings } from '../lib/i18n';
import type { MenuItemView } from '../data/menu';
import { HomeHeader } from './HomeHeader';
import { StatusBar } from './StatusBar';
import { LiveMusicBanner } from './LiveMusicBanner';
import { MenuList } from './MenuList';
import { SiteFooter } from './SiteFooter';
import { RadialDock } from './RadialDock';
import { ProductSheet } from './ProductSheet';
import styles from './home.module.css';

/**
 * Client root of the home scene: living sky behind everything, header on
 * top, service bar + live-music promo, content and glass footer in the
 * flow, radial dock floating bottom, product sheet as the topmost layer.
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
        <TableBanner />

        <main className="mx-auto w-full max-w-md px-4 pb-8">
          <div className="py-6 text-center">
            <p className="text-lg font-bold text-ink">{t.shopName}</p>
            <p className="mt-1 text-xs text-ink-muted">{t.tagline}</p>
            <span aria-hidden className="mx-auto mt-3 block h-px w-16 bg-brand/60" />
          </div>

          <StatusBar />
          <LiveMusicBanner />
          <MenuList t={t} lang={lang} onSelect={setSelected} />
        </main>

        <SiteFooter t={t} />
      </div>

      <RadialDock />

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
