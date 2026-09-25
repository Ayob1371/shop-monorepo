import type { Lang } from '@ui';

/** Admin strings — dense, data-first. House pattern. */
export interface AdminStrings {
  title: string;
  subtitle: string;
  stats: {
    heading: string;
    totalRevenue: string;
    onlineRevenue: string;
    counterRevenue: string;
    orderCount: string;
    cancelledCount: string;
    avgTicket: string;
    biggestTicket: string;
    sessionsActive: string;
    holdsActive: string;
    depositsTaken: string;
    purchases: string;
    grossMargin: string;
    note: string;
  };
  settings: {
    heading: string;
    surchargeRate: string;
    surchargeGraceMinutes: string;
    depositAmount: string;
    holdGraceMinutes: string;
    unitRate: string;
    unitMinutes: string;
    unitToman: string;
    save: string;
    auditHeading: string;
    auditEmpty: string;
    changedAt: string;
    from: string;
    to: string;
    invalid: string;
    saved: string;
  };
  manage: {
    heading: string;
    ordersHeading: string;
    cancel: string;
    cancelled: string;
    empty: string;
  };
}

const FA: AdminStrings = {
  title: 'پنل مدیریت',
  subtitle: 'آمار، تنظیمات و کنترل عملیات',
  stats: {
    heading: 'آمار عملکرد',
    totalRevenue: 'فروش کل',
    onlineRevenue: 'فروش آنلاین',
    counterRevenue: 'فروش حضوری (صندوق)',
    orderCount: 'تعداد سفارش',
    cancelledCount: 'لغوشده',
    avgTicket: 'میانگین سبد',
    biggestTicket: 'بزرگ‌ترین سبد',
    sessionsActive: 'نشست‌های فعال',
    holdsActive: 'رزروهای فعال',
    depositsTaken: 'بیعانه‌های ثبت‌شده',
    purchases: 'خرید (تأمین)',
    grossMargin: 'حاشیه تقریبی',
    note: 'آمار خرید از ماژول تأمین، پس از backend-v2 واقعی می‌شود.',
  },
  settings: {
    heading: 'تنظیمات فروشگاه',
    surchargeRate: 'نرخ هر ساعت اضافه',
    surchargeGraceMinutes: 'ساعت اول رایگان (دقیقه)',
    depositAmount: 'بیعانه (>۱ ساعت)',
    holdGraceMinutes: 'مهلت انتظار رزرو (دقیقه)',
    unitRate: 'تومان / ساعت',
    unitMinutes: 'دقیقه',
    unitToman: 'تومان',
    save: 'ذخیره',
    auditHeading: 'تاریخچه تغییرات',
    auditEmpty: 'تغییری ثبت نشده',
    changedAt: 'زمان',
    from: 'از',
    to: 'به',
    invalid: 'مقدار نامعتبر — عدد نامنفی وارد کنید',
    saved: 'ذخیره شد',
  },
  manage: {
    heading: 'کنترل عملیات',
    ordersHeading: 'سفارش‌های فعال',
    cancel: 'لغو مدیریتی',
    cancelled: 'لغو شد',
    empty: 'سفارش فعالی نیست',
  },
};

const EN: AdminStrings = {
  title: 'Admin',
  subtitle: 'Analytics, settings and operations control',
  stats: {
    heading: 'Performance',
    totalRevenue: 'Total revenue',
    onlineRevenue: 'Online revenue',
    counterRevenue: 'Counter revenue',
    orderCount: 'Orders',
    cancelledCount: 'Cancelled',
    avgTicket: 'Average ticket',
    biggestTicket: 'Biggest ticket',
    sessionsActive: 'Active sessions',
    holdsActive: 'Active holds',
    depositsTaken: 'Deposits recorded',
    purchases: 'Purchases (supply)',
    grossMargin: 'Approx. margin',
    note: 'Purchase figures come from the purchasing module — real after backend-v2.',
  },
  settings: {
    heading: 'Shop settings',
    surchargeRate: 'Extra-hour rate',
    surchargeGraceMinutes: 'Free first hour (minutes)',
    depositAmount: 'Deposit (>1h)',
    holdGraceMinutes: 'Reservation grace (minutes)',
    unitRate: 'Toman / hour',
    unitMinutes: 'minutes',
    unitToman: 'Toman',
    save: 'Save',
    auditHeading: 'Change log',
    auditEmpty: 'No changes yet',
    changedAt: 'At',
    from: 'from',
    to: 'to',
    invalid: 'Invalid value — enter a non-negative number',
    saved: 'Saved',
  },
  manage: {
    heading: 'Operations control',
    ordersHeading: 'Active orders',
    cancel: 'Admin cancel',
    cancelled: 'Cancelled',
    empty: 'No active orders',
  },
};

/** Per-module string getter — house pattern. */
export function getAdminStrings(lang: Lang): AdminStrings {
  return lang === 'en' ? EN : FA;
}
