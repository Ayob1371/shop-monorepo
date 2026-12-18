import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  processor: undefined as ((job: { data: { kitchenWarehouseId: string; referenceId: string; shopId: string } }) => Promise<void>) | undefined,
  transaction: vi.fn(),
  orderFindFirst: vi.fn(),
  orderUpdateMany: vi.fn(),
  deduction: vi.fn(),
  workerOn: vi.fn(),
}));

vi.mock('bullmq', () => ({
  Worker: class {
    constructor(_queue: string, processor: typeof mocks.processor) {
      mocks.processor = processor;
    }
    on = mocks.workerOn;
    close = vi.fn();
  },
  UnrecoverableError: class UnrecoverableError extends Error {},
}));

vi.mock('@shop/database', () => ({
  prisma: {
    $transaction: mocks.transaction,
    order: { updateMany: mocks.orderUpdateMany },
  },
}));

vi.mock('../queue', () => ({
  getRedisConnection: vi.fn(() => ({})),
}));

vi.mock('../services/StockDeductionService', () => ({
  StockDeductionService: class {
    executeDeduction = mocks.deduction;
  },
}));

import { startInventoryWorker } from '../worker';

describe('inventory worker order transaction orchestration', () => {
  const job = {
    data: {
      kitchenWarehouseId: 'warehouse-1',
      referenceId: 'order-1',
      shopId: 'shop-1',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.processor = undefined;
    mocks.orderFindFirst.mockResolvedValue({
      id: 'order-1',
      items: [
        { id: 'item-1', menuItemId: 'menu-1', quantity: 1 },
        { id: 'item-2', menuItemId: 'menu-2', quantity: 2 },
      ],
    });
    mocks.orderUpdateMany.mockResolvedValue({ count: 1 });
    mocks.deduction.mockResolvedValue({ alreadyDeducted: false });
    mocks.transaction.mockImplementation(async (callback) =>
      callback({ order: { findFirst: mocks.orderFindFirst, updateMany: mocks.orderUpdateMany } }),
    );
  });

  it('deducts every order line before marking the order as deducted', async () => {
    startInventoryWorker();
    await mocks.processor!(job);

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.orderFindFirst).toHaveBeenCalledWith({
      where: { id: 'order-1', shopId: 'shop-1', status: 'PENDING' },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    expect(mocks.deduction).toHaveBeenCalledTimes(2);
    expect(mocks.deduction).toHaveBeenNthCalledWith(1, {
      shopId: 'shop-1',
      menuItemId: 'menu-1',
      orderQuantity: 1,
      warehouseId: 'warehouse-1',
      referenceId: 'item-1',
      orderId: 'order-1',
      orderItemId: 'item-1',
    });
    expect(mocks.deduction).toHaveBeenNthCalledWith(2, {
      shopId: 'shop-1',
      menuItemId: 'menu-2',
      orderQuantity: 2,
      warehouseId: 'warehouse-1',
      referenceId: 'item-2',
      orderId: 'order-1',
      orderItemId: 'item-2',
    });
    expect(mocks.orderUpdateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', shopId: 'shop-1', status: 'PENDING' },
      data: { status: 'DEDUCTED', failureReason: null },
    });
  });

  it('does not mark an order deducted when any later line fails', async () => {
    mocks.deduction
      .mockResolvedValueOnce({ alreadyDeducted: false })
      .mockRejectedValueOnce(new Error('INSUFFICIENT_STOCK'));

    startInventoryWorker();
    await expect(mocks.processor!(job)).rejects.toThrow('INSUFFICIENT_STOCK');

    expect(mocks.deduction).toHaveBeenCalledTimes(2);
    expect(mocks.orderUpdateMany).not.toHaveBeenCalled();
  });

  it('does not mark a cancelled or non-pending order as deducted', async () => {
    mocks.orderFindFirst.mockResolvedValue(null);

    startInventoryWorker();
    await mocks.processor!(job);

    expect(mocks.deduction).not.toHaveBeenCalled();
    expect(mocks.orderUpdateMany).not.toHaveBeenCalled();
  });
});
