/**
 * Per-language UI strings of the reservation module — module-owned copy.
 */
import type { Lang } from '@ui';

export interface ReserveStrings {
  title: string;
  subtitle: string;
  stage: string;
  floorPlan: string;
  beds: string;
  slotsLabel: string;
  guestsLabel: string;
  capacityUnit: string;
  guestsUnit: string;
  confirm: string;
  close: string;
  successTitle: string;
  successNote: string;
  backHome: string;
  guestNameLabel: string;
  guestPhoneLabel: string;
  stayQuestion: string;
  yesLonger: string;
  noShort: string;
  depositLabel: string;
  depositNote: (amount: string) => string;
  holdUntilNote: (time: string) => string;
  contactRequired: string;
  reservedBadge: string;
  reservedUntil: (time: string) => string;
  mainCourtyard: string;
  upperCourtyard: string;
  stepsBadge: string;
  entrance: string;
  restroom: string;
  spacesTitle: string;
  mapHint: string;
  legendRoofed: string;
  legendOpen: string;
  legendGlass: string;
  legendBed: string;
  amenitiesLabel: string;
}

const STRINGS: Record<Lang, ReserveStrings> = {
  fa: {
    title: 'رزرو تخت',
    subtitle: 'جایگاه خود را کنار موسیقی انتخاب کنید',
    stage: 'صحنهٔ موسیقی',
    floorPlan: 'نقشهٔ طبقه',
    beds: 'تخت‌ها',
    slotsLabel: 'ساعت حضور',
    guestsLabel: 'تعداد نفرات',
    capacityUnit: 'نفره',
    guestsUnit: 'نفر',
    confirm: 'تأیید رزرو',
    close: 'بستن',
    successTitle: 'رزرو ثبت شد',
    successNote: 'منتظرتان هستیم',
    backHome: 'بازگشت به فروشگاه',
    guestNameLabel: 'نام مهمان',
    guestPhoneLabel: 'شماره تماس',
    stayQuestion: 'بیشتر از یک ساعت می‌مانید؟',
    yesLonger: 'بله، بیشتر می‌مانم',
    noShort: 'نه، حدود یک ساعت',
    depositLabel: 'بیعانه',
    depositNote: (amount) => `بیعانه ${amount} — پرداخت در محل هنگام حضور`,
    holdUntilNote: (time) => `تخت تا ساعت ${time} برای شما نگاه داشته می‌شود`,
    contactRequired: 'نام و شماره تماس برای ثبت رزرو الزامی است',
    reservedBadge: 'رزرو شده',
    reservedUntil: (time) => `برای ساعت ${time}`,
    mainCourtyard: 'حیاط اصلی',
    upperCourtyard: 'حیاط دوم',
    stepsBadge: 'دو پله بالاتر',
    entrance: 'درب ورودی',
    restroom: 'سرویس بهداشتی',
    spacesTitle: 'آلاچیق‌ها و تخت‌ها',
    mapHint: 'روی هر فضا بزنید تا عکس‌هایش را ببینید و رزرو کنید',
    legendRoofed: 'مسقف کاه‌گلی',
    legendOpen: 'باز رو به حیاط',
    legendGlass: 'شیشه‌ای',
    legendBed: 'تخت سنتی',
    amenitiesLabel: 'ویژگی‌ها',
  },
  en: {
    title: 'Reserve a Bed',
    subtitle: 'Pick your spot next to the music',
    stage: 'Music Stage',
    floorPlan: 'Floor Plan',
    beds: 'Beds',
    slotsLabel: 'Arrival time',
    guestsLabel: 'Guests',
    capacityUnit: 'seats',
    guestsUnit: 'guests',
    confirm: 'Confirm reservation',
    close: 'Close',
    successTitle: 'Reservation confirmed',
    successNote: 'We are looking forward to hosting you',
    backHome: 'Back to storefront',
    guestNameLabel: 'Guest name',
    guestPhoneLabel: 'Phone number',
    stayQuestion: 'Staying longer than an hour?',
    yesLonger: 'Yes, staying longer',
    noShort: 'No, about an hour',
    depositLabel: 'Deposit',
    depositNote: (amount) => `Deposit ${amount} — pay at arrival`,
    holdUntilNote: (time) => `Your table is held until ${time}`,
    contactRequired: 'Name and phone are required to reserve',
    reservedBadge: 'Reserved',
    reservedUntil: (time) => `until ${time}`,
    mainCourtyard: 'Main Courtyard',
    upperCourtyard: 'Upper Courtyard',
    stepsBadge: 'Two steps up',
    entrance: 'Entrance',
    restroom: 'Restroom',
    spacesTitle: 'Gazebos & Beds',
    mapHint: 'Tap any space to see its photos and reserve it',
    legendRoofed: 'Roofed adobe',
    legendOpen: 'Open-air',
    legendGlass: 'Glass cabin',
    legendBed: 'Traditional bed',
    amenitiesLabel: 'Amenities',
  },
};

export function getReserveStrings(lang: Lang): ReserveStrings {
  return STRINGS[lang];
}
