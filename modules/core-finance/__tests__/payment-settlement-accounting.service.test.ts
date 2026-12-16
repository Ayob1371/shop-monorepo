import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { FinanceService } from '../services/finance.service';
import { PaymentSettlementAccountingService } from '../services/payment-settlement-accounting.service';

function setup(overrides: Record<string, unknown> = {}) {
  const payment = {
    id: 'PAYMENT_1', shopId: 'SHOP_A', status: 'CAPTURED', currencyCode: 'IRR',
    amountUnit: 'TOMAN', amount: new Prisma.Decimal(98100), financialAccountId: 'CASH_1',
    capturedAt: new Date('2026-12-16T11:00:00.000Z'),
    financialAccount: {
      id: 'CASH_1', shopId: 'SHOP_A', currencyCode: 'IRR', isActive: true,
      chartOfAccount: { id: 'COA_CASH', code: '101', shopId: 'SHOP_A', type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
    },
    allocations: [{
      id: 'ALLOC_1', amountUnit: 'TOMAN', allocatedAmount: new Prisma.Decimal(98100),
      order: { id: 'ORDER_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' },
    }],
    ...overrides,
  };
  const paymentFindFirst = vi.fn().mockResolvedValue(payment);
  const movementFindFirst = vi.fn().mockResolvedValue({
    id: 'MOVEMENT_1', status: 'POSTED', movementType: 'RECEIVE',
    fromFinancialAccountId: null, toFinancialAccountId: 'CASH_1',
    amount: new Prisma.Decimal(98100), amountUnit: 'TOMAN', currencyCode: 'IRR',
    referenceType: 'PAYMENT', referenceId: 'PAYMENT_1', occurredAt: payment.capturedAt,
  });
  const saleVoucherFindFirst = vi.fn().mockResolvedValue({ id: 'SALE_VOUCHER_1', sourceType: 'ORDER_SALE', sourceId: 'ORDER_1', amountUnit: 'TOMAN', status: 'POSTED' });
  const accountFindFirst = vi.fn().mockResolvedValue({ code: '1201' });
  const mappingFindMany = vi.fn().mockResolvedValue([{
    role: 'ACCOUNTS_RECEIVABLE',
    chartOfAccount: { id: 'COA_AR', type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null },
  }]);
  const createVoucher = vi.fn().mockResolvedValue({ id: 'SETTLEMENT_VOUCHER_1', status: 'DRAFT' });
  const prisma = {
    payment: { findFirst: paymentFindFirst },
    treasuryMovement: { findFirst: movementFindFirst },
    journalVoucher: { findFirst: saleVoucherFindFirst },
    chartOfAccount: { findFirst: accountFindFirst },
    shopAccountingAccountMapping: { findMany: mappingFindMany },
  } as unknown as PrismaClient;
  const finance = { createVoucher } as unknown as FinanceService;
  return { service: new PaymentSettlementAccountingService(prisma, finance), paymentFindFirst, movementFindFirst, saleVoucherFindFirst, accountFindFirst, mappingFindMany, createVoucher };
}

describe('PaymentSettlementAccountingService', () => {
  it('creates a draft settlement voucher that debits the destination asset and credits receivables', async () => {
    const { service, createVoucher } = setup();
    await service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A');
    expect(createVoucher).toHaveBeenCalledWith(expect.objectContaining({
      amountUnit: 'TOMAN',
      sourceType: 'PAYMENT_SETTLEMENT',
      sourceId: 'PAYMENT_1',
      sourceEventId: 'MOVEMENT_1',
      idempotencyKey: 'payment-settlement:PAYMENT_1:MOVEMENT_1',
      entries: [
        { accountCode: '101', debit: 98100, credit: 0 },
        { accountCode: '1201', debit: 0, credit: 98100 },
      ],
    }), 'SHOP_A', 'USER_A');
  });

  it('rejects a payment without complete allocation before creating a voucher', async () => {
    const { service, createVoucher } = setup({
      allocations: [{ amountUnit: 'TOMAN', allocatedAmount: new Prisma.Decimal(90000),
        order: { id: 'ORDER_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' } }],
    });
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'PAYMENT_ALLOCATION_INCOMPLETE' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects an allocation when the related order sale voucher is missing', async () => {
    const { service, saleVoucherFindFirst, createVoucher } = setup();
    saleVoucherFindFirst.mockResolvedValue(null);
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALE_VOUCHER_REQUIRED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });



  it('rejects a draft sale voucher until the sale has been posted', async () => {
    const { service, saleVoucherFindFirst, createVoucher } = setup();
    saleVoucherFindFirst.mockResolvedValue({
      id: 'SALE_VOUCHER_1', sourceType: 'ORDER_SALE', sourceId: 'ORDER_1',
      amountUnit: 'TOMAN', status: 'DRAFT',
    });
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALE_VOUCHER_REQUIRED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects a sale voucher whose amount unit differs from the payment allocation', async () => {
    const { service, saleVoucherFindFirst, createVoucher } = setup();
    saleVoucherFindFirst.mockResolvedValue({
      id: 'SALE_VOUCHER_1', sourceType: 'ORDER_SALE', sourceId: 'ORDER_1', amountUnit: 'RIAL', status: 'POSTED',
    });
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALE_VOUCHER_REQUIRED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('supports one captured payment allocated across multiple completed orders', async () => {
    const { service, saleVoucherFindFirst, createVoucher } = setup({
      amount: new Prisma.Decimal(98100),
      allocations: [
        { id: 'ALLOC_1', amountUnit: 'TOMAN', allocatedAmount: new Prisma.Decimal(40000),
          order: { id: 'ORDER_1', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' } },
        { id: 'ALLOC_2', amountUnit: 'TOMAN', allocatedAmount: new Prisma.Decimal(58100),
          order: { id: 'ORDER_2', shopId: 'SHOP_A', currencyCode: 'IRR', amountUnit: 'TOMAN', status: 'COMPLETED' } },
      ],
    });
    saleVoucherFindFirst.mockImplementation(async ({ where }: { where: { sourceId: string } }) => ({
      id: `SALE_${where.sourceId}`, sourceType: 'ORDER_SALE', sourceId: where.sourceId, amountUnit: 'TOMAN', status: 'POSTED',
    }));
    await service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A');
    expect(saleVoucherFindFirst).toHaveBeenCalledTimes(2);
    expect(createVoucher).toHaveBeenCalledWith(expect.objectContaining({
      entries: [
        { accountCode: '101', debit: 98100, credit: 0 },
        { accountCode: '1201', debit: 0, credit: 98100 },
      ],
    }), 'SHOP_A', 'USER_A');
  });

  it('rejects mismatched treasury movement', async () => {
    const { service, movementFindFirst, createVoucher } = setup();
    movementFindFirst.mockResolvedValue({ id: 'MOVEMENT_1', status: 'POSTED', amount: new Prisma.Decimal(1) });
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'TREASURY_MOVEMENT_INVALID' });
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects non-captured payments', async () => {
    const { service, createVoucher } = setup({ status: 'PENDING' });
    await expect(service.createDraftFromCapturedPayment('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'PAYMENT_NOT_CAPTURED' });
    expect(createVoucher).not.toHaveBeenCalled();
  });
});
