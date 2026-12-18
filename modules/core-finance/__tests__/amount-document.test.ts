import { describe, expect, it } from 'vitest';
import { convertAmountDocumentForDisplay } from '../domain/amount-document';

describe('amount document display conversion', () => {
  const tomanDocument = {
    id: 'order-1',
    amountUnit: 'TOMAN' as const,
    displayAmountUnit: 'TOMAN' as const,
    subtotal: 12_500,
    tax: 1_125,
    total: 13_625,
    lines: [
      { name: 'Meal', quantity: 2, unitPrice: 6_250 },
      { name: 'Drink', quantity: 1, unitPrice: 0 },
    ],
  };

  it('converts totals and line prices from toman to rial without mutating source', () => {
    const result = convertAmountDocumentForDisplay(tomanDocument, 'RIAL');

    expect(result).toEqual({
      ...tomanDocument,
      amountUnit: 'RIAL',
      displayAmountUnit: 'RIAL',
      subtotal: 125_000,
      tax: 11_250,
      total: 136_250,
      lines: [
        { name: 'Meal', quantity: 2, unitPrice: 62_500 },
        { name: 'Drink', quantity: 1, unitPrice: 0 },
      ],
    });
    expect(tomanDocument.amountUnit).toBe('TOMAN');
    expect(tomanDocument.total).toBe(13_625);
    expect(tomanDocument.lines[0]?.unitPrice).toBe(6_250);
  });

  it('converts rial to toman and preserves fractional display values', () => {
    const rialDocument = {
      ...tomanDocument,
      amountUnit: 'RIAL' as const,
      subtotal: 101,
      tax: 9,
      total: 110,
      lines: [{ name: 'Item', quantity: 1, unitPrice: 101 }],
    };

    const result = convertAmountDocumentForDisplay(rialDocument, 'TOMAN');

    expect(result?.subtotal).toBe(10.1);
    expect(result?.tax).toBe(0.9);
    expect(result?.total).toBe(11);
    expect(result?.lines[0]?.unitPrice).toBe(10.1);
    expect(result?.amountUnit).toBe('TOMAN');
  });

  it('returns a copy when the target unit is already the source unit', () => {
    const result = convertAmountDocumentForDisplay(tomanDocument, 'TOMAN');

    expect(result).toEqual(tomanDocument);
    expect(result).not.toBe(tomanDocument);
    expect(result?.lines).not.toBe(tomanDocument.lines);
  });

  it('fails closed for legacy documents with an unknown unit', () => {
    const legacyDocument = { ...tomanDocument, amountUnit: null };

    expect(convertAmountDocumentForDisplay(legacyDocument, 'RIAL')).toBeNull();
  });

  it('rejects invalid numeric amounts instead of producing a misleading receipt', () => {
    const invalidDocument = { ...tomanDocument, total: Number.NaN };

    expect(() => convertAmountDocumentForDisplay(invalidDocument, 'RIAL')).toThrow(RangeError);
  });
});
