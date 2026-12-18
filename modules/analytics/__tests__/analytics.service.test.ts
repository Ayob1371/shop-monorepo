import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { AnalyticsService } from '../services/analytics.service';

describe('AnalyticsService tenant isolation', () => {
  it('scopes shift performance queries to the requested shop', async () => {
    const startDate = new Date('2026-01-01T00:00:00.000Z');
    const endDate = new Date('2026-01-31T23:59:59.999Z');
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      shift: { findMany },
    } as unknown as PrismaClient;

    const service = new AnalyticsService(prisma);
    await service.getShiftPerformance({ startDate, endDate }, 'SHOP_A');

    expect(findMany).toHaveBeenCalledWith({
      where: {
        shopId: 'SHOP_A',
        openedAt: { gte: startDate, lte: endDate },
      },
      include: {
        orders: {
          select: { total: true },
        },
      },
    });
  });
});
