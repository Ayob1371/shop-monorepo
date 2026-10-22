/**
 * Per-language UI strings of the orders module — module-owned copy.
 * Includes the live-tracker voice: short, warm, kitchen-flavoured.
 */
import type { Lang } from '@ui';
import type { TrackChannel, TrackStage } from '../lib/tracking';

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
  /* live tracker */
  activeTitle: string;
  activeSubtitle: string;
  historyTitle: string;
  channelLabels: Record<TrackChannel, string>;
  payLabels: Record<'online' | 'pos' | 'wallet', string>;
  payPending: string;
  paySettled: string;
  stageLabels: Record<TrackStage, string>;
  /** handoff + done are channel-flavoured (waiter / courier / counter). */
  stageDetail: Record<Exclude<TrackStage, 'placed' | 'confirmed' | 'ready'>, Record<TrackChannel, string>>;
  stageNarrative: Record<TrackStage, Record<TrackChannel, string>>;
  etaPrefix: string;
  etaSuffix: string;
  etaDone: string;
  etaToReady: string;
  thumbAlt: (name: string) => string;
  /* delivery rating (owner request: rate the courier like the food) */
  rateTitle: string;
  rateSub: string;
  rateComment: string;
  rateSubmit: string;
  rateDone: string;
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
    activeTitle: 'سفارش فعال',
    activeSubtitle: 'همین لحظه‌ها در آشپزخونه — زنده دنبالش کن',
    historyTitle: 'تاریخچه',
    channelLabels: {
      'dine-in': 'سفارش حضوری',
      delivery: 'ارسال با پیک',
      pickup: 'تحویل حضوری',
    },
    payLabels: {
      online: 'پرداخت آنلاین',
      pos: 'کارت‌خوان',
      wallet: 'کیف پول',
    },
    payPending: 'در انتظار پرداخت',
    paySettled: 'پرداخت شد',
    stageLabels: {
      placed: 'ثبت شد',
      confirmed: 'آماده‌سازی',
      ready: 'آماده',
      handoff: 'راه افتاد',
      done: 'تحویل شد',
    },
    stageDetail: {
      handoff: {
        'dine-in': 'تحویل به گارسون',
        delivery: 'پیک در مسیر شما',
        pickup: 'روی پیشخوان، منتظر شما',
      },
      done: {
        'dine-in': 'سرو شد — نوش جان',
        delivery: 'درب منزل تحویل شد',
        pickup: 'دستتون درد نکنه!',
      },
    },
    stageNarrative: {
      placed: {
        'dine-in': 'سفارش به آشپزخونه رسید — منتظر تأیید سرآشپز',
        delivery: 'سفارش ثبت شد — اول صفِ آشپزخونه',
        pickup: 'سفارش رسید — بریم سراغش',
      },
      confirmed: {
        'dine-in': 'سرآشپز تأیید کرد! قابلمه‌ها روی شعله‌ست…',
        delivery: 'سرآشپز تأیید کرد — بوی ادویه در آمد!',
        pickup: 'سرآشپز تأیید کرد — شعله روشن شد',
      },
      ready: {
        'dine-in': 'آماده شد — داریم می‌آراییمش برای میز شما',
        delivery: 'آماده شد — رفت سمت بسته‌بندی',
        pickup: 'آماده شد — روی پیشخوان انتظارتون هستیم',
      },
      handoff: {
        'dine-in': 'گارسون سفارش شما رو برد سمت میز',
        delivery: 'پیک تحویل گرفت و راه افتاد',
        pickup: 'کافیه تشریف بیارید تحویل بگیرید',
      },
      done: {
        'dine-in': 'نوش جان! از حیاط ما لذت ببرید',
        delivery: 'بفرمایید! نوش جان',
        pickup: 'نوش جان! به امید دیدار دوباره',
      },
    },
    etaPrefix: 'حدوداً',
    etaSuffix: 'دیگر',
    etaDone: 'سفارش کامل شد',
    etaToReady: 'تا آماده شدن',
    thumbAlt: (name) => `عکس ${name}`,
    rateTitle: 'پیک آرام چطور بود؟',
    rateSub: 'به ارسال این سفارش ستاره بدهید — مثل غذاهای منو',
    rateComment: 'اگر دوست دارید، چند کلمه هم درباره ارسال بنویسید…',
    rateSubmit: 'ثبت امتیاز ارسال',
    rateDone: 'ممنون از همراهی‌تان! نظرتان ثبت شد',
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
    activeTitle: 'Active order',
    activeSubtitle: 'In the kitchen right now — follow it live',
    historyTitle: 'History',
    channelLabels: {
      'dine-in': 'Dine-in',
      delivery: 'Courier delivery',
      pickup: 'Pickup',
    },
    payLabels: {
      online: 'Online payment',
      pos: 'POS device',
      wallet: 'Wallet',
    },
    payPending: 'Awaiting payment',
    paySettled: 'Paid',
    stageLabels: {
      placed: 'Placed',
      confirmed: 'Preparing',
      ready: 'Ready',
      handoff: 'On its way',
      done: 'Delivered',
    },
    stageDetail: {
      handoff: {
        'dine-in': 'Handed to your waiter',
        delivery: 'Courier on the way',
        pickup: 'Waiting at the counter',
      },
      done: {
        'dine-in': 'Served — enjoy',
        delivery: 'Delivered to your door',
        pickup: 'Picked up — thanks!',
      },
    },
    stageNarrative: {
      placed: {
        'dine-in': 'Your order reached the kitchen — waiting for the chef',
        delivery: 'Order placed — first in the kitchen queue',
        pickup: 'Order received — on it',
      },
      confirmed: {
        'dine-in': 'Chef approved! The pots are on the fire…',
        delivery: 'Chef approved — the spices are dancing',
        pickup: 'Chef approved — flame on',
      },
      ready: {
        'dine-in': 'Ready — plating it for your table',
        delivery: 'Ready — heading to packing',
        pickup: 'Ready — waiting on the counter',
      },
      handoff: {
        'dine-in': 'Your waiter is bringing it over',
        delivery: 'The courier grabbed it and hit the road',
        pickup: 'Just come by and collect it',
      },
      done: {
        'dine-in': 'Enjoy — the courtyard is yours',
        delivery: 'Here you go — enjoy every bite',
        pickup: 'Enjoy — see you soon',
      },
    },
    etaPrefix: 'About',
    etaSuffix: 'left',
    etaDone: 'Order complete',
    etaToReady: 'until ready',
    thumbAlt: (name) => `${name} photo`,
    rateTitle: 'How was our courier?',
    rateSub: 'Rate this delivery — just like the menu dishes',
    rateComment: 'Optional — a few words about the delivery…',
    rateSubmit: 'Submit delivery rating',
    rateDone: 'Thanks! Your feedback is recorded',
  },
};

export function getOrdersStrings(lang: Lang): OrdersStrings {
  return STRINGS[lang];
}
