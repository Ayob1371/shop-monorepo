import { Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import type { JournalVoucherDTO } from '../domain/types';
import { FinanceService } from './finance.service';
import {
  ShopAccountingAccountMappingService,
  type AccountingAccountRole,
} from './shop-accounting-account-mapping.service';

type FinalizedSalePayload = {
  eventVersion: 1 | 2;
  shopId: string;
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
  if (typeof value !== 'string' || !/^(0|[1-9]\\d*)$/.test(value)) {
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
    (payload.eventVersion !== 1 && payload.eventVersion !== 2) ||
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

    const roles: AccountingAccountRole[] = ['ACCOUNTS_RECEIVABLE', 'SALES_REVENUE'];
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
      { accountCode: accountCode('SALES_REVENUE'), debit: 0, credit: subtotal },
      ...(tax > 0 ? [{ accountCode: accountCode('TAX_PAYABLE'), debit: 0, credit: tax }] : []),
    ];

    return this.finance.createVoucher({
      date: new Date(payload.finalizedAt),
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
