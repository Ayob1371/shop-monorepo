import type { ComponentProps } from 'react';
import { cx } from '../lib';

export type CardProps = ComponentProps<'div'>;

/** Elevated surface — the standard container for grouped content. */
export function Card({ className, ...rest }: CardProps) {
  return <div className={cx('rounded-2xl border border-line bg-card p-5', className)} {...rest} />;
}
