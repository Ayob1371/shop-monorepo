import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { FinanceService } from '../services/finance.service';
import { RefundSettlementAccountingService } from '../services/refund-settlement-accounting.service';

function setup(overrides: Record<string, unknown> = {}) {
  const refund = {
    id: 'REFUND_1', shopId: 'SHOP_A', status: 'COMPLETED', currencyCode: 'IRR',
    amountUnit: 'TOMAN', amount: new Prisma.Decimal(25000),
    completedAt: new Date('2026-12-16T12:00:00.000Z'),
    payment: {
      id: 'PAYMENT_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN',
      financialAccountId: 'CASH_1',
      financialAccount: {
        id: 'CASH_1', shopId: 'SHOP_A', currencyCode: 'IRR', isActive: true,
        chartOfAccount: { id: 'COA_CASH', code: '101', shopId: 'SHOP_A', type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
      },
    },
    allocations: [{
      amountUnit: 'TOMAN', amount: new Prisma.Decimal(25000),
      paymentAllocation: {
        shopId: 'SHOP_A', paymentId: 'PAYMENT_1', amountUnit: 'TOMAN',
        order: { id: 'ORDER_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' },
      },
    }],
    ...overrides,
  };
  const refundFindFirst = vi.fn().mockResolvedValue(refund);
  const movementFindFirst = vi.fn().mockResolvedValue({
    id: 'REFUND_MOVEMENT_1', status: 'POSTED', movementType: 'PAY',
    fromFinancialAccountId: 'CASH_1', toFinancialAccountId: null,
    amount: new Prisma.Decimal(25000), amountUnit: 'TOMAN', currencyCode: 'IRR',
    referenceType: 'REFUND', referenceId: 'REFUND_1', occurredAt: refund.completedAt,
  });
  const saleVoucherFindFirst = vi.fn().mockResolvedValue({ id: 'SALE_1' });
  const accountFindFirst = vi.fn().mockResolvedValue({ code: '1201' });
  const mappingFindMany = vi.fn().mockResolvedValue([{
    role: 'ACCOUNTS_RECEIVABLE',
    chartOfAccount: { id: 'COA_AR', type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
  }]);
  const createVoucher = vi.fn().mockResolvedValue({ id: 'REFUND_SETTLEMENT_VOUCHER', status: 'DRAFT' });
  const prisma = {
    refund: { findFirst: refundFindFirst },
    treasuryMovement: { findFirst: movementFindFirst },
    journalVoucher: { findFirst: saleVoucherFindFirst },
    chartOfAccount: { findFirst: accountFindFirst },
    shopAccountingAccountMapping: { findMany: mappingFindMany },
  } as unknown as PrismaClient;
  const finance = { createVoucher } as unknown as FinanceService;
  return { service: new RefundSettlementAccountingService(prisma, finance), refundFindFirst, movementFindFirst, saleVoucherFindFirst, createVoucher };
}

describe('RefundSettlementAccountingService', () => {
  it('creates a draft reversing the cash settlement leg without inventing revenue or tax entries', async () => {
    const { service, createVoucher } = setup();
    await service.createDraftFromCompletedRefund('SHOP_A', 'REFUND_1', 'USER_A');
    expect(createVoucher).toHaveBeenCalledWith(expect.objectContaining({
      amountUnit: 'TOMAN',
      sourceType: 'REFUND_SETTLEMENT',
      sourceId: 'REFUND_1',
      sourceEventId: 'REFUND_MOVEMENT_1',
      idempotencyKey: 'refund-settlement:REFUND_1:REFUND_MOVEMENT_1',
      entries: [
        { accountCode: '1201', debit: 25000, credit: 0 },
        { accountCode: '101', debit: 0, credit: 25000 },
      ],
    }), 'SHOP_A', 'USER_A');
  });

  it('rejects a refund that is not completed', async () => {
    const { service, createVoucher } = setup({ status: 'REQUESTED' });
    await expect(service.createDraftFromCompletedRefund('SHOP_A', 'REFUND_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'REFUND_NOT_COMPLETED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects mismatched treasury payout', async () => {
    const { service, movementFindFirst, createVoucher } = setup();
    movementFindFirst.mockResolvedValue({ id: 'REFUND_MOVEMENT_1', status: 'POSTED', amount: new Prisma.Decimal(1) });
    await expect(service.createDraftFromCompletedRefund('SHOP_A', 'REFUND_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'REFUND_TREASURY_MOVEMENT_INVALID' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects incomplete refund allocations', async () => {
    const { service, createVoucher } = setup({
      allocations: [{ amountUnit: 'TOMAN', amount: new Prisma.Decimal(20000),
        paymentAllocation: { shopId: 'SHOP_A', paymentId: 'PAYMENT_1', amountUnit: 'TOMAN',
          order: { id: 'ORDER_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' } } }],
    });
    await expect(service.createDraftFromCompletedRefund('SHOP_A', 'REFUND_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects a refund when no posted sale voucher exists for its order', async () => {
    const { service, saleVoucherFindFirst, createVoucher } = setup();
    saleVoucherFindFirst.mockResolvedValue(null);
    await expect(service.createDraftFromCompletedRefund('SHOP_A', 'REFUND_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALE_VOUCHER_REQUIRED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });
});
