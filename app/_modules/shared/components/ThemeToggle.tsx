'use client';

import { useEffect } from 'react';
import { Flower2, Waves } from 'lucide-react';
import { cx, useLang } from '../lib';
import { hydrateTheme, toggleTheme, useTheme, type ThemeId } from '../lib/theme';
import styles from './ThemeToggle.module.css';

const ARIA_LABELS: Record<ThemeId, Record<string, string>> = {
  sea: {
    fa: 'تغییر تم به باغ ایرانی',
    en: 'Switch theme to Persian Garden',
  },
  bagh: {
    fa: 'تغییر تم به نسیم ساحلی',
    en: 'Switch theme to Sea Breeze',
  },
};

/**
 * Pill switch between the two platform themes (sea ↔ bagh).
 * The knob always wears the gradient of the theme you would switch TO;
 * track glyphs mark both sides. Hydrates a stored choice on first mount.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme } = useTheme();
  const { lang } = useLang();

  useEffect(() => {
    hydrateTheme();
  }, []);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === 'bagh'}
      aria-label={ARIA_LABELS[theme][lang]}
      className={cx(styles.switch, className)}
      onClick={toggleTheme}
    >
      <span aria-hidden className={styles.trackIcon} data-side="sea" data-active={theme === 'bagh'}>
        <Waves size={12} strokeWidth={2.2} />
      </span>
      <span aria-hidden className={styles.knob} data-theme={theme} />
      <span aria-hidden className={styles.trackIcon} data-side="bagh" data-active={theme === 'sea'}>
        <Flower2 size={12} strokeWidth={2.2} />
      </span>
    </button>
  );
}
