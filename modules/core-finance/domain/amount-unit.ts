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
 * Terminal boundary: the caller must provide canonical rial, not a value
 * whose unit is inferred from UI settings. This function never multiplies.
 */
export function toTerminalRialAmount(canonicalRial: number): number {
  if (!Number.isSafeInteger(canonicalRial) || canonicalRial <= 0) {
    throw new RangeError('Terminal amount must be a positive safe integer in rial');
  }
  return canonicalRial;
}
