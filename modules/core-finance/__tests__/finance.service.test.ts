import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService tenant isolation', () => {
  it('scopes chart accounts and posted ledger vouchers to the requested shop', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      chartOfAccount: { findMany },
    } as unknown as PrismaClient;

    const service = new FinanceService(prisma);
    await service.getTrialBalance('shop-a');

    expect(findMany).toHaveBeenCalledWith({
      where: { shopId: 'shop-a' },
      include: {
        ledgerEntries: {
          where: {
            voucher: {
              status: 'POSTED',
              shopId: 'shop-a',
            },
          },
        },
      },
    });
  });
});
