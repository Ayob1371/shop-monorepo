import { AmountUnit, Prisma, RefundStatus, TreasuryMovementStatus, TreasuryMovementType, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import type { JournalVoucherDTO } from '../domain/types';
import { FinanceService } from './finance.service';
import { ShopAccountingAccountMappingService } from './shop-accounting-account-mapping.service';

/**
 * Journals the cash/treasury leg of a completed refund only.
 * Sales returns, tax reversal and inventory/COGS reversal are separate
 * documents and are deliberately not inferred from payment allocations.
 */
export class RefundSettlementAccountingService {
  private readonly finance: FinanceService;
  private readonly mappings: ShopAccountingAccountMappingService;

  constructor(private readonly prisma: PrismaClient, finance?: FinanceService) {
    this.finance = finance ?? new FinanceService(prisma);
    this.mappings = new ShopAccountingAccountMappingService(prisma);
  }

  async createDraftFromCompletedRefund(shopId: string, refundId: string, userId: string): Promise<JournalVoucherDTO> {
    const refund = await this.prisma.refund.findFirst({
      where: { id: refundId, shopId },
      include: {
        payment: {
          include: {
            financialAccount: { include: { chartOfAccount: { select: { id: true, code: true, shopId: true, type: true, isActive: true, allowPosting: true, archivedAt: true } } } },
          },
        },
        allocations: {
          include: {
            paymentAllocation: {
              include: {
                order: {
                  select: {
                    id: true,
                    shopId: true,
                    currencyCode: true,
                    amountUnit: true,
                    status: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!refund) throw new DomainError('Refund was not found.', 'REFUND_NOT_FOUND');
    if (refund.status !== RefundStatus.COMPLETED) {
      throw new DomainError('Only completed refunds can be journalized.', 'REFUND_NOT_COMPLETED');
    }
    const payment = refund.payment;
    if (refund.currencyCode !== 'IRR' || !refund.amountUnit ||
        payment.currencyCode !== refund.currencyCode || payment.amountUnit !== refund.amountUnit) {
      throw new DomainError('Refund and source payment must have the same verified IRR amount unit.', 'UNSUPPORTED_REFUND_CURRENCY');
    }
    if (!payment.financialAccount || !payment.financialAccount.isActive ||
        payment.financialAccount.shopId !== shopId || payment.financialAccount.currencyCode !== refund.currencyCode) {
      throw new DomainError('The source payment financial account is unavailable or mismatched.', 'REFUND_FINANCIAL_ACCOUNT_INVALID');
    }
    const ledgerAccount = payment.financialAccount.chartOfAccount;
    if (!ledgerAccount || ledgerAccount.shopId !== shopId || ledgerAccount.type !== 'ASSET' ||
        !ledgerAccount.isActive || !ledgerAccount.allowPosting || ledgerAccount.archivedAt !== null) {
      throw new DomainError('The refund financial account must link to an active, postable asset ledger account.', 'PAYMENT_LEDGER_MAPPING_MISSING');
    }
    if (refund.allocations.length === 0) {
      throw new DomainError('Refund order allocations are required for settlement journalization.', 'REFUND_ALLOCATION_REQUIRED');
    }

    let allocatedTotal = new Prisma.Decimal(0);
    for (const allocation of refund.allocations) {
      const source = allocation.paymentAllocation;
      const order = source.order;
      if (!order || order.shopId !== shopId || order.status !== 'COMPLETED' ||
          order.currencyCode !== refund.currencyCode || order.amountUnit !== refund.amountUnit ||
          source.shopId !== shopId || source.paymentId !== payment.id ||
          allocation.amountUnit !== source.amountUnit || source.amountUnit !== refund.amountUnit ||
          !allocation.amount.isInteger() || allocation.amount.lte(0)) {
        throw new DomainError('Refund allocation has an unknown or mismatched source order or amount unit.', 'INVALID_REFUND_ALLOCATION');
      }
      const saleVoucher = await this.prisma.journalVoucher.findFirst({
        where: { shopId, sourceType: 'ORDER_SALE', sourceId: order.id, status: 'POSTED', amountUnit: refund.amountUnit },
        select: { id: true },
      });
      if (!saleVoucher) {
        throw new DomainError('A posted sale voucher in the same amount unit is required for every refunded order.', 'SALE_VOUCHER_REQUIRED');
      }
      allocatedTotal = allocatedTotal.plus(allocation.amount);
    }
    if (!refund.amount.isInteger() || !allocatedTotal.equals(refund.amount)) {
      throw new DomainError('Refund allocations must exactly equal the refund amount.', 'INVALID_REFUND_ALLOCATION');
    }
    const amount = refund.amount.toNumber();
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new DomainError('Refund amount exceeds the supported ledger integer range.', 'INVALID_PAYMENT_AMOUNT');
    }

    const movement = await this.prisma.treasuryMovement.findFirst({
      where: { shopId, idempotencyKey: `refund-completion:${refund.id}` },
      select: {
        id: true, status: true, movementType: true, fromFinancialAccountId: true,
        toFinancialAccountId: true, amount: true, amountUnit: true, currencyCode: true,
        referenceType: true, referenceId: true, occurredAt: true,
      },
    });
    if (!movement || movement.status !== TreasuryMovementStatus.POSTED ||
        movement.movementType !== TreasuryMovementType.PAY ||
        movement.fromFinancialAccountId !== payment.financialAccountId ||
        movement.toFinancialAccountId !== null || !movement.amount.equals(refund.amount) ||
        movement.amountUnit !== refund.amountUnit || movement.currencyCode !== refund.currencyCode ||
        movement.referenceType !== 'REFUND' || movement.referenceId !== refund.id) {
      throw new DomainError('A matching posted treasury payout is required before refund settlement journalization.', 'REFUND_TREASURY_MOVEMENT_INVALID');
    }

    const mapped = await this.mappings.resolveRequired(shopId, ['ACCOUNTS_RECEIVABLE']);
    const receivable = await this.prisma.chartOfAccount.findFirst({
      where: { id: mapped.ACCOUNTS_RECEIVABLE, shopId, type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
      select: { code: true },
    });
    if (!receivable) throw new DomainError('Accounts receivable mapping is unavailable.', 'ACCOUNTING_MAPPING_STALE');

    return this.finance.createVoucher({
      date: refund.completedAt ?? movement.occurredAt,
      amountUnit: refund.amountUnit as AmountUnit,
      description: `ثبت تسویه پرداخت استرداد ${refund.id}`,
      reference: refund.id,
      sourceType: 'REFUND_SETTLEMENT',
      sourceId: refund.id,
      sourceEventId: movement.id,
      idempotencyKey: `refund-settlement:${refund.id}:${movement.id}`,
      entries: [
        { accountCode: receivable.code, debit: amount, credit: 0 },
        { accountCode: ledgerAccount.code, debit: 0, credit: amount },
      ],
    }, shopId, userId);
  }
}
