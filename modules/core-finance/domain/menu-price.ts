import { AmountUnit, toCanonicalRial } from './amount-unit';

/**
 * MenuItem.price is a legacy Decimal with no persisted unit metadata.
 * Callers must supply an explicit, trusted unit before using it in a new
 * financial snapshot. Never infer the unit from UI labels or shop defaults.
 */
export function resolveMenuPriceToCanonicalRial(
  amount: number,
  unit: AmountUnit | null | undefined,
): number {
  if (unit !== 'RIAL' && unit !== 'TOMAN') {
    throw new Error('Menu price unit is unknown; the price must be reviewed before checkout');
  }

  return toCanonicalRial(amount, unit);
}
