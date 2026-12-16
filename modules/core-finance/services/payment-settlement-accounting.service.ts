import { AmountUnit, PaymentRecordStatus, Prisma, TreasuryMovementStatus, TreasuryMovementType, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import type { JournalVoucherDTO } from '../domain/types';
import { FinanceService } from './finance.service';
import { ShopAccountingAccountMappingService } from './shop-accounting-account-mapping.service';

export class PaymentSettlementAccountingService {
  private readonly finance: FinanceService;
  private readonly mappings: ShopAccountingAccountMappingService;

  constructor(private readonly prisma: PrismaClient, finance?: FinanceService) {
    this.finance = finance ?? new FinanceService(prisma);
    this.mappings = new ShopAccountingAccountMappingService(prisma);
  }

  async createDraftFromCapturedPayment(shopId: string, paymentId: string, userId: string): Promise<JournalVoucherDTO> {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, shopId },
      include: {
        allocations: { include: { order: { select: { id: true, shopId: true, currencyCode: true, amountUnit: true, status: true } } } },
        financialAccount: { include: { chartOfAccount: { select: { id: true, code: true, shopId: true, type: true, isActive: true, allowPosting: true, archivedAt: true } } } },
      },
    });
    if (!payment) throw new DomainError('Payment was not found.', 'PAYMENT_NOT_FOUND');
    if (payment.status !== PaymentRecordStatus.CAPTURED && payment.status !== PaymentRecordStatus.PARTIALLY_REFUNDED && payment.status !== PaymentRecordStatus.REFUNDED) {
      throw new DomainError('Only captured payments can be journalized as settlements.', 'PAYMENT_NOT_CAPTURED');
    }
    if (payment.currencyCode !== 'IRR' || !payment.amountUnit) {
      throw new DomainError('Only IRR payments with a verified Rial/Toman unit are supported.', 'UNSUPPORTED_PAYMENT_CURRENCY');
    }
    if (!payment.financialAccount || !payment.financialAccount.isActive ||
        payment.financialAccount.shopId !== shopId || payment.financialAccount.currencyCode !== payment.currencyCode) {
      throw new DomainError('Payment destination financial account is unavailable or mismatched.', 'PAYMENT_FINANCIAL_ACCOUNT_INVALID');
    }
    const ledgerAccount = payment.financialAccount.chartOfAccount;
    if (!ledgerAccount || ledgerAccount.shopId !== shopId || ledgerAccount.type !== 'ASSET' ||
        !ledgerAccount.isActive || !ledgerAccount.allowPosting || ledgerAccount.archivedAt !== null) {
      throw new DomainError('Destination financial account must be linked to an active, postable asset ledger account.', 'PAYMENT_LEDGER_MAPPING_MISSING');
    }
    if (payment.allocations.length === 0) {
      throw new DomainError('Payment has no order allocations; customer-credit accounting is not enabled yet.', 'PAYMENT_ALLOCATION_INCOMPLETE');
    }

    let allocatedTotal = new Prisma.Decimal(0);
    for (const allocation of payment.allocations) {
      if (!allocation.order || allocation.order.shopId !== shopId ||
          allocation.order.currencyCode !== payment.currencyCode ||
          allocation.order.amountUnit !== payment.amountUnit ||
          allocation.amountUnit !== payment.amountUnit ||
          allocation.order.status !== 'COMPLETED' ||
          !allocation.allocatedAmount.isInteger() || allocation.allocatedAmount.lte(0)) {
        throw new DomainError('Payment allocation has an unknown, invalid, or mismatched order amount.', 'PAYMENT_ALLOCATION_INVALID');
      }
      const saleVoucher = await this.prisma.journalVoucher.findFirst({
        where: { shopId, sourceType: 'ORDER_SALE', sourceId: allocation.order.id, status: 'POSTED' },
        select: { id: true, sourceType: true, sourceId: true, amountUnit: true, status: true },
      });
      if (!saleVoucher || saleVoucher.sourceType !== 'ORDER_SALE' ||
          saleVoucher.sourceId !== allocation.order.id ||
          saleVoucher.amountUnit !== allocation.amountUnit || saleVoucher.status !== 'POSTED') {
        throw new DomainError(
          'A matching sale voucher with the same amount unit must exist before its payment can be journalized.',
          'SALE_VOUCHER_REQUIRED',
        );
      }
      allocatedTotal = allocatedTotal.plus(allocation.allocatedAmount);
    }
    if (!payment.amount.isInteger() || !allocatedTotal.equals(payment.amount)) {
      throw new DomainError('Payment amount must be fully and exactly allocated to its orders before journalization.', 'PAYMENT_ALLOCATION_INCOMPLETE');
    }
    const amount = payment.amount.toNumber();
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new DomainError('Payment amount exceeds the supported ledger integer range.', 'INVALID_PAYMENT_AMOUNT');
    }

    const movement = await this.prisma.treasuryMovement.findFirst({
      where: { shopId, idempotencyKey: `payment-capture:${payment.id}` },
      select: {
        id: true, status: true, movementType: true, fromFinancialAccountId: true,
        toFinancialAccountId: true, amount: true, amountUnit: true, currencyCode: true,
        referenceType: true, referenceId: true, occurredAt: true,
      },
    });
    if (!movement || movement.status !== TreasuryMovementStatus.POSTED ||
        movement.movementType !== TreasuryMovementType.RECEIVE ||
        movement.fromFinancialAccountId !== null ||
        movement.toFinancialAccountId !== payment.financialAccountId ||
        !movement.amount.equals(payment.amount) || movement.amountUnit !== payment.amountUnit ||
        movement.currencyCode !== payment.currencyCode || movement.referenceType !== 'PAYMENT' ||
        movement.referenceId !== payment.id) {
      throw new DomainError('A matching posted treasury receipt is required before settlement journalization.', 'TREASURY_MOVEMENT_INVALID');
    }

    const mapped = await this.mappings.resolveRequired(shopId, ['ACCOUNTS_RECEIVABLE']);
    const receivable = await this.prisma.chartOfAccount.findFirst({
      where: { id: mapped.ACCOUNTS_RECEIVABLE, shopId, type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
      select: { code: true },
    });
    if (!receivable) throw new DomainError('Accounts receivable mapping is unavailable.', 'ACCOUNTING_MAPPING_STALE');

    return this.finance.createVoucher({
      date: payment.capturedAt ?? movement.occurredAt,
      amountUnit: payment.amountUnit as AmountUnit,
      description: `ثبت تسویه دریافت پرداخت ${payment.id}`,
      reference: payment.id,
      sourceType: 'PAYMENT_SETTLEMENT',
      sourceId: payment.id,
      sourceEventId: movement.id,
      idempotencyKey: `payment-settlement:${payment.id}:${movement.id}`,
      entries: [
        { accountCode: ledgerAccount.code, debit: amount, credit: 0 },
        { accountCode: receivable.code, debit: 0, credit: amount },
      ],
    }, shopId, userId);
  }
}
