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
