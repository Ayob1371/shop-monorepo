'use client';

import { cx } from '@ui';
import { useLocale } from '../lib/useLocale';
import styles from './LocaleSwitch.module.css';

/** Options are laid out LTR (EN left, FA right) and the root locks dir="ltr"
 *  with physical positioning — the pill itself never moves or flips. */
const OPTIONS = [
  { value: 'en', label: 'EN' },
  { value: 'fa', label: 'فا' },
] as const;

export function LocaleSwitch() {
  const { locale, setLocale } = useLocale();

  return (
    <div dir="ltr" role="group" aria-label="Language / زبان" className={styles.switch}>
      <span
        aria-hidden
        className={cx(styles.knob, locale === 'fa' ? styles.knobFa : styles.knobEn)}
      />
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={locale === option.value}
          className={cx(styles.option, locale === option.value && styles.optionActive)}
          onClick={() => setLocale(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
