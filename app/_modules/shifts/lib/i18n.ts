import type { Lang } from '@ui';

/**
 * Every string the shift panel renders, both languages. Terse and
 * reconciliation-first: money, discrepancy, and the audit trail are the
 * loudest words on this surface.
 */
export interface ShiftStrings {
  title: string;
  subtitle: string;
  openForm: {
    heading: string;
    floatLabel: string;
    floatHint: string;
    start: string;
  };
  hero: {
    liveBadge: string;
    durationLabel: string;
    openingFloat: string;
    paidSales: string;
    orderCount: string;
    close: string;
  };
  close: {
    countedLabel: string;
    countedHint: string;
    next: string;
    previewTitle: string;
    expected: string;
    counted: string;
    discrepancy: string;
    clean: string;
    over: (amount: string) => string;
    short: (amount: string) => string;
    auditNote: string;
    confirm: string;
    back: string;
  };
  history: {
    heading: string;
    openingFloat: string;
    closingFloat: string;
    closedClean: string;
    empty: string;
  };
  /** Live shift duration from whole minutes. */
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

const FA: ShiftStrings = {
  title: 'شیفت صندوق',
  subtitle: 'گشایش، تسویه و تاریخچه‌ی شیفت‌ها',
  openForm: {
    heading: 'شیفت بازی نیست',
    floatLabel: 'موجودی اولیه‌ی کشو (تومان)',
    floatHint: 'پول پایه‌ای که در ابتدای شیفت در کشو می‌گذارید.',
    start: 'شروع شیفت',
  },
  hero: {
    liveBadge: 'شیفت باز',
    durationLabel: 'مدت شیفت',
    openingFloat: 'موجودی اولیه',
    paidSales: 'فروش پرداخت‌شده',
    orderCount: 'تعداد سفارش',
    close: 'بستن شیفت',
  },
  close: {
    countedLabel: 'پول شمارش‌شده‌ی کشو (تومان)',
    countedHint: 'مغایرت با موجودی موردانتظار، پیش از ثبت نمایش داده می‌شود.',
    next: 'ادامه',
    previewTitle: 'پیش‌نمایش تسویه',
    expected: 'مورد انتظار (موجودی اولیه + فروش)',
    counted: 'شمارش‌شده',
    discrepancy: 'مغایرت',
    clean: 'بدون مغایرت',
    over: (amount) => `اضافه ${amount}`,
    short: (amount) => `کسری ${amount}`,
    auditNote: 'مغایرت غیرصفر در گزارش حسابرسی (AuditLog) ثبت می‌شود.',
    confirm: 'تأیید و بستن',
    back: 'بازگشت',
  },
  history: {
    heading: 'تاریخچه',
    openingFloat: 'موجودی اولیه',
    closingFloat: 'موجودی پایانی',
    closedClean: 'بدون مغایرت',
    empty: 'هنوز شیفت بسته‌ای ثبت نشده',
  },
  duration: (minutes) => formatDuration(minutes, 'fa'),
};

const EN: ShiftStrings = {
  title: 'Cashier Shift',
  subtitle: 'Open, reconcile, and review shifts',
  openForm: {
    heading: 'No open shift',
    floatLabel: 'Opening drawer float (Toman)',
    floatHint: 'The base cash you place in the drawer when the shift starts.',
    start: 'Start shift',
  },
  hero: {
    liveBadge: 'Shift open',
    durationLabel: 'Duration',
    openingFloat: 'Opening float',
    paidSales: 'Paid sales',
    orderCount: 'Orders',
    close: 'Close shift',
  },
  close: {
    countedLabel: 'Counted drawer cash (Toman)',
    countedHint: 'The discrepancy against expected cash is previewed before commit.',
    next: 'Continue',
    previewTitle: 'Reconciliation preview',
    expected: 'Expected (opening float + paid sales)',
    counted: 'Counted',
    discrepancy: 'Discrepancy',
    clean: 'No discrepancy',
    over: (amount) => `Over by ${amount}`,
    short: (amount) => `Short by ${amount}`,
    auditNote: 'A non-zero discrepancy is written to the audit log.',
    confirm: 'Confirm & close',
    back: 'Back',
  },
  history: {
    heading: 'History',
    openingFloat: 'Opening float',
    closingFloat: 'Closing float',
    closedClean: 'No discrepancy',
    empty: 'No closed shifts yet',
  },
  duration: (minutes) => formatDuration(minutes, 'en'),
};

/** Per-module string getter — house pattern (getKitchenStrings and friends). */
export function getShiftStrings(lang: Lang): ShiftStrings {
  return lang === 'en' ? EN : FA;
}
