'use client';

import Link from 'next/link';
import { LanguageToggle, useLang } from '@ui';
import styles from './not-found.module.css';

/**
 * App-level 404, drawn as a lost-at-sea glass card. Lives outside every
 * feature module, so its two string sets stay inline here — a module-level
 * i18n.ts would be overkill for a single route. Client component on
 * purpose: the lang store is client-side (useSyncExternalStore) and the
 * copy must follow the toggle live. Title intentionally stays the layout
 * default — client route files cannot export metadata.
 */
const STRINGS = {
  fa: {
    title: 'این صفحه در دریا گم شد',
    message: 'موج بردش جای دیگر؛ برگردیم به ویترین؟',
    cta: 'بازگشت به ویترین',
  },
  en: {
    title: 'This page drifted out to sea',
    message: 'The waves carried it away. Shall we head back?',
    cta: 'Back to the menu',
  },
} as const;

export default function NotFoundPage() {
  const { lang } = useLang();
  const t = lang === 'en' ? STRINGS.en : STRINGS.fa;

  return (
    <main className={styles.page}>
      <div className={styles.toggleWrap}>
        <LanguageToggle />
      </div>
      <div className={styles.card}>
        <p className={styles.code} aria-hidden="true">
          404
        </p>
        <h1 className={styles.title} dir="auto">
          {t.title}
        </h1>
        <p className={styles.message} dir="auto">
          {t.message}
        </p>
        <Link href="/" className={styles.cta} dir="auto">
          {t.cta}
        </Link>
      </div>
    </main>
  );
}
