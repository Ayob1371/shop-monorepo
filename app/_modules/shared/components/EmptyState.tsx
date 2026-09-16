import type { ReactNode } from 'react';
import { cx } from '../lib';

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Usually a <Button> — rendered below the text. */
  action?: ReactNode;
  /** Decorative icon — hidden from screen readers. */
  icon?: ReactNode;
  className?: string;
}

/** Zero-result placeholder for lists and grids. */
export function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cx('flex flex-col items-center justify-center gap-2 py-16 text-center', className)}
    >
      {icon != null && (
        <div aria-hidden className="text-ink-muted">
          {icon}
        </div>
      )}
      <p className="text-base font-medium text-ink">{title}</p>
      {description != null && <p className="max-w-sm text-sm text-ink-muted">{description}</p>}
      {action != null && <div className="mt-3">{action}</div>}
    </div>
  );
}
