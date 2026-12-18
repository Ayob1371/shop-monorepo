import { Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import type { JournalVoucherDTO } from '../domain/types';
import { FinanceService } from './finance.service';
import {
  ShopAccountingAccountMappingService,
  type AccountingAccountRole,
} from './shop-accounting-account-mapping.service';

type FinalizedSalePayload = {
  eventVersion: 1 | 2 | 3;
  shopId: string;
  branchId?: string | null;
  orderId: string;
  status: string;
  currencyCode: string | null;
  amountUnit: 'RIAL' | 'TOMAN' | null;
  finalizedAt: string;
  subtotal: string;
  tax: string;
  total: string;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPrice: string;
    discount?: string;
    discountAmount?: string;
    taxCode?: string | null;
    taxRate?: string | null;
    subtotalAmount?: string | null;
    taxAmount?: string | null;
    totalAmount?: string | null;
  }>;
};

function parseNonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value)) {
    throw new DomainError(`Finalized sale has an invalid ${field} amount.`, 'INVALID_SALE_EVENT');
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new DomainError(`Finalized sale ${field} exceeds the supported integer range.`, 'INVALID_SALE_AMOUNT');
  }
  return parsed;
}

function parsePayload(value: unknown): FinalizedSalePayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('Finalized sale event payload is invalid.', 'INVALID_SALE_EVENT');
  }
  const payload = value as Record<string, unknown>;
  if (
    (payload.eventVersion !== 1 && payload.eventVersion !== 2 && payload.eventVersion !== 3) ||
    typeof payload.shopId !== 'string' || !payload.shopId ||
    typeof payload.orderId !== 'string' || !payload.orderId ||
    payload.status !== 'COMPLETED' ||
    (typeof payload.currencyCode !== 'string' || !payload.currencyCode.trim()) ||
    (payload.amountUnit !== 'RIAL' && payload.amountUnit !== 'TOMAN') ||
    typeof payload.finalizedAt !== 'string' ||
    !Array.isArray(payload.items) || payload.items.length === 0
  ) {
    throw new DomainError('Finalized sale event is missing required accounting data.', 'INVALID_SALE_EVENT');
  }
  const finalizedAt = new Date(payload.finalizedAt);
  if (!Number.isFinite(finalizedAt.getTime())) {
    throw new DomainError('Finalized sale event date is invalid.', 'INVALID_SALE_EVENT');
  }
  return payload as unknown as FinalizedSalePayload;
}

/**
 * Version 2 may be emitted by older/unpriced order writers with all item
 * snapshots NULL. That remains valid for header-level sale posting, but a
 * partially populated or internally inconsistent line snapshot is rejected.
 * Credit-note generation must additionally require every line to have evidence.
 */
function validateV2LineSnapshots(payload: FinalizedSalePayload): void {
  if (payload.eventVersion !== 2 && payload.eventVersion !== 3) return;

  let subtotalSum = 0;
  let taxSum = 0;
  let totalSum = 0;
  let populatedLines = 0;

  for (const [index, item] of payload.items.entries()) {
    if (
      typeof item.id !== 'string' || !item.id ||
      typeof item.productId !== 'string' || !item.productId ||
      !Number.isSafeInteger(item.quantity) || item.quantity <= 0
    ) {
      throw new DomainError(`Finalized sale item ${index + 1} has invalid identity or quantity.`, 'INVALID_SALE_EVENT');
    }
    const unitPrice = parseNonNegativeInteger(item.unitPrice, `items[${index}].unitPrice`);
    const discount = parseNonNegativeInteger(item.discountAmount, `items[${index}].discountAmount`);
    if (!Number.isSafeInteger(unitPrice * item.quantity) || discount > unitPrice * item.quantity) {
      throw new DomainError(`Finalized sale item ${index + 1} has an invalid discount.`, 'INVALID_SALE_LINE_TOTALS');
    }

    const snapshotValues = [item.taxCode, item.taxRate, item.subtotalAmount, item.taxAmount, item.totalAmount];
    const hasAnySnapshot = snapshotValues.some(value => value !== null && value !== undefined);
    if (!hasAnySnapshot) continue;
    if (
      typeof item.taxCode !== 'string' || !item.taxCode.trim() ||
      typeof item.taxRate !== 'string' || !/^(0|[1-9]\d*)(\.\d+)?$/.test(item.taxRate) ||
      !Number.isFinite(Number(item.taxRate)) ||
      Number(item.taxRate) < 0 ||
      item.subtotalAmount == null || item.taxAmount == null || item.totalAmount == null
    ) {
      throw new DomainError(`Finalized sale item ${index + 1} has incomplete tax or amount evidence.`, 'INCOMPLETE_SALE_LINE_SNAPSHOT');
    }

    const lineSubtotal = parseNonNegativeInteger(item.subtotalAmount, `items[${index}].subtotalAmount`);
    const lineTax = parseNonNegativeInteger(item.taxAmount, `items[${index}].taxAmount`);
    const lineTotal = parseNonNegativeInteger(item.totalAmount, `items[${index}].totalAmount`);
    const gross = unitPrice * item.quantity;
    const rate = Number(item.taxRate);
    const rateBasisPoints = Math.round(rate * 10000);
    if (
      lineSubtotal !== gross - discount ||
      !Number.isFinite(rate) || rate < 0 || rate > 1 ||
      !Number.isSafeInteger(rateBasisPoints) ||
      Math.abs(rate - rateBasisPoints / 10000) > 1e-10
    ) {
      throw new DomainError(`Finalized sale item ${index + 1} does not match its price, discount, or tax policy.`, 'INVALID_SALE_LINE_TOTALS');
    }
    const expectedTax = Math.floor(lineSubtotal / 10000) * rateBasisPoints
      + Math.floor(((lineSubtotal % 10000) * rateBasisPoints + 5000) / 10000);
    if (
      lineTax !== expectedTax ||
      lineSubtotal + lineTax !== lineTotal ||
      !Number.isSafeInteger(lineSubtotal + lineTax)
    ) {
      throw new DomainError(`Finalized sale item ${index + 1} has inconsistent totals.`, 'INVALID_SALE_LINE_TOTALS');
    }

    subtotalSum += lineSubtotal;
    taxSum += lineTax;
    totalSum += lineTotal;
    populatedLines += 1;
  }

  // NULL on every line means this order writer has not yet captured verified
  // line-level pricing/tax evidence. Do not invent it from header totals.
  if (populatedLines === 0) return;
  if (populatedLines !== payload.items.length) {
    throw new DomainError('Finalized sale mixes priced and unpriced item snapshots.', 'INCOMPLETE_SALE_LINE_SNAPSHOT');
  }
  const headerSubtotal = parseNonNegativeInteger(payload.subtotal, 'subtotal');
  const headerTax = parseNonNegativeInteger(payload.tax, 'tax');
  const headerTotal = parseNonNegativeInteger(payload.total, 'total');
  if (
    !Number.isSafeInteger(subtotalSum + taxSum) ||
    subtotalSum !== headerSubtotal ||
    taxSum !== headerTax ||
    totalSum !== headerTotal
  ) {
    throw new DomainError('Finalized sale line snapshots do not reconcile to order totals.', 'INVALID_SALE_LINE_TOTALS');
  }
}

export class OrderSaleAccountingService {
  private readonly mappings: ShopAccountingAccountMappingService;
  private readonly finance: FinanceService;

  constructor(private readonly prisma: PrismaClient, finance?: FinanceService) {
    this.mappings = new ShopAccountingAccountMappingService(prisma);
    this.finance = finance ?? new FinanceService(prisma);
  }

  async createDraftFromFinalizedEvent(
    shopId: string,
    eventId: string,
    userId: string,
  ): Promise<JournalVoucherDTO> {
    const event = await this.prisma.domainEvent.findUnique({ where: { id: eventId } });
    if (!event || event.eventName !== 'ORDER_FINALIZED') {
      throw new DomainError('Finalized order event was not found.', 'SALE_EVENT_NOT_FOUND');
    }

    const payload = parsePayload(event.payload);
    if (payload.shopId !== shopId) {
      throw new DomainError('Sale event does not belong to this shop.', 'SALE_EVENT_FORBIDDEN');
    }
    if (!payload.amountUnit) {
      throw new DomainError('Sale amount unit is unknown; accounting draft cannot be generated.', 'UNKNOWN_AMOUNT_UNIT');
    }
    if (payload.currencyCode !== 'IRR') {
      throw new DomainError('Only IRR sales can be converted to the current rial ledger.', 'UNSUPPORTED_SALE_CURRENCY');
    }

    const subtotal = parseNonNegativeInteger(payload.subtotal, 'subtotal');
    const tax = parseNonNegativeInteger(payload.tax, 'tax');
    const total = parseNonNegativeInteger(payload.total, 'total');
    if (subtotal <= 0 || total <= 0 || !new Prisma.Decimal(subtotal).plus(tax).equals(total)) {
      throw new DomainError('Sale subtotal, tax, and total are inconsistent or non-postable.', 'INVALID_SALE_TOTALS');
    }

    validateV2LineSnapshots(payload);

    // Version 2 captures a discount on every finalized line. Preserve it as a
    // contra-revenue debit so gross sales and discounts remain separately
    // reportable; legacy version 1 keeps its historical net-revenue treatment.
    let grossSales = subtotal;
    let discountTotal = 0;
    if (payload.eventVersion === 2 || payload.eventVersion === 3) {
      grossSales = 0;
      for (const [index, item] of payload.items.entries()) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
          throw new DomainError(`Finalized sale item ${index + 1} has invalid quantity.`, 'INVALID_SALE_EVENT');
        }
        const unitPrice = parseNonNegativeInteger(item.unitPrice, `items[${index}].unitPrice`);
        const discount = parseNonNegativeInteger(item.discountAmount, `items[${index}].discountAmount`);
        const lineGross = unitPrice * item.quantity;
        if (!Number.isSafeInteger(lineGross) || discount > lineGross) {
          throw new DomainError(`Finalized sale item ${index + 1} has an invalid gross or discount.`, 'INVALID_SALE_LINE_TOTALS');
        }
        grossSales += lineGross;
        discountTotal += discount;
        if (!Number.isSafeInteger(grossSales) || !Number.isSafeInteger(discountTotal)) {
          throw new DomainError('Finalized sale gross sales or discounts exceed the supported range.', 'INVALID_SALE_AMOUNT');
        }
      }
      if (grossSales - discountTotal !== subtotal) {
        throw new DomainError('Finalized sale line discounts do not reconcile to the net subtotal.', 'INVALID_SALE_TOTALS');
      }
    }

    const roles: AccountingAccountRole[] = ['ACCOUNTS_RECEIVABLE', 'SALES_REVENUE'];
    if (discountTotal > 0) roles.push('SALES_DISCOUNTS');
    if (tax > 0) roles.push('TAX_PAYABLE');
    const mappedIds = await this.mappings.resolveRequired(shopId, roles);
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { id: { in: Object.values(mappedIds) }, shopId, isActive: true, allowPosting: true, archivedAt: null },
      select: { id: true, code: true },
    });
    const codeById = new Map(accounts.map(account => [account.id, account.code]));
    const accountCode = (role: AccountingAccountRole): string => {
      const code = codeById.get(mappedIds[role]);
      if (!code) throw new DomainError(`Mapped ledger account for ${role} is unavailable.`, 'ACCOUNTING_MAPPING_STALE');
      return code;
    };

    const entries = [
      { accountCode: accountCode('ACCOUNTS_RECEIVABLE'), debit: total, credit: 0 },
      ...(discountTotal > 0
        ? [{ accountCode: accountCode('SALES_DISCOUNTS'), debit: discountTotal, credit: 0 }]
        : []),
      { accountCode: accountCode('SALES_REVENUE'), debit: 0, credit: grossSales },
      ...(tax > 0 ? [{ accountCode: accountCode('TAX_PAYABLE'), debit: 0, credit: tax }] : []),
    ];

    return this.finance.createVoucher({
      date: new Date(payload.finalizedAt),
      branchId: payload.branchId ?? null,
      amountUnit: payload.amountUnit,
      description: `ثبت فروش سفارش ${payload.orderId}`,
      reference: payload.orderId,
      sourceType: 'ORDER_SALE',
      sourceId: payload.orderId,
      sourceEventId: event.id,
      idempotencyKey: `order-sale:${payload.orderId}:${event.id}`,
      entries,
    }, shopId, userId);
  }
}
