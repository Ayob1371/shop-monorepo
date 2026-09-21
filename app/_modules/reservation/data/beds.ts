/**
 * Bed/booking content contract — the admin panel will own these values
 * (photos, positions, capacities, schedule); the UI renders the SHAPE.
 */

import type { BedContract, ZoneContract, ZoneId } from '@contracts';

export type { ZoneId };

export type ZoneView = ZoneContract;

export const ZONES: ZoneView[] = [
  { id: 'stage', fa: 'کنار صحنه', en: 'Stage-side' },
  { id: 'window', fa: 'پنجره', en: 'By the window' },
  { id: 'garden', fa: 'حیاط', en: 'Garden' },
];

export type BedView = BedContract;

export const BEDS: BedView[] = [
  { id: 'b1', capacity: 4, zone: 'stage', nameFa: 'تخت ۱', nameEn: 'Bed 1', x: 16, y: 50 },
  { id: 'b2', capacity: 4, zone: 'stage', nameFa: 'تخت ۲', nameEn: 'Bed 2', x: 38, y: 50 },
  { id: 'b3', capacity: 6, zone: 'window', nameFa: 'تخت ۳', nameEn: 'Bed 3', x: 62, y: 50 },
  { id: 'b4', capacity: 6, zone: 'window', nameFa: 'تخت ۴', nameEn: 'Bed 4', x: 84, y: 50 },
  { id: 'b5', capacity: 8, zone: 'garden', nameFa: 'تخت ۵', nameEn: 'Bed 5', x: 27, y: 80 },
  { id: 'b6', capacity: 8, zone: 'garden', nameFa: 'تخت ۶', nameEn: 'Bed 6', x: 73, y: 80 },
];

/** DEMO slots — the admin schedule replaces these after the melt. */
export const TIME_SLOTS: readonly string[] = ['19:00', '20:30', '22:00'] as const;
