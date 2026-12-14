import { convertAmountUnitForDisplay, type AmountUnit } from './amount-unit';

export interface AmountDocumentLine {
  unitPrice: number;
}

export interface AmountDocument {
  amountUnit: AmountUnit | null;
  displayAmountUnit?: AmountUnit | null;
  subtotal: number;
  tax: number;
  total: number;
  lines: AmountDocumentLine[];
}

/**
 * Create a presentation-only copy of a document in another amount unit.
 * The source document is never mutated. Unknown legacy units fail closed.
 */
export function convertAmountDocumentForDisplay<T extends AmountDocument>(
  document: T,
  targetUnit: AmountUnit,
): T | null {
  if (document.amountUnit === null) return null;

  const convert = (amount: number) =>
    convertAmountUnitForDisplay(amount, document.amountUnit, targetUnit);

  const subtotal = convert(document.subtotal);
  const tax = convert(document.tax);
  const total = convert(document.total);
  const lines = document.lines.map((line) => ({
    ...line,
    unitPrice: convert(line.unitPrice),
  }));

  if (
    subtotal === null ||
    tax === null ||
    total === null ||
    lines.some((line) => line.unitPrice === null)
  ) {
    return null;
  }

  return {
    ...document,
    amountUnit: targetUnit,
    displayAmountUnit: targetUnit,
    subtotal,
    tax,
    total,
    lines: lines.map((line) => ({
      ...line,
      unitPrice: line.unitPrice as number,
    })),
  } as T;
}
