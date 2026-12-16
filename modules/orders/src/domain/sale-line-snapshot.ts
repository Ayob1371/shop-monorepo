/**
 * Produces immutable, integer-denominated line evidence for finalized sales.
 *
 * The current restaurant order flow applies the existing 9% VAT assumption.
 * Keep that policy explicit here; changing tax policy must be a separate,
 * audited configuration change rather than a silent rewrite of old orders.
 */
export interface SaleLineInput {
  productId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  notes?: string | null;
}

export interface SaleLineSnapshot extends SaleLineInput {
  taxCode: string;
  taxRate: string;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export interface SaleSnapshotTotals {
  lines: SaleLineSnapshot[];
  subtotal: number;
  tax: number;
  total: number;
}

const TAX_CODE = 'VAT9';
const TAX_RATE_BASIS_POINTS = 900;
const TAX_RATE = '0.09';
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

/** Uses integer arithmetic so line-level tax rounding is deterministic. */
export function buildSaleLineSnapshots(lines: SaleLineInput[]): SaleSnapshotTotals {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new RangeError('A sale must contain at least one line.');
  }

  let subtotalTotal = 0;
  let taxTotal = 0;
  const snapshots = lines.map((line) => {
    if (
      !line.productId ||
      !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
      !Number.isSafeInteger(line.unitPrice) || line.unitPrice < 0 ||
      !Number.isSafeInteger(line.discount) || line.discount < 0
    ) {
      throw new RangeError('Sale line identity, quantity, price, or discount is invalid.');
    }

    if (line.unitPrice > MAX_SAFE / line.quantity) {
      throw new RangeError('Sale line gross exceeds the supported range.');
    }
    const gross = line.unitPrice * line.quantity;
    const discount = line.discount;
    if (discount > gross) {
      throw new RangeError('Sale line gross or discount exceeds the supported range.');
    }
    const subtotal = gross - discount;
    // Split quotient/remainder so the intermediate multiplication stays safe.
    const tax = Math.floor(subtotal / 10000) * TAX_RATE_BASIS_POINTS
      + Math.floor(((subtotal % 10000) * TAX_RATE_BASIS_POINTS + 5000) / 10000);
    const total = subtotal + tax;
    if (!Number.isSafeInteger(total)) {
      throw new RangeError('Sale line total exceeds the supported range.');
    }

    subtotalTotal += subtotal;
    taxTotal += tax;
    if (!Number.isSafeInteger(subtotalTotal) || !Number.isSafeInteger(taxTotal)) {
      throw new RangeError('Sale totals exceed the supported range.');
    }
    return {
      ...line,
      taxCode: TAX_CODE,
      taxRate: TAX_RATE,
      subtotalAmount: subtotal,
      taxAmount: tax,
      totalAmount: total,
    };
  });

  const total = subtotalTotal + taxTotal;
  if (!Number.isSafeInteger(total)) {
    throw new RangeError('Sale totals exceed the supported range.');
  }
  return {
    lines: snapshots,
    subtotal: subtotalTotal,
    tax: taxTotal,
    total,
  };
}
