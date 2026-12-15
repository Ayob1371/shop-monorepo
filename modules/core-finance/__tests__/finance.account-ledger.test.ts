import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService account ledger', () => {
  it('returns a shop-scoped chronological ledger with opening and running balances', async () => {
    const dateFrom = new Date('2026-12-10T00:00:00.000Z');
    const dateTo = new Date('2026-12-31T23:59:59.999Z');
    const findFirst = vi.fn().mockResolvedValue({ id: 'ACCOUNT_A', code: '101', name: 'صندوق', type: 'ASSET' });
    const aggregate = vi.fn().mockResolvedValue({
      _sum: { debit: new Prisma.Decimal(1_000), credit: new Prisma.Decimal(400) },
    });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'ENTRY_1',
        debit: new Prisma.Decimal(200),
        credit: new Prisma.Decimal(0),
        voucher: {
          id: 'VOUCHER_1', voucherNo: 'JV-001', date: new Date('2026-12-11T10:00:00.000Z'),
          description: 'دریافت وجه', status: 'POSTED', reversalOfId: null, reversalReason: null, amountUnit: 'RIAL',
        },
      },
      {
        id: 'ENTRY_2',
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(200),
        voucher: {
          id: 'VOUCHER_2', voucherNo: 'JVR-001', date: new Date('2026-12-12T10:00:00.000Z'),
          description: 'برگشت سند', status: 'POSTED', reversalOfId: 'VOUCHER_OLD', reversalReason: 'اصلاح ثبت', amountUnit: 'RIAL',
        },
      },
    ]);
    const prisma = {
      chartOfAccount: { findFirst },
      ledgerEntry: { aggregate, findMany },
    } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    const result = await service.getAccountLedger('SHOP_A', 'ACCOUNT_A', dateFrom, dateTo);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'ACCOUNT_A', shopId: 'SHOP_A' },
      select: { id: true, code: true, name: true, type: true },
    });
    expect(aggregate).toHaveBeenCalledWith({
      where: {
        accountId: 'ACCOUNT_A',
        voucher: {
          shopId: 'SHOP_A', status: { in: ['POSTED', 'REVERSED'] },
          amountUnit: { not: null }, date: { lt: dateFrom },
        },
      },
      _sum: { debit: true, credit: true },
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        accountId: 'ACCOUNT_A',
        voucher: {
          shopId: 'SHOP_A', status: { in: ['POSTED', 'REVERSED'] },
          amountUnit: { not: null }, date: { gte: dateFrom, lte: dateTo },
        },
      },
    }));
    expect(result.openingBalance).toBe(600);
    expect(result.rows.map(row => row.runningBalance)).toEqual([800, 600]);
    expect(result.closingBalance).toBe(600);
    expect(result.rows[1].reversalReason).toBe('اصلاح ثبت');
  });

  it('rejects an account that does not belong to the requested shop', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const aggregate = vi.fn();
    const findMany = vi.fn();
    const prisma = {
      chartOfAccount: { findFirst },
      ledgerEntry: { aggregate, findMany },
    } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.getAccountLedger('SHOP_A', 'ACCOUNT_FROM_OTHER_SHOP'))
      .rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });
    expect(aggregate).not.toHaveBeenCalled();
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
