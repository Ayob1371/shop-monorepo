/**
 * Produces immutable, integer-denominated line evidence for finalized sales.
 *
 * The default preserves the legacy 9% restaurant tax assumption. Callers may
 * supply an explicit policy; a shop-level policy resolver can be wired here
 * without changing the immutable snapshot contract.
 */
export interface SaleLineInput {
  productId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  notes?: string | null;
}

export interface SaleTaxPolicy {
  taxCode: string;
  rateBasisPoints: number;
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

const LEGACY_TAX_POLICY: SaleTaxPolicy = { taxCode: 'VAT9', rateBasisPoints: 900 };
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function decimalRate(rateBasisPoints: number): string {
  return (rateBasisPoints / 10000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

/** Uses integer arithmetic so line-level tax rounding is deterministic. */
export function buildSaleLineSnapshots(
  lines: SaleLineInput[],
  taxPolicy: SaleTaxPolicy = LEGACY_TAX_POLICY,
): SaleSnapshotTotals {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new RangeError('A sale must contain at least one line.');
  }
  if (
    !taxPolicy ||
    typeof taxPolicy.taxCode !== 'string' ||
    !taxPolicy.taxCode.trim() ||
    !Number.isSafeInteger(taxPolicy.rateBasisPoints) ||
    taxPolicy.rateBasisPoints < 0 ||
    taxPolicy.rateBasisPoints > 10000
  ) {
    throw new RangeError('Sale tax policy is invalid.');
  }

  const taxRate = decimalRate(taxPolicy.rateBasisPoints);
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
    const tax = Math.floor(subtotal / 10000) * taxPolicy.rateBasisPoints
      + Math.floor(((subtotal % 10000) * taxPolicy.rateBasisPoints + 5000) / 10000);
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
      taxCode: taxPolicy.taxCode,
      taxRate,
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
