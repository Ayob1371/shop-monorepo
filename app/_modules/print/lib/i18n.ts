import type { Lang } from '@ui';

/** Strings of the print gallery, both languages — house pattern. */
export interface PrintStrings {
  title: string;
  subtitle: string;
  back: string;
  printButton: string;
  qrHint: string;
}

const FA: PrintStrings = {
  title: 'چاپ منوهای فیزیکی',
  subtitle: 'برای هر تخت/کلبه یک کارت: QR برای مهمان، بارکد برای بارکدخوان صندوق. کد زیر بارکد همان refId ای است که اسکن می‌شود.',
  back: 'بازگشت به صندوق',
  printButton: 'چاپ',
  qrHint: 'سفارش: اسکن کنید',
};

const EN: PrintStrings = {
  title: 'Print physical menus',
  subtitle: 'One card per bed/cabin: QR for the guest, barcode for the desk scanner. The code under the bars is the refId the scanner types.',
  back: 'Back to register',
  printButton: 'Print',
  qrHint: 'Scan to order',
};

/** Per-module string getter — house pattern. */
export function getPrintStrings(lang: Lang): PrintStrings {
  return lang === 'en' ? EN : FA;
}
