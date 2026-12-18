import type { Lang } from '@ui';

/**
 * Every string the kitchen board renders, both languages. The board is
 * an operational surface: copy is terse and action-first by design.
 */
export interface KitchenStrings {
  title: string;
  subtitle: string;
  filterLabel: string;
  simulate: string;
  emptyColumn: string;
  channels: Record<'all' | 'dine-in' | 'delivery' | 'pickup', string>;
  columns: Record<'PENDING' | 'PREPARING' | 'READY', string>;
  inventory: { waiting: string; failed: string };
  actions: {
    start: string;
    ready: string;
    served: string;
    cancel: string;
    confirmCancel: string;
    keep: string;
  };
  payment: {
    paid: string;
    partial: string;
    onDelivery: string;
    refunded: string;
  };
  /** Minute-granular elapsed label, e.g. «۷ دقیقه» / "7 min". */
  elapsed: (minutes: number) => string;
}

const FA: KitchenStrings = {
  title: 'آشپزخانه',
  subtitle: 'برد زنده‌ی سفارش‌ها',
  filterLabel: 'فیلتر کانال سفارش',
  simulate: 'تازه‌سازی بورد',
  emptyColumn: 'سفارشی در این مرحله نیست',
  channels: {
    all: 'همه',
    'dine-in': 'داین‌این',
    delivery: 'بیرون‌بر',
    pickup: 'حضوری',
  },
  columns: {
    PENDING: 'در انتظار',
    PREPARING: 'در حال آماده‌سازی',
    READY: 'آماده‌ی تحویل',
  },
  inventory: { waiting: 'در انتظار تأیید کسر مواد اولیه؛ شروع آماده‌سازی غیرفعال است', failed: 'خطای موجودی؛ بررسی مدیر لازم است' },
  actions: {
    start: 'شروع آماده‌سازی',
    ready: 'آماده شد',
    served: 'تحویل شد',
    cancel: 'لغو',
    confirmCancel: 'تأیید لغو',
    keep: 'بازگشت',
  },
  payment: {
    paid: 'پرداخت شده',
    partial: 'پرداخت جزئی',
    onDelivery: 'پرداخت در تحویل',
    refunded: 'بازگشت وجه',
  },
  elapsed: (minutes) => `${minutes} دقیقه`,
};

const EN: KitchenStrings = {
  title: 'Kitchen',
  subtitle: 'Live order board',
  filterLabel: 'Filter order channel',
  simulate: 'Refresh board',
  emptyColumn: 'Nothing at this stage',
  channels: {
    all: 'All',
    'dine-in': 'Dine-in',
    delivery: 'Delivery',
    pickup: 'Pickup',
  },
  columns: {
    PENDING: 'Pending',
    PREPARING: 'Preparing',
    READY: 'Ready',
  },
  inventory: { waiting: 'Waiting for stock deduction confirmation; preparation is blocked', failed: 'Inventory error; manager review required' },
  actions: {
    start: 'Start prep',
    ready: 'Mark ready',
    served: 'Served',
    cancel: 'Cancel',
    confirmCancel: 'Confirm cancel',
    keep: 'Keep',
  },
  payment: {
    paid: 'Paid',
    partial: 'Partially paid',
    onDelivery: 'Pay on delivery',
    refunded: 'Refunded',
  },
  elapsed: (minutes) => `${minutes} min`,
};

/** Per-module string getter — house pattern (getHomeStrings, getAuthStrings). */
export function getKitchenStrings(lang: Lang): KitchenStrings {
  return lang === 'en' ? EN : FA;
}
