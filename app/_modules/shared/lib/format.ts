/**
 * Pure formatting helpers. Intl formatters are created once and reused.
 */
const PRICE_UNIT = 'تومان';

export type FormatLocale = 'fa-IR' | 'en-US';

const numberFormatters: Record<FormatLocale, Intl.NumberFormat> = {
  'fa-IR': new Intl.NumberFormat('fa-IR'),
  'en-US': new Intl.NumberFormat('en-US'),
};

const dateFormatter = new Intl.DateTimeFormat('fa-IR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** 1234567 → «۱٬۲۳۴٬۵۶۷» (fa-IR) یا «1,234,567» (en-US). */
export function formatNumber(value: number, locale: FormatLocale = 'fa-IR'): string {
  return numberFormatters[locale].format(value);
}

/** 150000 → «۱۵۰٬۰۰۰ تومان» */
export function formatPrice(amount: number): string {
  return `${numberFormatters['fa-IR'].format(amount)} ${PRICE_UNIT}`;
}

/** Accepts ISO strings so callers can pass API dates directly. Invalid → «—». */
export function formatDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}
