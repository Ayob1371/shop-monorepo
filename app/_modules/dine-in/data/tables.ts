import type { TableRefContract } from '@contracts';

/**
 * The canonical registry of the REAL physical surfaces of آرام —
 * mapped from the owner's on-site walkthrough (2026-10):
 *
 *  MAIN COURTYARD (entering from the door, right hand side):
 *    WC wall → open-1, open-2 (open-air, facing the courtyard)
 *    → g1 (roofed) → g2 → g3 (L-shaped, attached to g2, facing the
 *    entrance) → g4 + g5 (side by side, attached to g3)
 *    → live-music stage next to g5.
 *    Beds face the stage: bed-1 opposite, bed-2 to its right,
 *    bed-3 + bed-4 behind them, parallel.
 *
 *  UPPER COURTYARD (west of the main hall, two steps up):
 *    glass gazebos gg6, gg7, gg8 on the right,
 *    gg9, gg10, gg11 facing them.
 *
 * dine-in owns the table domain; POS (map, check-in), the print gallery
 * and the reservation module consume this list through module doors —
 * one entry here updates every surface at once. displayName is the
 * label on cards and printed menus.
 */
export const DINE_IN_TABLES: readonly TableRefContract[] = [
  { kind: 'gazebo-open', refId: 'open-1', displayName: 'آلاچیق باز ۱' },
  { kind: 'gazebo-open', refId: 'open-2', displayName: 'آلاچیق باز ۲' },
  { kind: 'gazebo', refId: 'g1', displayName: 'آلاچیق ۱' },
  { kind: 'gazebo', refId: 'g2', displayName: 'آلاچیق ۲' },
  { kind: 'gazebo', refId: 'g3', displayName: 'آلاچیق ۳ (ال)' },
  { kind: 'gazebo', refId: 'g4', displayName: 'آلاچیق ۴' },
  { kind: 'gazebo', refId: 'g5', displayName: 'آلاچیق ۵' },
  { kind: 'glass', refId: 'gg6', displayName: 'آلاچیق شیشه‌ای ۶' },
  { kind: 'glass', refId: 'gg7', displayName: 'آلاچیق شیشه‌ای ۷' },
  { kind: 'glass', refId: 'gg8', displayName: 'آلاچیق شیشه‌ای ۸' },
  { kind: 'glass', refId: 'gg9', displayName: 'آلاچیق شیشه‌ای ۹' },
  { kind: 'glass', refId: 'gg10', displayName: 'آلاچیق شیشه‌ای ۱۰' },
  { kind: 'glass', refId: 'gg11', displayName: 'آلاچیق شیشه‌ای ۱۱' },
  { kind: 'bed', refId: 'bed-1', displayName: 'تخت ۱' },
  { kind: 'bed', refId: 'bed-2', displayName: 'تخت ۲' },
  { kind: 'bed', refId: 'bed-3', displayName: 'تخت ۳' },
  { kind: 'bed', refId: 'bed-4', displayName: 'تخت ۴' },
];
