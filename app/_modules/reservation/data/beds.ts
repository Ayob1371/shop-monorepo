/**
 * Reservation-side display enrichment of the canonical dining surfaces.
 * The ids here ARE the refIds of the dine-in registry (single source of
 * the physical space) — capacity/zone/x-y are reservation display data
 * keyed by that canonical id. The admin panel owns these values after
 * the melt.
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
  { id: 'cabin-1', capacity: 2, zone: 'window', nameFa: 'کابین ۱', nameEn: 'Cabin 1', x: 30, y: 18 },
  { id: 'cabin-2', capacity: 2, zone: 'window', nameFa: 'کابین ۲', nameEn: 'Cabin 2', x: 70, y: 18 },
  { id: 'bed-1', capacity: 4, zone: 'stage', nameFa: 'تخت ۱', nameEn: 'Bed 1', x: 16, y: 50 },
  { id: 'bed-2', capacity: 4, zone: 'stage', nameFa: 'تخت ۲', nameEn: 'Bed 2', x: 38, y: 50 },
  { id: 'bed-3', capacity: 6, zone: 'window', nameFa: 'تخت ۳', nameEn: 'Bed 3', x: 62, y: 50 },
  { id: 'bed-4', capacity: 6, zone: 'window', nameFa: 'تخت ۴', nameEn: 'Bed 4', x: 84, y: 50 },
  { id: 'bed-5', capacity: 8, zone: 'garden', nameFa: 'تخت ۵', nameEn: 'Bed 5', x: 27, y: 80 },
  { id: 'bed-6', capacity: 8, zone: 'garden', nameFa: 'تخت ۶', nameEn: 'Bed 6', x: 73, y: 80 },
];

/** DEMO slots — the admin schedule replaces these after the melt. */
export const TIME_SLOTS: readonly string[] = ['19:00', '20:30', '22:00'] as const;
