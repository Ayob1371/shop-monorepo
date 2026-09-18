'use client';

import { dirOf, useLang } from '@ui';
import { getHomeStrings } from '../lib/i18n';
import { HomeHeader } from './HomeHeader';
import { StatusBar } from './StatusBar';
import { MenuList } from './MenuList';
import { SiteFooter } from './SiteFooter';

/**
 * Client root of the home scene: language/dir live here, the clock and the
 * cart are client by nature. Route-level RSC stays thin in app/page.tsx.
 */
export function HomeView() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);

  return (
    <div dir={dirOf(lang)} className="min-h-dvh bg-surface text-ink">
      <HomeHeader />

      <main className="mx-auto w-full max-w-md px-4 pb-6">
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-ink">{t.shopName}</p>
          <p className="mt-1 text-xs text-ink-muted">{t.tagline}</p>
          <span aria-hidden className="mx-auto mt-3 block h-px w-16 bg-brand/60" />
        </div>

        <StatusBar />
        <MenuList t={t} lang={lang} />
      </main>

      <SiteFooter t={t} />
    </div>
  );
}
