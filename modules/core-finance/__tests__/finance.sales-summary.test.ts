import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService sales summary', () => {
  it('calculates gross sales, discounts, returns, net sales, and tax from posted mapped ledgers', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        role: 'SALES_REVENUE',
        chartOfAccount: {
          id: 'COA_REV', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
          ledgerEntries: [{ debit: 0, credit: 100_000 }],
        },
      },
      {
        role: 'SALES_DISCOUNTS',
        chartOfAccount: {
          id: 'COA_DISC', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
          ledgerEntries: [{ debit: 10_000, credit: 0 }],
        },
      },
      {
        role: 'SALES_RETURNS',
        chartOfAccount: {
          id: 'COA_RETURN', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
          ledgerEntries: [{ debit: 5_000, credit: 0 }],
        },
      },
      {
        role: 'TAX_PAYABLE',
        chartOfAccount: {
          id: 'COA_TAX', type: 'LIABILITY', isActive: true, allowPosting: true, archivedAt: null,
          ledgerEntries: [{ debit: 0, credit: 8_100 }],
        },
      },
    ]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    const service = new FinanceService(prisma);
    const dateFrom = new Date('2026-12-01T00:00:00.000Z');
    const dateTo = new Date('2026-12-31T23:59:59.999Z');

    await expect(service.getSalesSummary('SHOP_A', dateFrom, dateTo, 'BRANCH_A')).resolves.toEqual({
      dateFrom,
      dateTo,
      grossSales: 100_000,
      discounts: 10_000,
      returns: 5_000,
      netSales: 85_000,
      tax: 8_100,
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', role: { in: ['SALES_REVENUE', 'SALES_DISCOUNTS', 'SALES_RETURNS', 'TAX_PAYABLE'] } },
      include: expect.objectContaining({
        chartOfAccount: expect.objectContaining({
          select: expect.objectContaining({
            ledgerEntries: expect.objectContaining({
              where: expect.objectContaining({
                voucher: expect.objectContaining({
                  shopId: 'SHOP_A', branchId: 'BRANCH_A',
                  status: { in: ['POSTED', 'REVERSED'] },
                  amountUnit: { not: null },
                  date: { gte: dateFrom, lte: dateTo },
                }),
              }),
            }),
          }),
        }),
      }),
    }));
  });

  it('requires a sales revenue mapping', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    await expect(new FinanceService(prisma).getSalesSummary(
      'SHOP_A', new Date('2026-12-01'), new Date('2026-12-31'),
    )).rejects.toMatchObject({ code: 'ACCOUNTING_MAPPING_MISSING' });
  });

  it('rejects duplicate role mappings to the same ledger account', async () => {
    const account = {
      id: 'COA_SHARED', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
      ledgerEntries: [],
    };
    const findMany = vi.fn().mockResolvedValue([
      { role: 'SALES_REVENUE', chartOfAccount: account },
      { role: 'SALES_DISCOUNTS', chartOfAccount: account },
    ]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    await expect(new FinanceService(prisma).getSalesSummary(
      'SHOP_A', new Date('2026-12-01'), new Date('2026-12-31'),
    )).rejects.toMatchObject({ code: 'SALES_REPORT_MAPPING_COLLISION' });
  });

  it('rejects invalid date ranges before querying mappings', async () => {
    const findMany = vi.fn();
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    await expect(new FinanceService(prisma).getSalesSummary(
      'SHOP_A', new Date('2026-12-31'), new Date('2026-12-01'),
    )).rejects.toMatchObject({ code: 'INVALID_SALES_REPORT_DATE_RANGE' });
    expect(findMany).not.toHaveBeenCalled();
  });
});
