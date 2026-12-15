import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService voucher posting', () => {
  function setup(period: { id: string } | null = { id: 'PERIOD_A' }) {
    const date = new Date('2026-12-15T00:00:00.000Z');
    const voucher = {
      id: 'VOUCHER_A',
      voucherNo: 'JV-001',
      shopId: 'SHOP_A',
      date,
      description: 'Test voucher',
      status: 'DRAFT',
      amountUnit: 'RIAL',
      entries: [
        { id: 'ENTRY_1', accountId: 'ACCOUNT_1', debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) },
        { id: 'ENTRY_2', accountId: 'ACCOUNT_2', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) },
      ],
    };
    const findFirst = vi.fn().mockResolvedValue(voucher);
    const findPeriod = vi.fn().mockResolvedValue(period);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findFirstOrThrow = vi.fn().mockResolvedValue({ ...voucher, status: 'POSTED' });
    const tx = {
      journalVoucher: { findFirst, updateMany, findFirstOrThrow },
      fiscalPeriod: { findFirst: findPeriod },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    return { service: new FinanceService(prisma), voucher, findFirst, findPeriod, updateMany, findFirstOrThrow };
  }

  it('posts only inside an open fiscal period and stamps the posting actor', async () => {
    const { service, voucher, findFirst, findPeriod, updateMany } = setup();
    const result = await service.postVoucher('VOUCHER_A', 'SHOP_A', 'USER_A');
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'VOUCHER_A', shopId: 'SHOP_A' }, include: { entries: true } });
    expect(findPeriod).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', status: 'OPEN', startsOn: { lte: voucher.date }, endsOn: { gt: voucher.date } },
      select: { id: true },
    });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'VOUCHER_A', shopId: 'SHOP_A', status: 'DRAFT' },
      data: expect.objectContaining({ status: 'POSTED', fiscalPeriodId: 'PERIOD_A', postedBy: 'USER_A' }),
    }));
    expect(result.status).toBe('POSTED');
  });

  it('marks the original voucher as reversed in the same transaction when its reversal is posted', async () => {
    const { service, voucher, findFirst, updateMany } = setup();
    findFirst.mockResolvedValueOnce({ ...voucher, reversalOfId: 'VOUCHER_ORIGINAL' });
    await service.postVoucher('VOUCHER_A', 'SHOP_A', 'USER_A');
    expect(updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: 'VOUCHER_A', shopId: 'SHOP_A', status: 'DRAFT' },
      data: expect.objectContaining({ status: 'POSTED', postedBy: 'USER_A' }),
    }));
    expect(updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 'VOUCHER_ORIGINAL', shopId: 'SHOP_A', status: 'POSTED' },
      data: { status: 'REVERSED' },
    });
  });

  it('rolls back posting when the original voucher is no longer posted', async () => {
    const { service, voucher, findFirst, updateMany } = setup();
    findFirst.mockResolvedValueOnce({ ...voucher, reversalOfId: 'VOUCHER_ORIGINAL' });
    updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(service.postVoucher('VOUCHER_A', 'SHOP_A', 'USER_A'))
      .rejects.toMatchObject({ code: 'REVERSAL_STATE_CONFLICT' });
    expect(updateMany).toHaveBeenCalledTimes(2);
  });

  it('refuses posting when no open fiscal period covers the voucher date', async () => {
    const { service, updateMany } = setup(null);
    await expect(service.postVoucher('VOUCHER_A', 'SHOP_A', 'USER_A'))
      .rejects.toMatchObject({ code: 'NO_OPEN_FISCAL_PERIOD' });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuses a voucher with an unknown amount unit', async () => {
    const { service, findFirst, updateMany } = setup();
    findFirst.mockResolvedValueOnce({
      id: 'VOUCHER_A',
      date: new Date('2026-12-15T00:00:00.000Z'),
      status: 'DRAFT',
      amountUnit: null,
      entries: [],
    });
    await expect(service.postVoucher('VOUCHER_A', 'SHOP_A', 'USER_A'))
      .rejects.toMatchObject({ code: 'UNKNOWN_AMOUNT_UNIT' });
    expect(updateMany).not.toHaveBeenCalled();
  });
});
