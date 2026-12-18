import { describe, expect, it, vi } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService fiscal year and period management', () => {
  const year = {
    code: 'FY-2026',
    name: 'سال مالی ۱۴۰۵',
    startsOn: new Date('2026-03-21T00:00:00.000Z'),
    endsOn: new Date('2027-03-21T00:00:00.000Z'),
  };
  const validPeriods = [
    { periodNo: 1, name: 'فروردین', startsOn: new Date('2026-03-21T00:00:00.000Z'), endsOn: new Date('2026-04-21T00:00:00.000Z') },
    { periodNo: 2, name: 'اردیبهشت', startsOn: new Date('2026-04-21T00:00:00.000Z'), endsOn: new Date('2026-05-22T00:00:00.000Z') },
  ];

  function createSetup(overlap: { id: string } | null = null) {
    const findFirst = vi.fn().mockResolvedValue(overlap);
    const create = vi.fn().mockImplementation(async ({ data, include }) => ({
      id: 'FY_CREATED',
      ...data,
      periods: data.periods.create.map((period: object, index: number) => ({ id: `PERIOD_${index + 1}`, ...period })),
    }));
    const tx = { fiscalYear: { findFirst, create } };
    const prisma = {
      $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    return { service: new FinanceService(prisma), findFirst, create };
  }

  it('creates a tenant-scoped fiscal year with ordered periods', async () => {
    const { service, findFirst, create } = createSetup();
    const result = await service.createFiscalYear({ ...year, periods: [...validPeriods].reverse() }, 'SHOP_A');

    expect(findFirst).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', startsOn: { lt: year.endsOn }, endsOn: { gt: year.startsOn } },
      select: { id: true },
    });
    const created = create.mock.calls[0][0].data.periods.create;
    expect(created.map((period: { periodNo: number }) => period.periodNo)).toEqual([1, 2]);
    expect(result.id).toBe('FY_CREATED');
  });

  it('rejects an overlapping fiscal year for the same shop', async () => {
    const { service, create } = createSetup({ id: 'FY_EXISTING' });
    await expect(service.createFiscalYear({ ...year, periods: validPeriods }, 'SHOP_A'))
      .rejects.toMatchObject({ code: 'FISCAL_YEAR_OVERLAP' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects periods that overlap each other', async () => {
    const { service, create } = createSetup();
    const overlapping = [
      validPeriods[0],
      { ...validPeriods[1], startsOn: new Date('2026-04-20T00:00:00.000Z') },
    ];
    await expect(service.createFiscalYear({ ...year, periods: overlapping }, 'SHOP_A'))
      .rejects.toMatchObject({ code: 'INVALID_FISCAL_PERIODS' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a period outside its fiscal year', async () => {
    const { service, create } = createSetup();
    const outside = [{ ...validPeriods[0], startsOn: new Date('2026-03-20T00:00:00.000Z') }];
    await expect(service.createFiscalYear({ ...year, periods: outside }, 'SHOP_A'))
      .rejects.toMatchObject({ code: 'INVALID_FISCAL_PERIODS' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects duplicate or invalid period numbers before touching the database', async () => {
    const { service, findFirst } = createSetup();
    const duplicate = [validPeriods[0], { ...validPeriods[1], periodNo: 1 }];
    await expect(service.createFiscalYear({ ...year, periods: duplicate }, 'SHOP_A'))
      .rejects.toMatchObject({ code: 'INVALID_FISCAL_PERIOD_NUMBERS' });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('rejects an invalid fiscal-year date range', async () => {
    const { service, findFirst } = createSetup();
    await expect(service.createFiscalYear({
      ...year, startsOn: year.endsOn, periods: validPeriods,
    }, 'SHOP_A')).rejects.toMatchObject({ code: 'INVALID_FISCAL_RANGE' });
    expect(findFirst).not.toHaveBeenCalled();
  });
});
