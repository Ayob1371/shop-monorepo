/**
 * Per-language UI strings of the cart module — module-owned copy.
 */
import type { Lang } from '@ui';

export interface CartStrings {
  title: string;
  empty: string;
  browseMenu: string;
  total: string;
  checkout: string;
  currency: string;
  close: string;
  myOrders: string;
  needAddress: string;
  dineIn: string;
  addressTitle: string;
  addressIntro: string;
  gpsButton: string;
  gpsLocating: string;
  gpsDenied: string;
  gpsFailed: string;
  manualLabel: string;
  manualPlaceholder: string;
  noteLabel: string;
  notePlaceholder: string;
  coordsLabel: string;
  placeOrder: string;
  orderPlaced: string;
  orderNote: string;
  backHome: string;
  payTitle: string;
  payWith: (method: string) => string;
  payOnline: string;
  payOnlineNote: string;
  payPos: string;
  payPosNote: string;
  payPosDelivery: string;
  payPosNoteDelivery: string;
  payWallet: string;
  payWalletSoon: string;
}

const STRINGS: Record<Lang, CartStrings> = {
  fa: {
    title: 'سبد خرید',
    empty: 'سبدت خالیه',
    browseMenu: 'رفتن به منو',
    total: 'مجموع',
    checkout: 'ثبت سفارش',
    currency: 'تومان',
    close: 'بستن',
    myOrders: 'مشاهده سفارش‌های من',
    needAddress: 'اول آدرس تحویل را مشخص کنید',
    dineIn: 'سفارش حضوری',
    addressTitle: 'آدرس تحویل',
    addressIntro: 'محل تحویل سفارش را مشخص کن',
    gpsButton: '📍 ثبت لوکیشن من',
    gpsLocating: 'در حال گرفتن لوکیشن…',
    gpsDenied: 'دسترسی لوکیشن رد شد؛ آدرس را دستی وارد کن.',
    gpsFailed: 'لوکیشن گرفته نشد؛ آدرس را دستی وارد کن.',
    manualLabel: 'آدرس دستی',
    manualPlaceholder: 'مثلاً: خیابان ولیعصر، پلاک ۱۲، واحد ۳',
    noteLabel: 'یادداشت (اختیاری)',
    notePlaceholder: 'مثلاً: زنگ نزنید، تماس بگیرید',
    coordsLabel: 'مختصات ثبت شد',
    placeOrder: 'ثبت نهایی سفارش',
    orderPlaced: 'سفارش ثبت شد!',
    orderNote: 'در نسخه‌ی بعدی، پرداخت آنلاین هم اضافه می‌شود.',
    backHome: 'بازگشت به فروشگاه',
    payTitle: 'روش پرداخت',
    payWith: (m) => `پرداخت ${m}`,
    payOnline: 'آنلاین',
    payOnlineNote: 'پس از پرداختِ موفق در درگاه، سفارش به آشپزخانه می‌رود.',
    payPos: 'با دستگاه POS (گارسون)',
    payPosNote: 'گارسون همراه فاکتور، دستگاه را به میز شما می‌آورد.',
    payPosDelivery: 'پرداخت به پیک (کارت‌خوان سیار)',
    payPosNoteDelivery: 'پیک دستگاه کارت‌خوان را همراه سفارش می‌آورد.',
    payWallet: 'کیف پول',
    payWalletSoon: 'به‌زودی — با ساخت حساب کاربری فعال می‌شود.',
  },
  en: {
    title: 'Cart',
    empty: 'Your cart is empty',
    browseMenu: 'Browse the menu',
    total: 'Total',
    checkout: 'Checkout',
    currency: 'Toman',
    close: 'Close',
    myOrders: 'View my orders',
    needAddress: 'Set the delivery address first',
    dineIn: 'Dine-in order',
    addressTitle: 'Delivery address',
    addressIntro: 'Tell us where to bring your order',
    gpsButton: '📍 Use my location',
    gpsLocating: 'Getting your location…',
    gpsDenied: 'Location permission denied; enter the address manually.',
    gpsFailed: 'Could not get location; enter the address manually.',
    manualLabel: 'Manual address',
    manualPlaceholder: 'e.g. Valiasr St., No. 12, Unit 3',
    noteLabel: 'Note (optional)',
    notePlaceholder: 'e.g. Do not ring, call instead',
    coordsLabel: 'Coordinates saved',
    placeOrder: 'Place the order',
    orderPlaced: 'Order placed!',
    orderNote: 'Online payment arrives in the next release.',
    backHome: 'Back to storefront',
    payTitle: 'Payment method',
    payWith: (m) => `${m} payment`,
    payOnline: 'Online',
    payOnlineNote: 'After a successful gateway payment, the order goes to the kitchen.',
    payPos: 'POS device (staff)',
    payPosNote: 'Our staff brings the POS device to your table with the bill.',
    payPosDelivery: 'Pay the courier (mobile POS)',
    payPosNoteDelivery: 'The courier brings a card reader with your order.',
    payWallet: 'Wallet',
    payWalletSoon: 'Coming soon — unlocks with an account.',
  },
};

export function getCartStrings(lang: Lang): CartStrings {
  return STRINGS[lang];
}
