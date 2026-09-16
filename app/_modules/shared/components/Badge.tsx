import type { ComponentProps } from 'react';
import { cx } from '../lib';

export type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const VARIANT_STYLES: Record<BadgeVariant, string> = {
  success: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400',
  warning: 'border-amber-500/20 bg-amber-500/10 text-amber-400',
  error: 'border-red-500/20 bg-red-500/10 text-red-400',
  info: 'border-sky-500/20 bg-sky-500/10 text-sky-400',
  neutral: 'border-stone-500/20 bg-stone-500/10 text-stone-300',
};

export interface BadgeProps extends ComponentProps<'span'> {
  variant?: BadgeVariant;
}

/** Compact status label. */
export function Badge({ variant = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        VARIANT_STYLES[variant],
        className,
      )}
      {...rest}
    />
  );
}
