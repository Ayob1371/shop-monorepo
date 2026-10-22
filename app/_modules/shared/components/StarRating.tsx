'use client';

import { useState } from 'react';
import { cx } from '../lib/cx';
import styles from './StarRating.module.css';

export interface StarRatingProps {
  /** مقدار فعلی (۱ تا ۵) — در حالت نمایشی میانگین اعشاری هم می‌پذیرد */
  value?: number;
  /** حالت تعاملی: کلیک ستاره مقدار را تغییر می‌دهد */
  onChange?: (stars: number) => void;
  size?: 'sm' | 'md' | 'lg';
  count?: number;
  className?: string;
}

/** ستاره‌های امتیاز — هم نمایشی (میانگین با نیم‌ستاره) هم ورودی تعاملی. */
export function StarRating({ value = 0, onChange, size = 'md', count, className }: StarRatingProps) {
  const [hover, setHover] = useState(0);
  const interactive = typeof onChange === 'function';
  const shown = hover > 0 ? hover : value;

  return (
    <span
      className={cx(styles.wrap, styles[size], interactive && styles.interactive, className)}
      role={interactive ? 'radiogroup' : undefined}
      aria-label={`امتیاز ${value} از ۵`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const fill = Math.max(0, Math.min(1, shown - star + 1));
        return (
          <span
            key={star}
            className={styles.star}
            style={{ '--fill': fill } as React.CSSProperties}
            onMouseEnter={interactive ? () => setHover(star) : undefined}
            onMouseLeave={interactive ? () => setHover(0) : undefined}
            onClick={interactive ? () => onChange(star) : undefined}
            role={interactive ? 'radio' : undefined}
            aria-checked={interactive ? value === star : undefined}
            tabIndex={interactive ? 0 : undefined}
            onKeyDown={
              interactive
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') onChange(star);
                  }
                : undefined
            }
          >
            ★
          </span>
        );
      })}
      {typeof count === 'number' ? <span className={styles.count}>({count.toLocaleString('fa-IR')})</span> : null}
    </span>
  );
}
