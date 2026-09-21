/**
 * Per-language UI strings of the orders module — module-owned copy.
 */
import type { Lang } from '@ui';

export interface OrdersStrings {
  title: string;
  subtitle: string;
  empty: string;
  emptyCta: string;
  orderNo: string;
  itemsCount: string;
  total: string;
  currency: string;
  addressLabel: string;
  backHome: string;
}

const STRINGS: Record<Lang, OrdersStrings> = {
  fa: {
    title: 'سفارش‌های من',
    subtitle: 'تاریخچه‌ی سفارش‌هایت این‌جاست',
    empty: 'هنوز سفارشی ثبت نکرده‌ای',
    emptyCta: 'شروع خرید',
    orderNo: 'سفارش',
    itemsCount: 'قلم',
    total: 'مجموع',
    currency: 'تومان',
    addressLabel: 'تحویل به',
    backHome: 'بازگشت به فروشگاه',
  },
  en: {
    title: 'My Orders',
    subtitle: 'Your order history lives here',
    empty: 'No orders yet',
    emptyCta: 'Start shopping',
    orderNo: 'Order',
    itemsCount: 'items',
    total: 'Total',
    currency: 'Toman',
    addressLabel: 'Deliver to',
    backHome: 'Back to storefront',
  },
};

export function getOrdersStrings(lang: Lang): OrdersStrings {
  return STRINGS[lang];
}
