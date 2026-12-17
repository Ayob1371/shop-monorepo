import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService account ledger', () => {
  it('returns a shop-scoped chronological ledger with opening and running balances', async () => {
    const dateFrom = new Date('2026-12-10T00:00:00.000Z');
    const dateTo = new Date('2026-12-31T23:59:59.999Z');
    const findFirst = vi.fn().mockResolvedValue({ id: 'ACCOUNT_A', code: '101', name: 'صندوق', type: 'ASSET' });
    const findMany = vi.fn()
      .mockResolvedValueOnce([{
        id: 'VOUCHER_OPEN', voucherNo: 'JV-OPEN', date: new Date('2026-12-01T10:00:00.000Z'),
        description: 'مانده قبل از بازه', status: 'POSTED', reversalOfId: null, reversalReason: null,
        amountUnit: 'RIAL',
        entries: [{ id: 'ENTRY_OPEN', debit: new Prisma.Decimal(1_000), credit: new Prisma.Decimal(400) }],
      }])
      .mockResolvedValueOnce([
        {
          id: 'VOUCHER_1', voucherNo: 'JV-001', date: new Date('2026-12-11T10:00:00.000Z'),
          description: 'دریافت وجه', status: 'POSTED', reversalOfId: null, reversalReason: null, amountUnit: 'RIAL',
          entries: [{ id: 'ENTRY_1', debit: new Prisma.Decimal(200), credit: new Prisma.Decimal(0) }],
        },
        {
          id: 'VOUCHER_2', voucherNo: 'JVR-001', date: new Date('2026-12-12T10:00:00.000Z'),
          description: 'برگشت سند', status: 'POSTED', reversalOfId: 'VOUCHER_OLD', reversalReason: 'اصلاح ثبت', amountUnit: 'RIAL',
          entries: [{ id: 'ENTRY_2', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(200) }],
        },
      ]);
    const prisma = {
      chartOfAccount: { findFirst },
      journalVoucher: { findMany },
    } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    const result = await service.getAccountLedger('SHOP_A', 'ACCOUNT_A', dateFrom, dateTo, 'BRANCH_A');

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'ACCOUNT_A', shopId: 'SHOP_A' },
      select: { id: true, code: true, name: true, type: true },
    });
    expect(findMany).toHaveBeenNthCalledWith(1, {
      where: {
        shopId: 'SHOP_A', branchId: 'BRANCH_A', status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null },
        date: { lt: dateFrom },
      },
      include: { entries: { where: { accountId: 'ACCOUNT_A' }, select: { id: true, debit: true, credit: true } } },
      orderBy: [{ date: 'asc' }, { voucherNo: 'asc' }],
    });
    expect(findMany).toHaveBeenNthCalledWith(2, {
      where: {
        shopId: 'SHOP_A', branchId: 'BRANCH_A', status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null },
        date: { gte: dateFrom, lte: dateTo },
      },
      include: { entries: { where: { accountId: 'ACCOUNT_A' }, select: { id: true, debit: true, credit: true } } },
      orderBy: [{ date: 'asc' }, { voucherNo: 'asc' }],
    });
    expect(result.openingBalance).toBe(600);
    expect(result.rows.map(row => row.runningBalance)).toEqual([800, 600]);
    expect(result.closingBalance).toBe(600);
    expect(result.rows[1].reversalReason).toBe('اصلاح ثبت');
  });

  it('rejects an account that does not belong to the requested shop', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const findMany = vi.fn();
    const prisma = {
      chartOfAccount: { findFirst },
      journalVoucher: { findMany },
    } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.getAccountLedger('SHOP_A', 'ACCOUNT_FROM_OTHER_SHOP'))
      .rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects an inverted date range', async () => {
    const prisma = {} as PrismaClient;
    const service = new FinanceService(prisma);
    await expect(service.getAccountLedger(
      'SHOP_A', 'ACCOUNT_A', new Date('2026-12-31'), new Date('2026-12-01'),
    )).rejects.toMatchObject({ code: 'INVALID_LEDGER_DATE_RANGE' });
  });
});
