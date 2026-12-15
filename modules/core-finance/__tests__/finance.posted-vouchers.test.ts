import { describe, expect, it, vi } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService posted voucher register', () => {
  it('returns only denomination-verified posted vouchers for the active shop', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = { journalVoucher: { findMany } } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await service.getPostedVouchers('SHOP_A');

    expect(findMany).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null } },
      include: {
        entries: { include: { account: { select: { code: true, name: true } } } },
        fiscalPeriod: { select: { name: true, periodNo: true } },
        reversedBy: { select: { id: true, voucherNo: true, status: true } },
        reversalOf: { select: { id: true, voucherNo: true, status: true } },
      },
      orderBy: [{ postedAt: 'desc' }, { date: 'desc' }],
      take: 100,
    });
  });
});
