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
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/** Uses integer arithmetic so line-level tax rounding is deterministic. */
export function buildSaleLineSnapshots(lines: SaleLineInput[]): SaleSnapshotTotals {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new RangeError('A sale must contain at least one line.');
  }

  let subtotalTotal = 0n;
  let taxTotal = 0n;
  const snapshots = lines.map((line) => {
    if (
      !line.productId ||
      !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
      !Number.isSafeInteger(line.unitPrice) || line.unitPrice < 0 ||
      !Number.isSafeInteger(line.discount) || line.discount < 0
    ) {
      throw new RangeError('Sale line identity, quantity, price, or discount is invalid.');
    }

    const gross = BigInt(line.unitPrice) * BigInt(line.quantity);
    const discount = BigInt(line.discount);
    if (gross > MAX_SAFE || discount > gross) {
      throw new RangeError('Sale line gross or discount exceeds the supported range.');
    }
    const subtotal = gross - discount;
    const tax = (subtotal * BigInt(TAX_RATE_BASIS_POINTS) + 5000n) / 10000n;
    const total = subtotal + tax;
    if (total > MAX_SAFE) {
      throw new RangeError('Sale line total exceeds the supported range.');
    }

    subtotalTotal += subtotal;
    taxTotal += tax;
    return {
      ...line,
      taxCode: TAX_CODE,
      taxRate: TAX_RATE,
      subtotalAmount: Number(subtotal),
      taxAmount: Number(tax),
      totalAmount: Number(total),
    };
  });

  const total = subtotalTotal + taxTotal;
  if (subtotalTotal > MAX_SAFE || taxTotal > MAX_SAFE || total > MAX_SAFE) {
    throw new RangeError('Sale totals exceed the supported range.');
  }
  return {
    lines: snapshots,
    subtotal: Number(subtotalTotal),
    tax: Number(taxTotal),
    total: Number(total),
  };
}
