export interface OriginalSaleLineEvidence {
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  subtotalAmount: number;
  taxCode: string;
  taxRate: string;
  taxAmount: number;
  totalAmount: number;
}

export interface PriorSalesReturnAllocation {
  quantity: number;
  discountAmount: number | null;
  subtotalAmount: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
}

export interface SalesReturnLineSnapshot {
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  subtotalAmount: number;
  taxCode: string;
  taxRate: string;
  taxAmount: number;
  totalAmount: number;
}

/** Round a cumulative proportional allocation half-up using integer arithmetic only. */
function allocateCumulative(total: number, quantity: number, originalQuantity: number): number {
  const numerator = BigInt(total) * BigInt(quantity);
  const denominator = BigInt(originalQuantity);
  const two = BigInt(2);
  return Number((numerator * two + denominator) / (denominator * two));
}

function requireSafeInteger(value: number, label: string, allowZero = true): number {
  if (!Number.isSafeInteger(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new RangeError(`${label} must be a supported ${allowZero ? 'non-negative' : 'positive'} integer amount.`);
  }
  return value;
}

/**
 * Allocates an approved partial return from immutable original-sale evidence.
 * Cumulative allocation makes multiple partial returns add up exactly to the
 * original line amounts, without per-request rounding drift.
 */
export function calculateSalesReturnLineSnapshot(input: {
  original: OriginalSaleLineEvidence;
  returnQuantity: number;
  priorReturns?: PriorSalesReturnAllocation[];
}): SalesReturnLineSnapshot {
  const { original, returnQuantity } = input;
  const priorReturns = input.priorReturns ?? [];

  requireSafeInteger(original.quantity, 'Original quantity', false);
  requireSafeInteger(returnQuantity, 'Return quantity', false);
  const unitPrice = requireSafeInteger(original.unitPrice, 'Original unit price');
  const discountAmount = requireSafeInteger(original.discountAmount, 'Original discount');
  const subtotalAmount = requireSafeInteger(original.subtotalAmount, 'Original subtotal');
  const taxAmount = requireSafeInteger(original.taxAmount, 'Original tax');
  const totalAmount = requireSafeInteger(original.totalAmount, 'Original total');

  if (typeof original.taxCode !== 'string' || !original.taxCode.trim() ||
      typeof original.taxRate !== 'string' || !original.taxRate.trim()) {
    throw new RangeError('Original sale tax code and rate evidence are required.');
  }
  const taxRate = Number(original.taxRate);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1 ||
      !/^\d+(\.\d{1,6})?$/.test(original.taxRate)) {
    throw new RangeError('Original sale tax rate evidence is invalid.');
  }

  const grossAmount = unitPrice * original.quantity;
  if (!Number.isSafeInteger(grossAmount) || discountAmount > grossAmount ||
      subtotalAmount !== grossAmount - discountAmount ||
      totalAmount !== subtotalAmount + taxAmount) {
    throw new RangeError('Original sale line amounts do not reconcile.');
  }

  let priorQuantity = 0;
  let priorDiscount = 0;
  let priorSubtotal = 0;
  let priorTax = 0;
  let priorTotal = 0;
  for (const prior of priorReturns) {
    requireSafeInteger(prior.quantity, 'Previously returned quantity', false);
    if (prior.discountAmount === null || prior.subtotalAmount === null ||
        prior.taxAmount === null || prior.totalAmount === null) {
      throw new RangeError('Previously approved returns must have complete monetary snapshots.');
    }
    priorQuantity += prior.quantity;
    priorDiscount += requireSafeInteger(prior.discountAmount, 'Previously returned discount');
    priorSubtotal += requireSafeInteger(prior.subtotalAmount, 'Previously returned subtotal');
    priorTax += requireSafeInteger(prior.taxAmount, 'Previously returned tax');
    priorTotal += requireSafeInteger(prior.totalAmount, 'Previously returned total');
  }

  const cumulativeQuantity = priorQuantity + returnQuantity;
  if (!Number.isSafeInteger(cumulativeQuantity) || cumulativeQuantity > original.quantity) {
    throw new RangeError('Returned quantity exceeds the original sold quantity.');
  }

  const expectedPrior = {
    gross: allocateCumulative(grossAmount, priorQuantity, original.quantity),
    discount: allocateCumulative(discountAmount, priorQuantity, original.quantity),
    subtotal: allocateCumulative(subtotalAmount, priorQuantity, original.quantity),
    tax: allocateCumulative(taxAmount, priorQuantity, original.quantity),
    total: allocateCumulative(totalAmount, priorQuantity, original.quantity),
  };
  if (priorDiscount !== expectedPrior.discount ||
      priorSubtotal !== expectedPrior.subtotal ||
      priorTax !== expectedPrior.tax ||
      priorTotal !== expectedPrior.total ||
      priorSubtotal !== expectedPrior.gross - priorDiscount ||
      priorTotal !== priorSubtotal + priorTax) {
    throw new RangeError('previously approved return snapshots do not reconcile to the original sale.');
  }

  const current = {
    gross: allocateCumulative(grossAmount, cumulativeQuantity, original.quantity) - expectedPrior.gross,
    discount: allocateCumulative(discountAmount, cumulativeQuantity, original.quantity) - priorDiscount,
    subtotal: allocateCumulative(subtotalAmount, cumulativeQuantity, original.quantity) - priorSubtotal,
    tax: allocateCumulative(taxAmount, cumulativeQuantity, original.quantity) - priorTax,
    total: allocateCumulative(totalAmount, cumulativeQuantity, original.quantity) - priorTotal,
  };
  if (current.subtotal !== current.gross - current.discount ||
      current.total !== current.subtotal + current.tax ||
      Object.values(current).some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new RangeError('Calculated return line amounts do not reconcile.');
  }

  return {
    quantity: returnQuantity,
    unitPrice,
    discountAmount: current.discount,
    subtotalAmount: current.subtotal,
    taxCode: original.taxCode,
    taxRate: original.taxRate,
    taxAmount: current.tax,
    totalAmount: current.total,
  };
}
