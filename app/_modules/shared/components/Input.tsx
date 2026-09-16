'use client';

import { useId, type ComponentProps } from 'react';
import { cx } from '../lib';

export interface InputProps extends ComponentProps<'input'> {
  /** Visible label rendered above the field. */
  label?: string;
  /** Validation message — red border + aria-invalid + role="alert". */
  error?: string;
}

const BASE_STYLES =
  'h-10 w-full rounded-lg border bg-card px-3 text-sm text-ink placeholder:text-ink-muted/60 transition-colors focus:outline-2';

export function Input({ label, error, id, className, ...rest }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const hasError = error !== undefined && error !== '';

  return (
    <div className="flex w-full flex-col gap-1.5">
      {label != null && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : undefined}
        className={cx(
          BASE_STYLES,
          hasError ? 'border-red-500 focus:outline-red-500' : 'border-line focus:outline-brand',
          className,
        )}
        {...rest}
      />
      {hasError && (
        <p id={errorId} role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
