/**
 * Rial is the canonical storage/ledger unit. RIAL and TOMAN are presentation
 * and input units only; never mutate persisted values when the shop setting
 * changes. Card-terminal adapters receive canonical rial only.
 */
export type AmountUnit = 'RIAL' | 'TOMAN';

function assertNonNegativeSafeInteger(amount: number, label: string): void {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
}

/** Convert a user-entered amount into canonical rial exactly once. */
export function toCanonicalRial(amount: number, unit: AmountUnit): number {
  assertNonNegativeSafeInteger(amount, 'Amount');
  if (unit === 'RIAL') return amount;

  const rial = amount * 10;
  if (!Number.isSafeInteger(rial)) {
    throw new RangeError('Converted rial amount exceeds the safe integer range');
  }
  return rial;
}

/** Convert canonical rial into the shop's current display/input unit. */
export function fromCanonicalRial(rial: number, unit: AmountUnit): number {
  assertNonNegativeSafeInteger(rial, 'Canonical rial amount');
  return unit === 'RIAL' ? rial : rial / 10;
}

/**
 * Convert an already-persisted amount between its explicitly recorded unit
 * and a requested display unit. This is a presentation-only bridge for
 * legacy order snapshots; it does not make the value canonical or mutate
 * storage. Unknown source units remain unknown and return null.
 *
 * Decimal amounts are allowed here because existing Decimal order totals
 * and per-unit display conversion can legitimately produce fractional toman.
 */
export function convertAmountUnitForDisplay(
  amount: number,
  sourceUnit: AmountUnit | null | undefined,
  targetUnit: AmountUnit,
): number | null {
  if (sourceUnit !== 'RIAL' && sourceUnit !== 'TOMAN') return null;
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError('Display amount must be a finite non-negative number');
  }
  if (sourceUnit === targetUnit) return amount;

  const converted = sourceUnit === 'TOMAN' ? amount * 10 : amount / 10;
  if (!Number.isFinite(converted)) {
    throw new RangeError('Converted display amount is outside the supported numeric range');
  }
  return converted;
}

/**
 * Terminal boundary: the caller must provide canonical rial, not a value
 * whose unit is inferred from UI settings. This function never multiplies.
 */
export function toTerminalRialAmount(canonicalRial: number): number {
  if (!Number.isSafeInteger(canonicalRial) || canonicalRial <= 0) {
    throw new RangeError('Terminal amount must be a positive safe integer in rial');
  }
  return canonicalRial;
}
