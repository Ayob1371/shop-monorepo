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


export interface SaleSnapshotHeader {
  subtotal: number;
  tax: number;
  total: number;
}

export interface SaleLineSnapshotEvidence {
  productId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxCode?: string | null;
  taxRate?: string | number | null;
  subtotalAmount?: string | number | null;
  taxAmount?: string | number | null;
  totalAmount?: string | number | null;
}

/**
 * Validates persisted line evidence before a sale is finalized.
 * Legacy orders with no line snapshots remain readable; mixed or inconsistent
 * evidence fails closed so accounting never receives a misleading event.
 */
export function assertSaleLineSnapshotsReconcile(
  header: SaleSnapshotHeader,
  lines: SaleLineSnapshotEvidence[],
): boolean {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new RangeError('A finalized sale must contain at least one line.');
  }

  const populated = lines.filter((line) =>
    [line.taxCode, line.taxRate, line.subtotalAmount, line.taxAmount, line.totalAmount]
      .some((value) => value !== null && value !== undefined),
  ).length;

  if (populated === 0) return false;
  if (populated !== lines.length) {
    throw new RangeError('Sale contains a mixture of priced and unpriced line snapshots.');
  }

  let subtotalSum = 0;
  let taxSum = 0;
  let totalSum = 0;

  for (const line of lines) {
    if (
      !line.productId ||
      !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
      !Number.isSafeInteger(line.unitPrice) || line.unitPrice < 0 ||
      !Number.isSafeInteger(line.discount) || line.discount < 0 ||
      typeof line.taxCode !== 'string' || !line.taxCode.trim()
    ) {
      throw new RangeError('Sale line snapshot identity or base amounts are invalid.');
    }

    const gross = line.unitPrice * line.quantity;
    if (!Number.isSafeInteger(gross) || line.discount > gross) {
      throw new RangeError('Sale line gross or discount is invalid.');
    }
    const expectedSubtotal = gross - line.discount;
    const rate = Number(line.taxRate);
    const rateBasisPoints = Math.round(rate * 10000);
    if (
      !Number.isFinite(rate) || rate < 0 || rate > 1 ||
      !Number.isSafeInteger(rateBasisPoints) ||
      Math.abs(rate - rateBasisPoints / 10000) > 1e-10
    ) {
      throw new RangeError('Sale line tax rate is invalid.');
    }

    const lineSubtotal = Number(line.subtotalAmount);
    const lineTax = Number(line.taxAmount);
    const lineTotal = Number(line.totalAmount);
    if (
      !Number.isSafeInteger(lineSubtotal) ||
      !Number.isSafeInteger(lineTax) ||
      !Number.isSafeInteger(lineTotal) ||
      lineSubtotal !== expectedSubtotal
    ) {
      throw new RangeError('Sale line amounts do not match quantity, price, and discount.');
    }

    const expectedTax = Math.floor(lineSubtotal / 10000) * rateBasisPoints
      + Math.floor(((lineSubtotal % 10000) * rateBasisPoints + 5000) / 10000);
    if (lineTax !== expectedTax || lineTotal !== lineSubtotal + lineTax) {
      throw new RangeError('Sale line tax or total does not match its stored tax policy.');
    }

    subtotalSum += lineSubtotal;
    taxSum += lineTax;
    totalSum += lineTotal;
    if (
      !Number.isSafeInteger(subtotalSum) ||
      !Number.isSafeInteger(taxSum) ||
      !Number.isSafeInteger(totalSum)
    ) {
      throw new RangeError('Sale line aggregate exceeds the supported range.');
    }
  }

  if (
    !Number.isSafeInteger(header.subtotal) ||
    !Number.isSafeInteger(header.tax) ||
    !Number.isSafeInteger(header.total) ||
    subtotalSum !== header.subtotal ||
    taxSum !== header.tax ||
    totalSum !== header.total
  ) {
    throw new RangeError('Sale line snapshots do not reconcile to the order header.');
  }

  return true;
}


/**
 * Applies an order-level discount to already-priced lines without losing the
 * original tax policy. The discount is apportioned by each line's current
 * taxable subtotal; largest remainders receive the final minor units.
 */
export function applyOrderDiscountToSaleLineSnapshots(
  lines: SaleLineSnapshotEvidence[],
  amount: number,
): SaleSnapshotTotals {
  if (!Array.isArray(lines) || lines.length === 0 ||
      !Number.isSafeInteger(amount) || amount <= 0) {
    throw new RangeError('Order discount or sale lines are invalid.');
  }

  const subtotalByLine = lines.map((line) => Number(line.subtotalAmount));
  if (lines.some((line, index) =>
    typeof line.taxCode !== 'string' || !line.taxCode.trim() ||
    line.taxRate === null || line.taxRate === undefined ||
    line.subtotalAmount === null || line.subtotalAmount === undefined ||
    line.taxAmount === null || line.taxAmount === undefined ||
    line.totalAmount === null || line.totalAmount === undefined ||
    !Number.isSafeInteger(subtotalByLine[index]) || subtotalByLine[index] < 0
  )) {
    throw new RangeError('Order discount requires complete line snapshots.');
  }

  const subtotal = subtotalByLine.reduce((sum, value) => sum + value, 0);
  const existingTax = lines.reduce((sum, line) => sum + Number(line.taxAmount), 0);
  const existingTotal = lines.reduce((sum, line) => sum + Number(line.totalAmount), 0);
  assertSaleLineSnapshotsReconcile(
    { subtotal, tax: existingTax, total: existingTotal },
    lines,
  );
  if (!Number.isSafeInteger(subtotal) || amount > subtotal || subtotal <= 0) {
    throw new RangeError('Order discount exceeds the available line subtotal.');
  }

  const shares = subtotalByLine.map((base, index) => {
    if (base === 0) return { index, amount: 0, remainder: 0 };
    if (amount > Math.floor(MAX_SAFE / base)) {
      throw new RangeError('Order discount allocation exceeds the supported range.');
    }
    const numerator = amount * base;
    return { index, amount: Math.floor(numerator / subtotal), remainder: numerator % subtotal };
  });
  let unallocated = amount - shares.reduce((sum, share) => sum + share.amount, 0);
  const priority = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; i < unallocated; i += 1) priority[i].amount += 1;

  let subtotalTotal = 0;
  let taxTotal = 0;
  const updatedLines = lines.map((line, index) => {
    const rate = Number(line.taxRate);
    const rateBasisPoints = Math.round(rate * 10000);
    const oldDiscount = Number(line.discount);
    if (!Number.isSafeInteger(oldDiscount) || oldDiscount < 0 ||
        !Number.isFinite(rate) || rate < 0 || rate > 1 ||
        Math.abs(rate - rateBasisPoints / 10000) > 1e-10) {
      throw new RangeError('Existing line discount or tax policy is invalid.');
    }
    const discount = oldDiscount + shares[index].amount;
    const lineSubtotal = subtotalByLine[index] - shares[index].amount;
    const tax = Math.floor(lineSubtotal / 10000) * rateBasisPoints
      + Math.floor(((lineSubtotal % 10000) * rateBasisPoints + 5000) / 10000);
    const total = lineSubtotal + tax;
    if (!Number.isSafeInteger(discount) || !Number.isSafeInteger(total)) {
      throw new RangeError('Discounted line amount exceeds the supported range.');
    }
    subtotalTotal += lineSubtotal;
    taxTotal += tax;
    return {
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discount,
      taxCode: line.taxCode as string,
      taxRate: String(line.taxRate),
      subtotalAmount: lineSubtotal,
      taxAmount: tax,
      totalAmount: total,
    };
  });
  const total = subtotalTotal + taxTotal;
  if (!Number.isSafeInteger(subtotalTotal) || !Number.isSafeInteger(taxTotal) ||
      !Number.isSafeInteger(total)) {
    throw new RangeError('Discounted sale totals exceed the supported range.');
  }
  return { lines: updatedLines, subtotal: subtotalTotal, tax: taxTotal, total };
}
