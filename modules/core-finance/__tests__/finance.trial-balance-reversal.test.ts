import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService trial balance reversal accounting', () => {
  it('includes both the reversed original and its posted reversal so their net effect is zero', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        code: '101',
        name: 'صندوق',
        type: 'ASSET',
        ledgerEntries: [
          // Original posted voucher: debit 1,000 rial.
          { debit: new Prisma.Decimal(1_000), credit: new Prisma.Decimal(0) },
          // Reversal voucher: the exact opposite entry.
          { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(1_000) },
        ],
      },
    ]);
    const prisma = { chartOfAccount: { findMany } } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    const result = await service.getTrialBalance('SHOP_A', 'BRANCH_A');

    expect(findMany).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A' },
      include: {
        ledgerEntries: {
          where: {
            voucher: {
              shopId: 'SHOP_A', branchId: 'BRANCH_A',
              status: { in: ['POSTED', 'REVERSED'] },
              amountUnit: { not: null },
            },
          },
        },
      },
    });
    expect(result).toEqual([{ accountCode: '101', accountName: 'صندوق', accountType: 'ASSET', balance: 0 }]);
  });
});
