import type { TableRefContract } from '@contracts';

/**
 * The canonical registry of physical dining surfaces (beds & cabins).
 * dine-in owns the table domain; the POS desk (map, check-in) and the
 * print gallery consume this list through the module door — adding one
 * entry here updates every surface at once. displayName is the label
 * rendered on cards and printed menus.
 */
export const DINE_IN_TABLES: readonly TableRefContract[] = [
  { kind: 'bed', refId: 'bed-1', displayName: 'تخت ۱' },
  { kind: 'bed', refId: 'bed-2', displayName: 'تخت ۲' },
  { kind: 'bed', refId: 'bed-3', displayName: 'تخت ۳' },
  { kind: 'bed', refId: 'bed-4', displayName: 'تخت ۴' },
  { kind: 'cabin', refId: 'cabin-1', displayName: 'کابین ۱' },
  { kind: 'cabin', refId: 'cabin-2', displayName: 'کابین ۲' },
];
