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
  },
};

export function getReserveStrings(lang: Lang): ReserveStrings {
  return STRINGS[lang];
}
