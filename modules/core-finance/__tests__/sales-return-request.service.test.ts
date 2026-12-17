import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { SalesReturnRequestService } from '../services/sales-return-request.service';

function setup(options: {
  order?: Record<string, unknown> | null;
  existing?: Record<string, unknown> | null;
  priorLines?: Array<{ orderItemId: string; quantity: number }>;
} = {}) {
  const orderFindFirst = vi.fn().mockResolvedValue(options.order === undefined ? {
    id: 'ORDER_1', shopId: 'SHOP_A', status: 'COMPLETED', currencyCode: 'IRR', amountUnit: 'TOMAN',
    items: [{ id: 'ITEM_1', quantity: 3 }, { id: 'ITEM_2', quantity: 2 }],
  } : options.order);
  const returnFindFirst = vi.fn().mockResolvedValue(options.existing ?? null);
  const priorFindMany = vi.fn().mockResolvedValue(options.priorLines ?? []);
  const returnCreate = vi.fn().mockImplementation(async ({ data }) => ({
    id: 'RETURN_1', ...data, lines: data.lines.create,
  }));
  const eventCreate = vi.fn().mockResolvedValue({ id: 'EVENT_1' });
  const tx = {
    salesReturn: { findFirst: returnFindFirst, create: returnCreate, updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    order: { findFirst: orderFindFirst },
    salesReturnLine: {
      findMany: priorFindMany,
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    orderItem: {
      findMany: vi.fn().mockResolvedValue([{
        id: 'ITEM_1', quantity: 3,
        unitPrice: { toNumber: () => 100 },
        discount: { toNumber: () => 2 },
        taxCode: 'VAT9',
        taxRate: { toNumber: () => 0.09, toString: () => '0.09' },
        subtotalAmount: { toNumber: () => 298 },
        taxAmount: { toNumber: () => 27 },
        totalAmount: { toNumber: () => 325 },
      }]),
    },
    domainEvent: { create: eventCreate },
  };
  const transaction = vi.fn(async (callback, options) => {
    expect(options).toEqual({ isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return callback(tx);
  });
  const prisma = {
    $transaction: transaction,
    salesReturn: { findFirst: returnFindFirst },
  } as unknown as PrismaClient;
  return {
    service: new SalesReturnRequestService(prisma),
    orderFindFirst, returnFindFirst, priorFindMany, returnCreate, eventCreate, transaction,
    returnUpdateMany: tx.salesReturn.updateMany,
  };
}

describe('SalesReturnRequestService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a quantity-only request and immutable event without inventing monetary values', async () => {
    const ctx = setup();
    const result = await ctx.service.request('SHOP_A', 'ORDER_1', 'return-key-001', [
      { orderItemId: 'ITEM_1', quantity: 2 },
    ], 'USER_A');
    expect(result.id).toBe('RETURN_1');
    expect(ctx.returnCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'REQUESTED',
        currencyCode: 'IRR', amountUnit: 'TOMAN', totalAmount: null,
        lines: { create: [expect.objectContaining({
          orderItem: { connect: { orderId_id: { orderId: 'ORDER_1', id: 'ITEM_1' } } },
          quantity: 2, unitPrice: null, taxAmount: null, totalAmount: null,
        })] },
      }),
    }));
    expect(ctx.eventCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        eventName: 'ORDER_RETURN_REQUESTED',
        payload: expect.objectContaining({
          eventVersion: 1, shopId: 'SHOP_A', orderId: 'ORDER_1',
          lines: [{ orderItemId: 'ITEM_1', quantity: 2 }],
        }),
      }),
    }));
  });

  it('returns an identical idempotent replay without creating another document', async () => {
    const existing = { id: 'RETURN_EXISTING', shopId: 'SHOP_A', orderId: 'ORDER_1',
      requestHash: 'expected-hash-placeholder', lines: [] };
    const ctx = setup({ existing });
    // The request hash is computed by the service; use the first successful result as the replay fixture.
    const first = setup();
    const created = await first.service.request('SHOP_A', 'ORDER_1', 'return-key-002', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A');
    const replay = setup({ existing: { ...created, id: 'RETURN_REPLAY' } });
    const result = await replay.service.request('SHOP_A', 'ORDER_1', 'return-key-002', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A');
    expect(result.id).toBe('RETURN_REPLAY');
    expect(replay.returnCreate).not.toHaveBeenCalled();
    expect(replay.orderFindFirst).not.toHaveBeenCalled();
    void existing;
    void ctx;
  });

  it('rejects reusing an idempotency key with a different payload', async () => {
    const first = setup();
    const created = await first.service.request('SHOP_A', 'ORDER_1', 'return-key-003', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A');
    const replay = setup({ existing: { ...created, requestHash: 'different-hash' } });
    await expect(replay.service.request('SHOP_A', 'ORDER_1', 'return-key-003', [
      { orderItemId: 'ITEM_1', quantity: 2 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_IDEMPOTENCY_CONFLICT' });
  });

  it('rejects a line that belongs to a different order', async () => {
    const ctx = setup();
    await expect(ctx.service.request('SHOP_A', 'ORDER_1', 'return-key-004', [
      { orderItemId: 'ITEM_FOREIGN', quantity: 1 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'INVALID_SALES_RETURN_LINES' });
    expect(ctx.returnCreate).not.toHaveBeenCalled();
  });

  it('rejects a return quantity above the original sold quantity', async () => {
    const ctx = setup();
    await expect(ctx.service.request('SHOP_A', 'ORDER_1', 'return-key-005', [
      { orderItemId: 'ITEM_1', quantity: 4 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_QUANTITY_EXCEEDED' });
    expect(ctx.returnCreate).not.toHaveBeenCalled();
  });

  it('reserves quantities from earlier active return requests', async () => {
    const ctx = setup({ priorLines: [{ orderItemId: 'ITEM_1', quantity: 2 }] });
    await expect(ctx.service.request('SHOP_A', 'ORDER_1', 'return-key-006', [
      { orderItemId: 'ITEM_1', quantity: 2 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_QUANTITY_EXCEEDED' });
  });

  it('rejects non-completed orders and unknown denominations', async () => {
    const incomplete = setup({ order: { id: 'ORDER_1', shopId: 'SHOP_A', status: 'READY', currencyCode: 'IRR', amountUnit: 'RIAL', items: [{ id: 'ITEM_1', quantity: 1 }] } });
    await expect(incomplete.service.request('SHOP_A', 'ORDER_1', 'return-key-007', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_ORDER_NOT_COMPLETED' });
    const legacy = setup({ order: { id: 'ORDER_1', shopId: 'SHOP_A', status: 'COMPLETED', currencyCode: 'IRR', amountUnit: null, items: [{ id: 'ITEM_1', quantity: 1 }] } });
    await expect(legacy.service.request('SHOP_A', 'ORDER_1', 'return-key-008', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_UNSUPPORTED_DENOMINATION' });
  });

  it('rejects duplicate item lines and non-IRR orders', async () => {
    const ctx = setup();
    await expect(ctx.service.request('SHOP_A', 'ORDER_1', 'return-key-009', [
      { orderItemId: 'ITEM_1', quantity: 1 }, { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'INVALID_SALES_RETURN_LINES' });
    const foreignCurrency = setup({ order: { id: 'ORDER_1', shopId: 'SHOP_A', status: 'COMPLETED', currencyCode: 'USD', amountUnit: 'RIAL', items: [{ id: 'ITEM_1', quantity: 1 }] } });
    await expect(foreignCurrency.service.request('SHOP_A', 'ORDER_1', 'return-key-010', [
      { orderItemId: 'ITEM_1', quantity: 1 },
    ], 'USER_A')).rejects.toMatchObject({ code: 'SALES_RETURN_UNSUPPORTED_DENOMINATION' });
  });

  it('approves a requested return and emits an operational event without creating financial values', async () => {
    const current = {
      id: 'RETURN_1', shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'REQUESTED',
      currencyCode: 'IRR', amountUnit: 'TOMAN', totalAmount: null,
      lines: [{ orderItemId: 'ITEM_1', quantity: 1, totalAmount: null }],
    };
    const approved = {
      ...current,
      status: 'APPROVED',
      acceptedAt: new Date(),
      totalAmount: 108,
      lines: [{
        orderItemId: 'ITEM_1',
        quantity: 1,
        unitPrice: 100,
        discountAmount: 1,
        subtotalAmount: 99,
        taxCode: 'VAT9',
        taxRate: 0.09,
        taxAmount: 9,
        totalAmount: 108,
      }],
    };
    const ctx = setup();
    ctx.returnFindFirst.mockResolvedValueOnce(current).mockResolvedValueOnce(approved);
    const result = await ctx.service.approve('SHOP_A', 'RETURN_1', 'USER_A');
    expect(result.status).toBe('APPROVED');
    expect(ctx.returnUpdateMany).toHaveBeenCalledWith({
      where: { id: 'RETURN_1', shopId: 'SHOP_A', status: 'REQUESTED' },
      data: expect.objectContaining({ status: 'APPROVED', acceptedAt: expect.any(Date), totalAmount: 108 }),
    });
    expect(ctx.eventCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        eventName: 'ORDER_RETURN_APPROVED',
        payload: expect.objectContaining({
          eventVersion: 1, shopId: 'SHOP_A', salesReturnId: 'RETURN_1',
          approvedBy: 'USER_A', totalAmount: '108',
          lines: [expect.objectContaining({
            orderItemId: 'ITEM_1', quantity: 1, unitPrice: '100',
            discountAmount: '1', subtotalAmount: '99', taxCode: 'VAT9',
            taxRate: '0.09', taxAmount: '9', totalAmount: '108',
          })],
        }),
      }),
    }));
  });

  it('does not approve a return belonging to another shop', async () => {
    const ctx = setup();
    ctx.returnFindFirst.mockResolvedValue(null);
    await expect(ctx.service.approve('SHOP_B', 'RETURN_1', 'USER_B'))
      .rejects.toMatchObject({ code: 'SALES_RETURN_NOT_FOUND' });
    expect(ctx.returnUpdateMany).not.toHaveBeenCalled();
  });

  it('treats a repeated approval as idempotent and rejects invalid transitions', async () => {
    const alreadyApproved = { id: 'RETURN_1', shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'APPROVED', lines: [] };
    const replay = setup();
    replay.returnFindFirst.mockResolvedValue(alreadyApproved);
    await expect(replay.service.approve('SHOP_A', 'RETURN_1', 'USER_A')).resolves.toEqual(alreadyApproved);
    expect(replay.returnUpdateMany).not.toHaveBeenCalled();

    const received = setup();
    received.returnFindFirst.mockResolvedValue({ ...alreadyApproved, status: 'RECEIVED' });
    await expect(received.service.approve('SHOP_A', 'RETURN_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'SALES_RETURN_INVALID_TRANSITION' });
  });

  it('receives an approved return with an explicit disposition for every line and emits an immutable event', async () => {
    const current = {
      id: 'RETURN_1', shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'APPROVED',
      currencyCode: 'IRR', amountUnit: 'TOMAN', receiptDetails: null,
      lines: [{ orderItemId: 'ITEM_1', quantity: 2 }, { orderItemId: 'ITEM_2', quantity: 1 }],
    };
    const details = { version: 1, lines: [
      { orderItemId: 'ITEM_1', disposition: 'RESTOCK' },
      { orderItemId: 'ITEM_2', disposition: 'DAMAGED' },
    ] };
    const received = { ...current, status: 'RECEIVED', receiptDetails: details, receivedBy: 'USER_A' };
    const ctx = setup();
    ctx.returnFindFirst.mockResolvedValueOnce(current).mockResolvedValueOnce(received);
    const result = await ctx.service.receive('SHOP_A', 'RETURN_1', 'USER_A', [
      { orderItemId: 'ITEM_2', disposition: 'DAMAGED' },
      { orderItemId: 'ITEM_1', disposition: 'RESTOCK' },
    ]);
    expect(result.status).toBe('RECEIVED');
    expect(ctx.returnUpdateMany).toHaveBeenCalledWith({
      where: { id: 'RETURN_1', shopId: 'SHOP_A', status: 'APPROVED' },
      data: expect.objectContaining({
        status: 'RECEIVED', receivedBy: 'USER_A', receivedAt: expect.any(Date), receiptDetails: details,
      }),
    });
    expect(ctx.eventCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        eventName: 'ORDER_RETURN_RECEIVED',
        payload: expect.objectContaining({
          eventVersion: 1, salesReturnId: 'RETURN_1', receivedBy: 'USER_A',
          lines: [
            { orderItemId: 'ITEM_1', quantity: 2, disposition: 'RESTOCK' },
            { orderItemId: 'ITEM_2', quantity: 1, disposition: 'DAMAGED' },
          ],
        }),
      }),
    }));
  });

  it('rejects receipt unless every approved line has exactly one disposition', async () => {
    const current = {
      id: 'RETURN_1', shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'APPROVED',
      lines: [{ orderItemId: 'ITEM_1', quantity: 1 }, { orderItemId: 'ITEM_2', quantity: 1 }],
    };
    const ctx = setup();
    ctx.returnFindFirst.mockResolvedValue(current);
    await expect(ctx.service.receive('SHOP_A', 'RETURN_1', 'USER_A', [
      { orderItemId: 'ITEM_1', disposition: 'RESTOCK' },
    ])).rejects.toMatchObject({ code: 'INVALID_SALES_RETURN_RECEIPT' });
    expect(ctx.returnUpdateMany).not.toHaveBeenCalled();
  });

  it('makes an identical receipt replay idempotent and rejects a different replay', async () => {
    const details = { version: 1, lines: [{ orderItemId: 'ITEM_1', disposition: 'RESTOCK' }] };
    const current = {
      id: 'RETURN_1', shopId: 'SHOP_A', orderId: 'ORDER_1', status: 'RECEIVED',
      receiptDetails: details, lines: [{ orderItemId: 'ITEM_1', quantity: 1 }],
    };
    const replay = setup();
    replay.returnFindFirst.mockResolvedValue(current);
    await expect(replay.service.receive('SHOP_A', 'RETURN_1', 'USER_A', [
      { orderItemId: 'ITEM_1', disposition: 'RESTOCK' },
    ])).resolves.toEqual(current);
    expect(replay.returnUpdateMany).not.toHaveBeenCalled();

    const conflict = setup();
    conflict.returnFindFirst.mockResolvedValue(current);
    await expect(conflict.service.receive('SHOP_A', 'RETURN_1', 'USER_A', [
      { orderItemId: 'ITEM_1', disposition: 'DAMAGED' },
    ])).rejects.toMatchObject({ code: 'SALES_RETURN_RECEIPT_CONFLICT' });
  });


});
