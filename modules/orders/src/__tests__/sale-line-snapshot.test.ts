import { describe, expect, it } from 'vitest';
import { buildSaleLineSnapshots } from '../domain/sale-line-snapshot';

describe('buildSaleLineSnapshots', () => {
  it('captures per-line subtotal, tax and total with deterministic integer rounding', () => {
    const result = buildSaleLineSnapshots([
      { productId: 'MENU_A', quantity: 2, unitPrice: 50000, discount: 10000 },
      { productId: 'MENU_B', quantity: 1, unitPrice: 10001, discount: 0 },
    ]);

    expect(result).toEqual({
      lines: [
        {
          productId: 'MENU_A', quantity: 2, unitPrice: 50000, discount: 10000,
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: 90000, taxAmount: 8100, totalAmount: 98100,
        },
        {
          productId: 'MENU_B', quantity: 1, unitPrice: 10001, discount: 0,
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: 10001, taxAmount: 900, totalAmount: 10901,
        },
      ],
      subtotal: 100001,
      tax: 9000,
      total: 109001,
    });
  });

  it('supports an explicit zero-tax policy without inventing tax', () => {
    const result = buildSaleLineSnapshots(
      [{ productId: 'EXEMPT', quantity: 1, unitPrice: 12500, discount: 0 }],
      { taxCode: 'EXEMPT', rateBasisPoints: 0 },
    );

    expect(result.lines[0]).toMatchObject({
      taxCode: 'EXEMPT', taxRate: '0',
      subtotalAmount: 12500, taxAmount: 0, totalAmount: 12500,
    });
    expect(result.tax).toBe(0);
  });

  it('uses the supplied rate and rounds each line independently', () => {
    const result = buildSaleLineSnapshots(
      [{ productId: 'MENU_A', quantity: 1, unitPrice: 10001, discount: 0 }],
      { taxCode: 'VAT15', rateBasisPoints: 1500 },
    );

    expect(result.lines[0]).toMatchObject({
      taxCode: 'VAT15', taxRate: '0.15',
      subtotalAmount: 10001, taxAmount: 1500, totalAmount: 11501,
    });
  });

  it('rejects invalid tax policies', () => {
    expect(() => buildSaleLineSnapshots(
      [{ productId: 'MENU_A', quantity: 1, unitPrice: 100, discount: 0 }],
      { taxCode: 'BAD', rateBasisPoints: 10001 },
    )).toThrow(RangeError);
  });

  it('rejects unsafe values and discounts larger than the line gross', () => {
    expect(() => buildSaleLineSnapshots([
      { productId: 'MENU_A', quantity: 2, unitPrice: 10, discount: 21 },
    ])).toThrow(RangeError);

    expect(() => buildSaleLineSnapshots([
      { productId: 'MENU_A', quantity: Number.MAX_SAFE_INTEGER, unitPrice: 2, discount: 0 },
    ])).toThrow(RangeError);
  });

  it('rejects an empty sale', () => {
    expect(() => buildSaleLineSnapshots([])).toThrow(RangeError);
  });
});
