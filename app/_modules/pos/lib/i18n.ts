import type { Lang } from '@ui';

/**
 * Every string the POS renders, both languages. Money-first copy: the
 * settlement path and the audit trail are the loudest words here. The
 * session section covers the seated-folio flow (check-in → folio →
 * time-surcharge checkout → handover).
 */
export interface PosStrings {
  title: string;
  subtitle: string;
  simulate: string;
  empty: string;
  status: Record<'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED', string>;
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
    terminalUnavailable: string;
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
  session: {
    scanLabel: string;
    scanPlaceholder: string;
    scanHint: string;
    scanNoSession: string;
    activeHeading: string;
    activeEmpty: string;
    checkinHeading: string;
    nameLabel: string;
    phoneLabel: string;
    chooseTable: string;
    submit: string;
    invalid: string;
    noFreeTables: string;
    folioGuest: string;
    settle: string;
    paidSoFar: string;
    remaining: string;
    checkout: string;
    previewTitle: string;
    graceNote: string;
    surchargeHoursLabel: string;
    surchargeLabel: string;
    grandTotalLabel: string;
    handover: string;
    closedBadge: string;
    historyHeading: string;
    historyEmpty: string;
    simulateOrder: string;
    durationLabel: string;
    modalClose: string;
    modalSettled: string;
    modalPaid: string;
    mapHeading: string;
    mapCount: (free: number, total: number) => string;
    free: string;
    occupied: string;
    printButton: string;
    holdStatus: string;
    holdUntil: (time: string) => string;
    holdGuestLabel: string;
    searchLabel: string;
    searchPlaceholder: string;
    searchFound: string;
    searchNone: string;
    expiredToast: (table: string) => string;
    liveStatus: string;
  };
  rrn: string;
  /** Whole minutes since creation. */
  minutes: (value: number) => string;
  /** Session wall duration from whole minutes. */
  duration: (minutes: number) => string;
}

function formatDuration(minutes: number, lang: 'fa' | 'en'): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (lang === 'en') {
    if (hours === 0) return `${rest} min`;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }
  if (hours === 0) return `${rest} دقیقه`;
  return rest === 0 ? `${hours} ساعت` : `${hours} ساعت و ${rest} دقیقه`;
}

const FA: PosStrings = {
  title: 'صندوق',
  subtitle: 'سفارش‌های فعال شیفت جاری',
  simulate: 'بروزرسانی سفارش‌ها',
  empty: 'سفارش فعالی در شیفت نیست',
  status: {
    PENDING: 'در انتظار',
    PREPARING: 'در حال آماده‌سازی',
    READY: 'آماده‌ی تحویل',
    COMPLETED: 'تحویل شده',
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
    terminalUnavailable: 'اتصال واقعی کارت‌خوان هنوز راه‌اندازی نشده است؛ پرداخت کارتی را ثبت‌شده فرض نکنید.',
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
  session: {
    scanLabel: 'اسکن بارکد منو',
    scanPlaceholder: 'bed-3',
    scanHint: 'Enter = اسکن',
    scanNoSession: 'نشست بازی برای این تخت نیست — فرم پذیرش پر شد',
    activeHeading: 'نشست‌های فعال',
    activeEmpty: 'نشست بازی نیست — با پذیرش شروع کنید',
    checkinHeading: 'پذیرش مهمان',
    nameLabel: 'نام مهمان',
    phoneLabel: 'شماره تماس',
    chooseTable: 'تخت / کلبه',
    submit: 'ثبت نشست',
    invalid: 'نام، شماره تماس و انتخاب تخت الزامی است',
    noFreeTables: 'همه‌ی تخت‌ها و کلبه‌ها اشغال‌اند',
    folioGuest: 'مهمان',
    settle: 'تسویه',
    paidSoFar: 'پرداخت‌شده',
    remaining: 'باقی‌مانده',
    checkout: 'تسویه و خروج',
    previewTitle: 'پیش‌نمایش خروج',
    graceNote: 'ساعت اول رایگان است',
    surchargeHoursLabel: 'ساعت اضافه (آغازشده)',
    surchargeLabel: 'هزینه‌ی زمان',
    grandTotalLabel: 'قابل دریافت در خروج',
    handover: 'تحویل منو و آزادسازی',
    closedBadge: 'بسته شد',
    historyHeading: 'تاریخچه‌ی نشست‌ها',
    historyEmpty: 'نشست بسته‌ای ثبت نشده',
    simulateOrder: '+ سفارش مشتری',
    modalClose: 'بستن',
    modalSettled: 'تسویه شد — تخت آزاد شد',
    modalPaid: 'پرداخت سفارش ثبت شد',
    mapHeading: 'نقشه تخت‌ها',
    mapCount: (free, total) => `${free} آزاد از ${total}`,
    free: 'آزاد',
    occupied: 'اشغال',
    printButton: 'چاپ منوها',
    holdStatus: 'رزرو شده',
    holdUntil: (time) => `تا ساعت ${time}`,
    holdGuestLabel: 'مهمان',
    searchLabel: 'جستجوی مهمان',
    searchPlaceholder: 'نام یا شماره…',
    searchFound: 'پیدا شد',
    searchNone: 'موردی یافت نشد',
    expiredToast: (table) => `رزرو ${table} منقضی و آزاد شد`,
    liveStatus: 'میزبانی',
    durationLabel: 'مدت نشست',
  },
  rrn: 'شماره پیگیری',
  minutes: (value) => `${value} دقیقه`,
  duration: (minutes) => formatDuration(minutes, 'fa'),
};

const EN: PosStrings = {
  title: 'Cash Register',
  subtitle: 'Active orders of the current shift',
  simulate: 'Refresh orders',
  empty: 'No active orders in this shift',
  status: {
    PENDING: 'Pending',
    PREPARING: 'Preparing',
    READY: 'Ready',
    COMPLETED: 'Delivered',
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
    terminalUnavailable: 'A real card-terminal integration is not configured. Do not record a card payment as paid.',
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
  session: {
    scanLabel: 'Scan menu barcode',
    scanPlaceholder: 'bed-3',
    scanHint: 'Enter = scan',
    scanNoSession: 'No active session for this table — check-in form prefilled',
    activeHeading: 'Active sessions',
    activeEmpty: 'No active sessions — start with check-in',
    checkinHeading: 'Guest check-in',
    nameLabel: 'Guest name',
    phoneLabel: 'Phone',
    chooseTable: 'Bed / cabin',
    submit: 'Check in',
    invalid: 'Name, phone and table are required',
    noFreeTables: 'All beds and cabins are occupied',
    folioGuest: 'Guest',
    settle: 'Settle',
    paidSoFar: 'Paid',
    remaining: 'Remaining',
    checkout: 'Settle & check out',
    previewTitle: 'Checkout preview',
    graceNote: 'First hour is free',
    surchargeHoursLabel: 'Extra started hours',
    surchargeLabel: 'Time surcharge',
    grandTotalLabel: 'Due at checkout',
    handover: 'Hand over menu & free table',
    closedBadge: 'Closed',
    historyHeading: 'Session history',
    historyEmpty: 'No closed sessions yet',
    simulateOrder: '+ Guest order',
    modalClose: 'Close',
    modalSettled: 'Settled — table freed',
    modalPaid: 'Payment recorded',
    mapHeading: 'Table map',
    mapCount: (free, total) => `${free} free of ${total}`,
    free: 'Free',
    occupied: 'Occupied',
    printButton: 'Print menus',
    holdStatus: 'Reserved',
    holdUntil: (time) => `until ${time}`,
    holdGuestLabel: 'Guest',
    searchLabel: 'Guest search',
    searchPlaceholder: 'name or phone…',
    searchFound: 'Found',
    searchNone: 'No match',
    expiredToast: (table) => `${table} reservation expired and freed`,
    liveStatus: 'Hosting',
    durationLabel: 'Stay duration',
  },
  rrn: 'Tracking no.',
  minutes: (value) => `${value} min`,
  duration: (minutes) => formatDuration(minutes, 'en'),
};

/** Per-module string getter — house pattern. */
export function getPosStrings(lang: Lang): PosStrings {
  return lang === 'en' ? EN : FA;
}
