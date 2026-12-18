import { describe, expect, it } from 'vitest';
import { calculateSalesReturnLineSnapshot } from '../services/sales-return-line-snapshot';

const original = {
  quantity: 3,
  unitPrice: 100,
  discountAmount: 2,
  subtotalAmount: 298,
  taxCode: 'VAT9',
  taxRate: '0.09',
  taxAmount: 27,
  totalAmount: 325,
};

describe('calculateSalesReturnLineSnapshot', () => {
  it('copies the exact original line amounts for a full return', () => {
    expect(calculateSalesReturnLineSnapshot({ original, returnQuantity: 3 })).toEqual({
      quantity: 3,
      unitPrice: 100,
      discountAmount: 2,
      subtotalAmount: 298,
      taxCode: 'VAT9',
      taxRate: '0.09',
      taxAmount: 27,
      totalAmount: 325,
    });
  });

  it('allocates repeated partial returns cumulatively without losing rounding remainders', () => {
    const first = calculateSalesReturnLineSnapshot({ original, returnQuantity: 1 });
    const second = calculateSalesReturnLineSnapshot({
      original,
      returnQuantity: 1,
      priorReturns: [first],
    });
    const third = calculateSalesReturnLineSnapshot({
      original,
      returnQuantity: 1,
      priorReturns: [first, second],
    });

    expect([first, second, third].reduce((sum, line) => sum + line.discountAmount, 0)).toBe(original.discountAmount);
    expect([first, second, third].reduce((sum, line) => sum + line.subtotalAmount, 0)).toBe(original.subtotalAmount);
    expect([first, second, third].reduce((sum, line) => sum + line.taxAmount, 0)).toBe(original.taxAmount);
    expect([first, second, third].reduce((sum, line) => sum + line.totalAmount, 0)).toBe(original.totalAmount);
  });

  it('rejects missing original tax evidence instead of guessing it', () => {
    expect(() => calculateSalesReturnLineSnapshot({
      original: { ...original, taxCode: '' },
      returnQuantity: 1,
    })).toThrow(/tax code and rate evidence/);
  });

  it('rejects an original sale line whose monetary snapshots do not reconcile', () => {
    expect(() => calculateSalesReturnLineSnapshot({
      original: { ...original, taxAmount: 26 },
      returnQuantity: 1,
    })).toThrow(/do not reconcile/);
  });

  it('rejects returns that exceed the original quantity', () => {
    expect(() => calculateSalesReturnLineSnapshot({
      original,
      returnQuantity: 2,
      priorReturns: [{ quantity: 2, discountAmount: 1, subtotalAmount: 199, taxAmount: 18, totalAmount: 217 }],
    })).toThrow(/exceeds the original sold quantity/);
  });

  it('rejects previously approved return snapshots that do not match cumulative allocation', () => {
    expect(() => calculateSalesReturnLineSnapshot({
      original,
      returnQuantity: 1,
      priorReturns: [{ quantity: 1, discountAmount: 0, subtotalAmount: 99, taxAmount: 9, totalAmount: 108 }],
    })).toThrow(/previously approved return snapshots/);
  });
});
