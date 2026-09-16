/**
 * Pure formatting helpers (fa-IR locale).
 *
 * Rules of this file:
 * - No React, no Next, no I/O — every function is unit-testable in isolation.
 * - Intl formatters are created once at module level and reused.
 */

const PRICE_UNIT = 'تومان';

const numberFormatter = new Intl.NumberFormat('fa-IR');
const dateFormatter = new Intl.DateTimeFormat('fa-IR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** 1234567 → «۱٬۲۳۴٬۵۶۷» */
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** 150000 → «۱۵۰٬۰۰۰ تومان» */
export function formatPrice(amount: number): string {
  return `${numberFormatter.format(amount)} ${PRICE_UNIT}`;
}

/** Accepts ISO strings so callers can pass API dates directly. Invalid → «—». */
export function formatDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}
