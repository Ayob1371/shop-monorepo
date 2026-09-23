import type { TableRefContract } from '@contracts';

/**
 * The canonical registry of physical dining surfaces (beds & cabins).
 * dine-in owns the table domain; POS (map, check-in), the print gallery
 * and the reservation module consume this list through module doors —
 * one entry here updates every surface at once. displayName is the
 * label on cards and printed menus.
 */
export const DINE_IN_TABLES: readonly TableRefContract[] = [
  { kind: 'bed', refId: 'bed-1', displayName: 'تخت ۱' },
  { kind: 'bed', refId: 'bed-2', displayName: 'تخت ۲' },
  { kind: 'bed', refId: 'bed-3', displayName: 'تخت ۳' },
  { kind: 'bed', refId: 'bed-4', displayName: 'تخت ۴' },
  { kind: 'bed', refId: 'bed-5', displayName: 'تخت ۵' },
  { kind: 'bed', refId: 'bed-6', displayName: 'تخت ۶' },
  { kind: 'cabin', refId: 'cabin-1', displayName: 'کابین ۱' },
  { kind: 'cabin', refId: 'cabin-2', displayName: 'کابین ۲' },
];
