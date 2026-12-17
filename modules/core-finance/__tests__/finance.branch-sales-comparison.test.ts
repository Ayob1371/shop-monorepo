import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService branch sales comparison', () => {
  const dateFrom = new Date('2026-12-01T00:00:00.000Z');
  const dateTo = new Date('2026-12-31T23:59:59.999Z');

  it('returns comparable sales totals per selected branch from posted mapped ledgers', async () => {
    const branches = [
      { id: 'BRANCH_A', code: 'A', name: ' شعبه A' },
      { id: 'BRANCH_B', code: 'B', name: 'شعبه B' },
    ];
    const revenueAccount = {
      id: 'COA_REV', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
      ledgerEntries: [
        { debit: 0, credit: 100_000, voucher: { branchId: 'BRANCH_A' } },
        { debit: 0, credit: 60_000, voucher: { branchId: 'BRANCH_B' } },
      ],
    };
    const discountAccount = {
      id: 'COA_DISC', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
      ledgerEntries: [
        { debit: 10_000, credit: 0, voucher: { branchId: 'BRANCH_A' } },
        { debit: 4_000, credit: 0, voucher: { branchId: 'BRANCH_B' } },
      ],
    };
    const returnAccount = {
      id: 'COA_RETURN', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null,
      ledgerEntries: [{ debit: 5_000, credit: 0, voucher: { branchId: 'BRANCH_A' } }],
    };
    const taxAccount = {
      id: 'COA_TAX', type: 'LIABILITY', isActive: true, allowPosting: true, archivedAt: null,
      ledgerEntries: [
        { debit: 0, credit: 8_100, voucher: { branchId: 'BRANCH_A' } },
        { debit: 0, credit: 4_860, voucher: { branchId: 'BRANCH_B' } },
      ],
    };
    const branchFindMany = vi.fn().mockResolvedValue(branches);
    const mappingFindMany = vi.fn().mockResolvedValue([
      { role: 'SALES_REVENUE', chartOfAccount: revenueAccount },
      { role: 'SALES_DISCOUNTS', chartOfAccount: discountAccount },
      { role: 'SALES_RETURNS', chartOfAccount: returnAccount },
      { role: 'TAX_PAYABLE', chartOfAccount: taxAccount },
    ]);
    const prisma = {
      branch: { findMany: branchFindMany },
      shopAccountingAccountMapping: { findMany: mappingFindMany },
    } as unknown as PrismaClient;

    await expect(new FinanceService(prisma).getBranchSalesComparison(
      'SHOP_A', dateFrom, dateTo, ['BRANCH_A', 'BRANCH_B'],
    )).resolves.toEqual([
      {
        branchId: 'BRANCH_A', branchCode: 'A', branchName: ' شعبه A',
        grossSales: 100_000, discounts: 10_000, returns: 5_000, netSales: 85_000, tax: 8_100,
      },
      {
        branchId: 'BRANCH_B', branchCode: 'B', branchName: 'شعبه B',
        grossSales: 60_000, discounts: 4_000, returns: 0, netSales: 56_000, tax: 4_860,
      },
    ]);
    expect(branchFindMany).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', id: { in: ['BRANCH_A', 'BRANCH_B'] } },
      select: { id: true, code: true, name: true },
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
    });
    expect(mappingFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', role: { in: ['SALES_REVENUE', 'SALES_DISCOUNTS', 'SALES_RETURNS', 'TAX_PAYABLE'] } },
      include: expect.objectContaining({
        chartOfAccount: expect.objectContaining({
          select: expect.objectContaining({
            ledgerEntries: expect.objectContaining({
              where: { voucher: {
                shopId: 'SHOP_A', branchId: { in: ['BRANCH_A', 'BRANCH_B'] },
                status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null },
                date: { gte: dateFrom, lte: dateTo },
              } },
              select: { debit: true, credit: true, voucher: { select: { branchId: true } } },
            }),
          }),
        }),
      }),
    }));
  });

  it('rejects branches that do not belong to the shop before querying accounting mappings', async () => {
    const branchFindMany = vi.fn().mockResolvedValue([{ id: 'BRANCH_A', code: 'A', name: 'A' }]);
    const mappingFindMany = vi.fn();
    const prisma = {
      branch: { findMany: branchFindMany },
      shopAccountingAccountMapping: { findMany: mappingFindMany },
    } as unknown as PrismaClient;
    await expect(new FinanceService(prisma).getBranchSalesComparison(
      'SHOP_A', dateFrom, dateTo, ['BRANCH_A', 'BRANCH_FOREIGN'],
    )).rejects.toMatchObject({ code: 'BRANCH_NOT_FOUND' });
    expect(mappingFindMany).not.toHaveBeenCalled();
  });

  it('rejects duplicate or insufficient branch selections before database access', async () => {
    const branchFindMany = vi.fn();
    const mappingFindMany = vi.fn();
    const prisma = {
      branch: { findMany: branchFindMany },
      shopAccountingAccountMapping: { findMany: mappingFindMany },
    } as unknown as PrismaClient;
    const service = new FinanceService(prisma);
    await expect(service.getBranchSalesComparison('SHOP_A', dateFrom, dateTo, ['BRANCH_A', 'BRANCH_A']))
      .rejects.toMatchObject({ code: 'INVALID_BRANCH_COMPARISON_SELECTION' });
    await expect(service.getBranchSalesComparison('SHOP_A', dateFrom, dateTo, ['BRANCH_A']))
      .rejects.toMatchObject({ code: 'INVALID_BRANCH_COMPARISON_SELECTION' });
    expect(branchFindMany).not.toHaveBeenCalled();
    expect(mappingFindMany).not.toHaveBeenCalled();
  });

  it('rejects invalid date ranges before database access', async () => {
    const branchFindMany = vi.fn();
    const mappingFindMany = vi.fn();
    const prisma = {
      branch: { findMany: branchFindMany },
      shopAccountingAccountMapping: { findMany: mappingFindMany },
    } as unknown as PrismaClient;
    await expect(new FinanceService(prisma).getBranchSalesComparison(
      'SHOP_A', dateTo, dateFrom, ['BRANCH_A', 'BRANCH_B'],
    )).rejects.toMatchObject({ code: 'INVALID_SALES_REPORT_DATE_RANGE' });
    expect(branchFindMany).not.toHaveBeenCalled();
    expect(mappingFindMany).not.toHaveBeenCalled();
  });
});
