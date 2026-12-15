import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService voucher reversal', () => {
  const original = {
    id: 'VOUCHER_ORIGINAL', voucherNo: 'JV-100', shopId: 'SHOP_A',
    date: new Date('2026-12-10T00:00:00.000Z'), status: 'POSTED',
    amountUnit: 'TOMAN', reversalOfId: null,
    entries: [
      { id: 'E1', accountId: 'CASH', debit: new Prisma.Decimal(1_000_000), credit: new Prisma.Decimal(0) },
      { id: 'E2', accountId: 'SALES', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(1_000_000) },
    ],
  };

  function setup(overrides: Record<string, unknown> = {}) {
    const findFirst = vi.fn()
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(null);
    const fiscalFindFirst = vi.fn().mockResolvedValue({ id: 'PERIOD_OPEN' });
    const create = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'VOUCHER_REVERSAL', voucherNo: data.voucherNo, date: data.date,
      description: data.description, status: data.status, amountUnit: data.amountUnit,
      entries: data.entries.create.map((entry: { accountId: string; debit: Prisma.Decimal; credit: Prisma.Decimal }, index: number) => ({ id: `R${index}`, ...entry })),
    }));
    const tx = {
      journalVoucher: { findFirst, create, updateMany: vi.fn().mockResolvedValue({ count: 1 }), findFirstOrThrow: vi.fn() },
      fiscalPeriod: { findFirst: fiscalFindFirst },
      ...overrides,
    };
    const prisma = { $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    return { service: new FinanceService(prisma), findFirst, fiscalFindFirst, create, tx };
  }

  it('creates a draft reversal with every debit and credit side swapped and preserves canonical amounts', async () => {
    const { service, create, findFirst } = setup();
    const result = await service.reverseVoucher({
      voucherId: original.id, date: new Date('2026-12-15T00:00:00.000Z'),
      reason: 'اصلاح ثبت اشتباه فروش',
    }, 'SHOP_A', 'USER_A');

    expect(findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: original.id, shopId: 'SHOP_A' }, include: { entries: true },
    });
    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      shopId: 'SHOP_A', status: 'DRAFT', amountUnit: 'TOMAN',
      reversalOfId: original.id, reversalReason: 'اصلاح ثبت اشتباه فروش',
      createdBy: 'USER_A', reference: original.voucherNo,
    });
    expect(data.entries.create).toEqual([
      { accountId: 'CASH', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(1_000_000) },
      { accountId: 'SALES', debit: new Prisma.Decimal(1_000_000), credit: new Prisma.Decimal(0) },
    ]);
    expect(result.status).toBe('DRAFT');
  });

  it('requires a meaningful reason before touching the database', async () => {
    const { service, findFirst } = setup();
    await expect(service.reverseVoucher({
      voucherId: original.id, date: new Date(), reason: 'اشتباه',
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'INVALID_REVERSAL_REASON' });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('rejects a voucher that is not posted', async () => {
    const { service, findFirst } = setup();
    findFirst.mockReset().mockResolvedValueOnce({ ...original, status: 'DRAFT' });
    await expect(service.reverseVoucher({
      voucherId: original.id, date: new Date('2026-12-15T00:00:00.000Z'), reason: 'اصلاح ثبت اشتباه',
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'VOUCHER_NOT_POSTED' });
  });

  it('rejects a second reversal for the same original voucher', async () => {
    const { service, findFirst } = setup();
    findFirst.mockReset()
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce({ id: 'REVERSAL_EXISTS' });
    await expect(service.reverseVoucher({
      voucherId: original.id, date: new Date('2026-12-15T00:00:00.000Z'), reason: 'اصلاح ثبت اشتباه',
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'VOUCHER_ALREADY_REVERSED' });
  });

  it('rejects a reversal date outside every open fiscal period', async () => {
    const { service, fiscalFindFirst, create } = setup();
    fiscalFindFirst.mockResolvedValueOnce(null);
    await expect(service.reverseVoucher({
      voucherId: original.id, date: new Date('2026-12-15T00:00:00.000Z'), reason: 'اصلاح ثبت اشتباه',
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'NO_OPEN_FISCAL_PERIOD' });
    expect(create).not.toHaveBeenCalled();
  });
});
