import { describe, expect, it } from 'vitest';
import { assertSaleLineSnapshotsReconcile, applyOrderDiscountToSaleLineSnapshots, buildSaleLineSnapshots } from '../domain/sale-line-snapshot';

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


  it('accepts a complete line snapshot that reconciles to the sale header', () => {
    expect(assertSaleLineSnapshotsReconcile(
      { subtotal: 90000, tax: 8100, total: 98100 },
      [{
        productId: 'MENU_A', quantity: 2, unitPrice: 50000, discount: 10000,
        taxCode: 'VAT9', taxRate: '0.09',
        subtotalAmount: 90000, taxAmount: 8100, totalAmount: 98100,
      }],
    )).toBe(true);
  });

  it('allows fully absent legacy snapshots but rejects partial snapshots', () => {
    expect(assertSaleLineSnapshotsReconcile(
      { subtotal: 100, tax: 9, total: 109 },
      [{ productId: 'OLD', quantity: 1, unitPrice: 100, discount: 0 }],
    )).toBe(false);

    expect(() => assertSaleLineSnapshotsReconcile(
      { subtotal: 100, tax: 9, total: 109 },
      [{
        productId: 'NEW', quantity: 1, unitPrice: 100, discount: 0,
        taxCode: 'VAT9', taxRate: '0.09',
      }],
    )).toThrow(RangeError);
  });

  it('rejects line evidence that no longer matches the order header or discount', () => {
    const line = {
      productId: 'MENU_A', quantity: 2, unitPrice: 50000, discount: 10000,
      taxCode: 'VAT9', taxRate: '0.09',
      subtotalAmount: 90000, taxAmount: 8100, totalAmount: 98100,
    };
    expect(() => assertSaleLineSnapshotsReconcile(
      { subtotal: 89000, tax: 8100, total: 97100 }, [line],
    )).toThrow(RangeError);
    expect(() => assertSaleLineSnapshotsReconcile(
      { subtotal: 90000, tax: 8100, total: 98100 }, [{ ...line, discount: 9000 }],
    )).toThrow(RangeError);
  });
});


describe('applyOrderDiscountToSaleLineSnapshots', () => {
  it('allocates the discount deterministically and recalculates each line tax', () => {
    const original = buildSaleLineSnapshots([
      { productId: 'A', quantity: 1, unitPrice: 10000, discount: 0 },
      { productId: 'B', quantity: 1, unitPrice: 20000, discount: 0 },
      { productId: 'C', quantity: 1, unitPrice: 30000, discount: 0 },
    ]);
    const result = applyOrderDiscountToSaleLineSnapshots(original.lines, 10000);
    expect(result.lines.map((line) => line.discount)).toEqual([1667, 3333, 5000]);
    expect(result.subtotal).toBe(50000);
    expect(result.tax).toBe(4500);
    expect(result.total).toBe(54500);
    expect(result.lines.reduce((sum, line) => sum + line.discount, 0)).toBe(10000);
  });

  it('rejects discounts beyond subtotal and incomplete snapshots', () => {
    const original = buildSaleLineSnapshots([
      { productId: 'A', quantity: 1, unitPrice: 100, discount: 0 },
    ]);
    expect(() => applyOrderDiscountToSaleLineSnapshots(original.lines, 101)).toThrow(RangeError);
    expect(() => applyOrderDiscountToSaleLineSnapshots(
      [{ ...original.lines[0], taxAmount: null }], 10,
    )).toThrow(RangeError);
  });
});
