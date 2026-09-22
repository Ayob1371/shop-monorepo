import type { Lang } from '@ui';

/**
 * Every string the POS renders, both languages. Money-first copy: the
 * settlement path and the audit trail are the loudest words here.
 */
export interface PosStrings {
  title: string;
  subtitle: string;
  simulate: string;
  empty: string;
  status: Record<'PENDING' | 'PREPARING' | 'READY', string>;
  payment: Record<'UNPAID' | 'PAID', string>;
  settlement: Record<'online' | 'soft-pos' | 'manual-card' | 'cash', string>;
  pay: {
    open: string;
    softPos: string;
    manualCard: string;
    cash: string;
    awaiting: string;
    cancelWait: string;
    failed: string;
  };
  delivery: string;
  discount: {
    open: string;
    amountLabel: string;
    newTotal: string;
    exceeds: string;
    auditNote: string;
    applied: string;
    confirm: string;
    back: string;
  };
  rrn: string;
  /** Whole minutes since creation. */
  minutes: (value: number) => string;
}

const FA: PosStrings = {
  title: 'صندوق',
  subtitle: 'سفارش‌های فعال شیفت جاری',
  simulate: '+ سفارش آزمایشی',
  empty: 'سفارش فعالی در شیفت نیست',
  status: {
    PENDING: 'در انتظار',
    PREPARING: 'در حال آماده‌سازی',
    READY: 'آماده‌ی تحویل',
  },
  payment: {
    UNPAID: 'پرداخت نشده',
    PAID: 'پرداخت شده',
  },
  settlement: {
    online: 'آنلاین',
    'soft-pos': 'کارتخوان هوشمند',
    'manual-card': 'کارت (دستی)',
    cash: 'نقد',
  },
  pay: {
    open: 'ثبت پرداخت',
    softPos: 'ارسال به کارتخوان',
    manualCard: 'تأیید دستی رسید',
    cash: 'دریافت نقد',
    awaiting: 'در انتظار پاسخ دستگاه…',
    cancelWait: 'لغو انتظار',
    failed: 'تراکنش ناموفق',
  },
  delivery: 'تحویل شد',
  discount: {
    open: 'تخفیف',
    amountLabel: 'مبلغ تخفیف (تومان)',
    newTotal: 'جمع جدید',
    exceeds: 'مبلغ از جمع سفارش بیشتر است',
    auditNote: 'تخفیف دستی در AuditLog ثبت می‌شود.',
    applied: 'تخفیف دستی اعمال شد',
    confirm: 'اعمال',
    back: 'بازگشت',
  },
  rrn: 'شماره پیگیری',
  minutes: (value) => `${value} دقیقه`,
};

const EN: PosStrings = {
  title: 'Cash Register',
  subtitle: 'Active orders of the current shift',
  simulate: '+ Simulate order',
  empty: 'No active orders in this shift',
  status: {
    PENDING: 'Pending',
    PREPARING: 'Preparing',
    READY: 'Ready',
  },
  payment: {
    UNPAID: 'Unpaid',
    PAID: 'Paid',
  },
  settlement: {
    online: 'Online',
    'soft-pos': 'Smart terminal',
    'manual-card': 'Card (manual)',
    cash: 'Cash',
  },
  pay: {
    open: 'Take payment',
    softPos: 'Send to terminal',
    manualCard: 'Confirm printed receipt',
    cash: 'Take cash',
    awaiting: 'Waiting for the terminal…',
    cancelWait: 'Cancel waiting',
    failed: 'Transaction failed',
  },
  delivery: 'Served',
  discount: {
    open: 'Discount',
    amountLabel: 'Discount amount (Toman)',
    newTotal: 'New total',
    exceeds: 'Amount exceeds the order total',
    auditNote: 'A manual discount is written to the audit log.',
    applied: 'Manual discount applied',
    confirm: 'Apply',
    back: 'Back',
  },
  rrn: 'Tracking no.',
  minutes: (value) => `${value} min`,
};

/** Per-module string getter — house pattern. */
export function getPosStrings(lang: Lang): PosStrings {
  return lang === 'en' ? EN : FA;
}
