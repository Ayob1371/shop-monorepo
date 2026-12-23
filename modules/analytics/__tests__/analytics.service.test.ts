import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '../services/analytics.service';

describe('AnalyticsService tenant isolation', () => {
  const range = {
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    endDate: new Date('2026-01-31T23:59:59.999Z'),
  };

  it('scopes shifts and their orders to the requested shop', async () => {
    const shiftFindMany = vi.fn().mockResolvedValue([]);
    const service = new AnalyticsService({
      shift: { findMany: shiftFindMany },
    } as any);

    await service.getShiftPerformance(range, 'shop-a');

    expect(shiftFindMany).toHaveBeenCalledWith({
      where: {
        shopId: 'shop-a',
        openedAt: { gte: range.startDate, lte: range.endDate },
      },
      include: {
        orders: {
          where: { shopId: 'shop-a' },
          select: { total: true },
        },
      },
    });
  });

  it('requires a shop filter for top products and product-name lookup', async () => {
    const orderItemFindMany = vi.fn().mockResolvedValue([]);
    const productFindMany = vi.fn().mockResolvedValue([]);
    const service = new AnalyticsService({
      orderItem: { findMany: orderItemFindMany },
      product: { findMany: productFindMany },
    } as any);

    await service.getTopProducts(range, 5, 'shop-a');

    expect(orderItemFindMany).toHaveBeenCalledWith({
      where: {
        order: {
          shopId: 'shop-a',
          createdAt: { gte: range.startDate, lte: range.endDate },
        },
      },
      select: {
        productId: true,
        quantity: true,
        unitPrice: true,
      },
    });
    expect(productFindMany).toHaveBeenCalledWith({
      where: { id: { in: [] }, shopId: 'shop-a' },
      select: { id: true, name: true },
    });
  });
});
