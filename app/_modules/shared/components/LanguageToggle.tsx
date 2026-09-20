'use client';

import { useEffect } from 'react';
import { cx, dirOf, toggleLang, useLang, type Lang } from '../lib';
import styles from './LanguageToggle.module.css';

/** The resting label shows the language you would switch TO. */
const TRACK_LABELS: Record<Lang, string> = { fa: 'EN', en: 'فا' };

const ARIA_LABELS: Record<Lang, string> = {
  fa: 'تغییر زبان به انگلیسی',
  en: 'Switch to Persian',
};

export interface LanguageToggleProps {
  className?: string;
  /** "onDark" = frosted style readable on dark scene backgrounds (login). */
  variant?: 'light' | 'onDark';
}

/**
 * Pill switch with a sliding knob (fa ↔ en). Also keeps <html> lang/dir
 * in sync so the document semantics follow the active language.
 */
export function LanguageToggle({ className, variant = 'light' }: LanguageToggleProps) {
  const { lang } = useLang();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={lang === 'en'}
      aria-label={ARIA_LABELS[lang]}
      className={cx(styles.switch, variant === 'onDark' && styles.onDark, className)}
      onClick={toggleLang}
    >
      <span aria-hidden className={styles.trackLabel} data-lang={lang}>
        {TRACK_LABELS[lang]}
      </span>
      <span aria-hidden className={styles.knob} data-lang={lang} />
    </button>
  );
}
