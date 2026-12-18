import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { FinanceService } from '../services/finance.service';
import { OrderSaleAccountingService } from '../services/order-sale-accounting.service';

const saleEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 'EVENT_1',
  eventName: 'ORDER_FINALIZED',
  payload: {
    eventVersion: 2,
    shopId: 'SHOP_A',
    orderId: 'ORDER_1',
    status: 'COMPLETED',
    currencyCode: 'IRR',
    amountUnit: 'TOMAN',
    finalizedAt: '2026-12-16T10:00:00.000Z',
    subtotal: '90000',
    tax: '8100',
    total: '98100',
    items: [{
      id: 'ITEM_1',
      productId: 'PRODUCT_1',
      quantity: 2,
      unitPrice: '50000',
      discountAmount: '10000',
      taxCode: 'VAT9',
      taxRate: '0.09',
      subtotalAmount: '90000',
      taxAmount: '8100',
      totalAmount: '98100',
    }],
  },
  timestamp: new Date('2026-12-16T10:00:00.000Z'),
  ...overrides,
});

function setup(event = saleEvent()) {
  const findUnique = vi.fn().mockResolvedValue(event);
  const mappingFindMany = vi.fn().mockResolvedValue([
    { role: 'ACCOUNTS_RECEIVABLE', chartOfAccount: { id: 'COA_AR', type: 'ASSET', isActive: true, allowPosting: true, archivedAt: null } },
    { role: 'SALES_REVENUE', chartOfAccount: { id: 'COA_REV', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null } },
    { role: 'SALES_DISCOUNTS', chartOfAccount: { id: 'COA_DISC', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null } },
    { role: 'TAX_PAYABLE', chartOfAccount: { id: 'COA_TAX', type: 'LIABILITY', isActive: true, allowPosting: true, archivedAt: null } },
  ]);
  const accountFindMany = vi.fn().mockResolvedValue([
    { id: 'COA_AR', code: '1201' },
    { id: 'COA_REV', code: '4101' },
    { id: 'COA_DISC', code: '4190' },
    { id: 'COA_TAX', code: '2101' },
  ]);
  const createVoucher = vi.fn().mockResolvedValue({ id: 'VOUCHER_1', status: 'DRAFT' });
  const prisma = {
    domainEvent: { findUnique },
    shopAccountingAccountMapping: { findMany: mappingFindMany },
    chartOfAccount: { findMany: accountFindMany },
  } as unknown as PrismaClient;
  const finance = { createVoucher } as unknown as FinanceService;
  return {
    service: new OrderSaleAccountingService(prisma, finance),
    findUnique, mappingFindMany, accountFindMany, createVoucher,
  };
}

describe('OrderSaleAccountingService', () => {
  it('creates a draft sale voucher from event version 2 without booking payment as revenue', async () => {
    const { service, mappingFindMany, accountFindMany, createVoucher } = setup();
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');

    expect(mappingFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', role: { in: ['ACCOUNTS_RECEIVABLE', 'SALES_REVENUE', 'SALES_DISCOUNTS', 'TAX_PAYABLE'] } },
    }));
    expect(accountFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['COA_AR', 'COA_REV', 'COA_DISC', 'COA_TAX'] }, shopId: 'SHOP_A', isActive: true, allowPosting: true, archivedAt: null },
    }));
    expect(createVoucher).toHaveBeenCalledWith(expect.objectContaining({
      amountUnit: 'TOMAN',
      sourceType: 'ORDER_SALE',
      sourceId: 'ORDER_1',
      sourceEventId: 'EVENT_1',
      idempotencyKey: 'order-sale:ORDER_1:EVENT_1',
      entries: [
        { accountCode: '1201', debit: 98100, credit: 0 },
        { accountCode: '4190', debit: 10000, credit: 0 },
        { accountCode: '4101', debit: 0, credit: 100000 },
        { accountCode: '2101', debit: 0, credit: 8100 },
      ],
    }), 'SHOP_A', 'USER_A');
    expect(createVoucher.mock.calls[0][0].entries).not.toContainEqual(expect.objectContaining({ accountCode: '1201', credit: 98100 }));
  });

  it('accepts version 3 events and carries the originating branch into the draft voucher', async () => {
    const event = saleEvent({ payload: {
      ...(saleEvent().payload as object),
      eventVersion: 3,
      branchId: 'BRANCH_A',
    } });
    const { service, createVoucher } = setup(event);
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');
    expect(createVoucher).toHaveBeenCalledWith(expect.objectContaining({
      branchId: 'BRANCH_A',
      sourceEventId: 'EVENT_1',
    }), 'SHOP_A', 'USER_A');
  });

  it('does not require a sales-discount mapping when no discount was granted', async () => {
    const noDiscount = saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        subtotal: '100000',
        tax: '9000',
        total: '109000',
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '0',
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: '100000', taxAmount: '9000', totalAmount: '109000',
        }],
      },
    });
    const { service, mappingFindMany, createVoucher } = setup(noDiscount);
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');
    expect(mappingFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', role: { in: ['ACCOUNTS_RECEIVABLE', 'SALES_REVENUE', 'TAX_PAYABLE'] } },
    }));
    expect(createVoucher.mock.calls[0][0].entries).toEqual([
      { accountCode: '1201', debit: 109000, credit: 0 },
      { accountCode: '4101', debit: 0, credit: 100000 },
      { accountCode: '2101', debit: 0, credit: 9000 },
    ]);
  });

  it('continues to accept legacy event version 1', async () => {
    const legacy = saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        eventVersion: 1,
        items: [{ id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2, unitPrice: '50000', discount: '10000' }],
      },
    });
    const { service, createVoucher } = setup(legacy);
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');
    expect(createVoucher).toHaveBeenCalledOnce();
  });

  it('rejects events belonging to another shop before resolving mappings', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: { ...(saleEvent().payload as object), shopId: 'SHOP_B' },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALE_EVENT_FORBIDDEN' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects unsupported currency and ambiguous amount units', async () => {
    const foreign = setup(saleEvent({ payload: { ...(saleEvent().payload as object), currencyCode: 'USD' } }));
    await expect(foreign.service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'UNSUPPORTED_SALE_CURRENCY' });
    expect(foreign.createVoucher).not.toHaveBeenCalled();

    const unknownUnit = setup(saleEvent({ payload: { ...(saleEvent().payload as object), amountUnit: null } }));
    await expect(unknownUnit.service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_EVENT' });
  });

  it('rejects fractional amounts rather than silently rounding accounting values', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: { ...(saleEvent().payload as object), subtotal: '90000.5', total: '98100.5' },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_EVENT' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects inconsistent sale totals before creating a voucher', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: { ...(saleEvent().payload as object), total: '98101' },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_TOTALS' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects partially populated version 2 line snapshots', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: '90000', taxAmount: null, totalAmount: '98100',
        }],
      },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INCOMPLETE_SALE_LINE_SNAPSHOT' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects version 2 line totals that do not reconcile to the order header', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: '89000', taxAmount: '8100', totalAmount: '97100',
        }],
      },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_LINE_TOTALS' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects line subtotals that do not equal gross less the recorded discount', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        subtotal: '89000',
        tax: '8010',
        total: '97010',
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: '89000', taxAmount: '8010', totalAmount: '97010',
        }],
      },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_LINE_TOTALS' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects line tax amounts that do not follow the recorded tax rate', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        tax: '8000',
        total: '98000',
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'VAT9', taxRate: '0.09',
          subtotalAmount: '90000', taxAmount: '8000', totalAmount: '98000',
        }],
      },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_LINE_TOTALS' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('rejects a tax rate outside the supported sale policy range', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'INVALID', taxRate: '1.01',
          subtotalAmount: '90000', taxAmount: '90900', totalAmount: '180900',
        }],
        subtotal: '90000',
        tax: '90900',
        total: '180900',
      },
    }));
    await expect(service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_SALE_LINE_TOTALS' });
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it('allows fully absent version 2 line snapshots without inferring tax evidence', async () => {
    const { service, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: null, taxRate: null,
          subtotalAmount: null, taxAmount: null, totalAmount: null,
        }],
      },
    }));
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');
    expect(createVoucher).toHaveBeenCalledOnce();
  });

  it('omits the tax mapping and line when tax is zero', async () => {
    const { service, mappingFindMany, createVoucher } = setup(saleEvent({
      payload: {
        ...(saleEvent().payload as object),
        tax: '0',
        total: '90000',
        items: [{
          id: 'ITEM_1', productId: 'PRODUCT_1', quantity: 2,
          unitPrice: '50000', discountAmount: '10000',
          taxCode: 'VAT0', taxRate: '0',
          subtotalAmount: '90000', taxAmount: '0', totalAmount: '90000',
        }],
      },
    }));
    await service.createDraftFromFinalizedEvent('SHOP_A', 'EVENT_1', 'USER_A');
    expect(mappingFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', role: { in: ['ACCOUNTS_RECEIVABLE', 'SALES_REVENUE', 'SALES_DISCOUNTS'] } },
    }));
    expect(createVoucher.mock.calls[0][0].entries).toEqual([
      { accountCode: '1201', debit: 90000, credit: 0 },
      { accountCode: '4190', debit: 10000, credit: 0 },
      { accountCode: '4101', debit: 0, credit: 100000 },
    ]);
  });
});
