/**
 * Per-language UI strings of the home module — same pattern as auth/i18n.
 * The shared i18n store owns WHICH language; this file owns WHAT we say.
 */
import type { Lang } from '@ui';
import type { MenuItemTag } from '@contracts';

export interface HomeStrings {
  shopName: string;
  tagline: string;
  addToCartLabel: string;
  minutesShort: string;
  currency: string;
  details: string;
  filterAll: string;
  filterFavorites: string;
  searchPlaceholder: string;
  searchEmpty: string;
  favorite: string;
  close: string;
  cart: string;
  tagLabels: Record<MenuItemTag, string>;
  sheet: {
    quantity: string;
    total: string;
  };
  music: {
    kicker: string;
    liveNow: string;
    days: string;
    hours: string;
    minutes: string;
    seconds: string;
    cta: string;
  };
  courtyard: {
    title: string;
    sub: string;
    alt: string;
  };
  dock: {
    label: string;
    call: string;
    directions: string;
    top: string;
    orders: string;
    mapQuery: string;
  };
  status: {
    lunchFrom: (time: string) => string;
    lunchUntil: (time: string) => string;
    dinnerFrom: (time: string) => string;
    dinnerUntil: (time: string) => string;
    afterLast: string;
  };
  footer: {
    address: string;
    phone: string;
    hours: string;
  };
}

const STRINGS: Record<Lang, HomeStrings> = {
  fa: {
    shopName: 'رستوران آرام',
    tagline: 'طعم خانه، در قلب شهر',
    addToCartLabel: 'افزودن به سبد',
    minutesShort: 'دقیقه',
    currency: 'تومان',
    details: 'جزئیات',
    filterAll: 'همه',
    filterFavorites: 'علاقه‌مندی‌ها',
    searchPlaceholder: 'جستجو در منو…',
    searchEmpty: 'چیزی مطابق جستجوی شما پیدا نشد.',
    favorite: 'افزودن به علاقه‌مندی‌ها',
    close: 'بستن',
    cart: 'سبد خرید',
    tagLabels: {
      spicy: 'تند',
      vegan: 'گیاهی',
      popular: 'محبوب',
      new: 'جدید',
      seafood: 'دریایی',
    },
    sheet: {
      quantity: 'تعداد',
      total: 'مجموع',
    },
    music: {
      kicker: 'موسیقی زنده',
      liveNow: 'همین حالا روی صحنه است!',
      days: 'روز',
      hours: 'ساعت',
      minutes: 'دقیقه',
      seconds: 'ثانیه',
      cta: 'رزرو تخت',
    },
    courtyard: {
      title: 'حیاط ما، جایی که شام معنا می‌گیرد',
      sub: 'تخت‌های سنتی، آلاچیق‌های دنج و چای آتشی — منتظرتیم',
      alt: 'حیاط سنتی رستوران آرام هنگام غروب',
    },
    dock: {
      label: 'دسترسی سریع',
      call: 'تماس',
      directions: 'مسیریابی',
      top: 'بازگشت به بالا',
      orders: 'سفارش‌های من',
      mapQuery: 'رستوران آرام، بلوار خلیج فارس، شبانکاره',
    },
    status: {
      lunchFrom: (t) => `سرویس ناهار از ساعت ${t}`,
      lunchUntil: (t) => `سرویس ناهار تا ${t}`,
      dinnerFrom: (t) => `سرویس شام از ساعت ${t}`,
      dinnerUntil: (t) => `سرویس شام تا ${t}`,
      afterLast: 'امشب بسته شد · فردا منتظرتان هستیم',
    },
    footer: {
      address: 'شبانکاره، بلوار خلیج فارس، روبروی بوستان آزادی',
      phone: '090 4507 9825',
      hours: 'همه‌روز ۱۲:۰۰ تا ۲۳:۳۰',
    },
  },
  en: {
    shopName: 'Aram Restaurant',
    tagline: 'Homemade taste, in the heart of the city',
    addToCartLabel: 'Add to cart',
    minutesShort: 'min',
    currency: 'Toman',
    details: 'Details',
    filterAll: 'All',
    filterFavorites: 'Favorites',
    searchPlaceholder: 'Search the menu…',
    searchEmpty: 'Nothing matched your search.',
    favorite: 'Add to favorites',
    close: 'Close',
    cart: 'Cart',
    tagLabels: {
      spicy: 'Spicy',
      vegan: 'Vegan',
      popular: 'Popular',
      new: 'New',
      seafood: 'Seafood',
    },
    sheet: {
      quantity: 'Quantity',
      total: 'Total',
    },
    music: {
      kicker: 'Live Music',
      liveNow: 'On stage right now!',
      days: 'days',
      hours: 'hrs',
      minutes: 'min',
      seconds: 'sec',
      cta: 'Reserve a bed',
    },
    courtyard: {
      title: 'Our courtyard, where dinner means more',
      sub: 'Traditional daybeds, cozy gazebos and fire-brewed tea',
      alt: 'Aram Restaurant traditional courtyard at dusk',
    },
    dock: {
      label: 'Quick actions',
      call: 'Call',
      directions: 'Directions',
      top: 'Back to top',
      orders: 'My orders',
      mapQuery: 'Aram Restaurant, Khalij Fars Blvd, Shabankareh',
    },
    status: {
      lunchFrom: (t) => `Lunch service from ${t}`,
      lunchUntil: (t) => `Lunch service until ${t}`,
      dinnerFrom: (t) => `Dinner service from ${t}`,
      dinnerUntil: (t) => `Dinner service until ${t}`,
      afterLast: 'Closed for tonight · see you tomorrow',
    },
    footer: {
      address: 'Shabankareh, Khalij Fars Blvd, facing Azadi Park',
      phone: '090 4507 9825',
      hours: 'Daily 12:00 – 23:30',
    },
  },
};

export function getHomeStrings(lang: Lang): HomeStrings {
  return STRINGS[lang];
}
