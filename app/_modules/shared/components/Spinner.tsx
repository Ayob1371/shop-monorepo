import { cx } from '../lib';

export type SpinnerSize = 'sm' | 'md' | 'lg';

const SIZE_STYLES: Record<SpinnerSize, string> = {
  sm: 'size-4 border-2',
  md: 'size-6 border-2',
  lg: 'size-8 border-[3px]',
};

export interface SpinnerProps {
  size?: SpinnerSize;
  className?: string;
}

/**
 * Pure-CSS loading indicator — zero JS, no "use client" needed.
 * Announces itself to screen readers via role="status".
 */
export function Spinner({ size = 'md', className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label="در حال بارگذاری"
      className={cx(
        'inline-block animate-spin rounded-full border-brand border-t-transparent',
        SIZE_STYLES[size],
        className,
      )}
    />
  );
}
