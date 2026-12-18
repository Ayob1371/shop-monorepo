import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService journal vouchers', () => {
  function setup() {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'ACCOUNT_CASH', code: '101', name: 'صندوق', type: 'ASSET' },
      { id: 'ACCOUNT_REVENUE', code: '401', name: 'فروش', type: 'REVENUE' },
    ]);
    const create = vi.fn().mockImplementation(async ({ data, include }) => ({
      id: 'VOUCHER_1',
      voucherNo: data.voucherNo,
      date: data.date,
      description: data.description ?? null,
      status: data.status,
      amountUnit: data.amountUnit,
      entries: data.entries.create.map((entry: { accountId: string; debit: Prisma.Decimal; credit: Prisma.Decimal }, index: number) => ({
        id: `ENTRY_${index + 1}`,
        ...entry,
      })),
    }));
    const tx = { chartOfAccount: { findMany }, journalVoucher: { create } };
    const transaction = vi.fn(async (callback: (client: unknown) => unknown) => callback(tx));
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    return { service: new FinanceService(prisma), findMany, create, transaction };
  }

  it('stores toman-entered journal lines in canonical rial exactly once', async () => {
    const { service, findMany, create } = setup();
    const result = await service.createVoucher({
      date: new Date('2026-12-15T00:00:00.000Z'),
      amountUnit: 'TOMAN',
      description: 'ثبت فروش نقدی',
      entries: [
        { accountCode: '101', debit: 125_000, credit: 0 },
        { accountCode: '401', debit: 0, credit: 125_000 },
      ],
    }, 'SHOP_A', 'USER_A');

    expect(findMany).toHaveBeenCalledWith({
      where: { code: { in: ['101', '401'] }, shopId: 'SHOP_A', isActive: true, allowPosting: true, archivedAt: null },
    });
    const persisted = create.mock.calls[0][0].data.entries.create;
    expect(persisted[0].debit.toString()).toBe('1250000');
    expect(persisted[1].credit.toString()).toBe('1250000');
    expect(result.amountUnit).toBe('TOMAN');
    expect(result.status).toBe('DRAFT');
  });

  it('persists the optional branch dimension on a journal voucher', async () => {
    const { service, create } = setup();
    await service.createVoucher({
      date: new Date('2026-12-15T00:00:00.000Z'),
      amountUnit: 'RIAL',
      branchId: 'BRANCH_A',
      entries: [
        { accountCode: '101', debit: 100, credit: 0 },
        { accountCode: '401', debit: 0, credit: 100 },
      ],
    }, 'SHOP_A', 'USER_A');
    expect(create.mock.calls[0][0].data).toEqual(expect.objectContaining({ branchId: 'BRANCH_A' }));
  });

  it('keeps rial-entered amounts unchanged in the ledger', async () => {
    const { service, create } = setup();
    await service.createVoucher({
      date: new Date('2026-12-15T00:00:00.000Z'),
      amountUnit: 'RIAL',
      entries: [
        { accountCode: '101', debit: 125_000, credit: 0 },
        { accountCode: '401', debit: 0, credit: 125_000 },
      ],
    }, 'SHOP_A', 'USER_A');
    const persisted = create.mock.calls[0][0].data.entries.create;
    expect(persisted[0].debit.toString()).toBe('125000');
    expect(persisted[1].credit.toString()).toBe('125000');
  });

  it('rejects an unbalanced voucher before opening a database transaction', async () => {
    const { service } = setup();
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'RIAL',
      entries: [
        { accountCode: '101', debit: 100, credit: 0 },
        { accountCode: '401', debit: 0, credit: 90 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'UNBALANCED_VOUCHER' });
  });

  it('rejects a one-line voucher before opening a database transaction', async () => {
    const { service } = setup();
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'RIAL',
      entries: [{ accountCode: '101', debit: 100, credit: 0 }],
    }, 'SHOP_A', 'USER_A')).rejects.toThrow('at least two entries');
  });

  it('rejects negative debit or credit amounts before opening a database transaction', async () => {
    const { service, transaction, create } = setup();
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'RIAL',
      entries: [
        { accountCode: '101', debit: -100, credit: 0 },
        { accountCode: '401', debit: 0, credit: -100 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toThrow(RangeError);
    expect(transaction).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a row that debits and credits the same time', async () => {
    const { service } = setup();
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'RIAL',
      entries: [
        { accountCode: '101', debit: 100, credit: 10 },
        { accountCode: '401', debit: 0, credit: 90 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'INVALID_ENTRY_SIDE' });
  });

  it('rejects accounts that are not active posting accounts in the current shop', async () => {
    const { service, findMany, create } = setup();
    findMany.mockResolvedValueOnce([{ id: 'ACCOUNT_CASH', code: '101', name: 'صندوق', type: 'ASSET' }]);
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'RIAL',
      entries: [
        { accountCode: '101', debit: 100, credit: 0 },
        { accountCode: '401', debit: 0, credit: 100 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects toman conversion overflow before persisting any voucher', async () => {
    const { service, create } = setup();
    await expect(service.createVoucher({
      date: new Date(),
      amountUnit: 'TOMAN',
      entries: [
        { accountCode: '101', debit: Math.floor(Number.MAX_SAFE_INTEGER / 10) + 1, credit: 0 },
        { accountCode: '401', debit: 0, credit: Math.floor(Number.MAX_SAFE_INTEGER / 10) + 1 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toThrow(RangeError);
    expect(create).not.toHaveBeenCalled();
  });
});


describe('FinanceService source-event idempotency', () => {
  const input = () => ({
    date: new Date('2026-12-15T00:00:00.000Z'),
    amountUnit: 'TOMAN' as const,
    description: 'ثبت فروش سفارش',
    reference: 'ORDER_1',
    sourceType: 'ORDER_SALE',
    sourceId: 'ORDER_1',
    sourceEventId: 'ORDER_1:SALE:1',
    idempotencyKey: 'order-sale:ORDER_1:1',
    entries: [
      { accountCode: '101', debit: 125_000, credit: 0 },
      { accountCode: '401', debit: 0, credit: 125_000 },
    ],
  });

  function existingVoucher(overrides: Record<string, unknown> = {}) {
    return {
      id: 'VOUCHER_EXISTING',
      voucherNo: 'SYS-001',
      date: new Date('2026-12-15T00:00:00.000Z'),
      description: 'ثبت فروش سفارش',
      reference: 'ORDER_1',
      status: 'DRAFT',
      amountUnit: 'TOMAN',
      sourceType: 'ORDER_SALE',
      sourceId: 'ORDER_1',
      sourceEventId: 'ORDER_1:SALE:1',
      idempotencyKey: 'order-sale:ORDER_1:1',
      entries: [
        { id: 'E1', accountId: 'A1', debit: new Prisma.Decimal(1_250_000), credit: new Prisma.Decimal(0), account: { code: '101' } },
        { id: 'E2', accountId: 'A2', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(1_250_000), account: { code: '401' } },
      ],
      ...overrides,
    };
  }

  it('returns the original voucher for an identical source-event replay without writing', async () => {
    const existing = existingVoucher();
    const findFirst = vi.fn().mockResolvedValue(existing);
    const transaction = vi.fn();
    const prisma = { journalVoucher: { findFirst }, $transaction: transaction } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    const result = await service.createVoucher(input(), 'SHOP_A', 'USER_A');

    expect(result.id).toBe('VOUCHER_EXISTING');
    expect(findFirst).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', idempotencyKey: 'order-sale:ORDER_1:1' },
      include: { entries: { include: { account: { select: { code: true } } } } },
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects reuse of a source-event key with a different amount or account payload', async () => {
    const existing = existingVoucher();
    const findFirst = vi.fn().mockResolvedValue(existing);
    const transaction = vi.fn();
    const prisma = { journalVoucher: { findFirst }, $transaction: transaction } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.createVoucher({
      ...input(),
      entries: [
        { accountCode: '101', debit: 130_000, credit: 0 },
        { accountCode: '401', debit: 0, credit: 130_000 },
      ],
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'VOUCHER_IDEMPOTENCY_CONFLICT' });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('requires all source-event identity fields together', async () => {
    const transaction = vi.fn();
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.createVoucher({
      ...input(),
      sourceType: undefined,
    }, 'SHOP_A', 'USER_A')).rejects.toMatchObject({ code: 'INVALID_VOUCHER_SOURCE' });
    expect(transaction).not.toHaveBeenCalled();
  });
});
