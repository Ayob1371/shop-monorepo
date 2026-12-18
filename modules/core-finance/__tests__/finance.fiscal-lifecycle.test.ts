import { describe, expect, it, vi } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { FinanceService } from '../services/finance.service';

describe('FinanceService fiscal lifecycle', () => {
  it('does not close a fiscal year while any period remains open', async () => {
    const update = vi.fn();
    const findFirst = vi.fn().mockResolvedValue({
      id: 'FY_A', status: 'OPEN', periods: [{ status: 'CLOSED' }, { status: 'OPEN' }],
    });
    const tx = { fiscalYear: { findFirst, update } };
    const prisma = { $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.setFiscalYearStatus('SHOP_A', 'FY_A', 'USER_A', 'CLOSED'))
      .rejects.toMatchObject({ code: 'OPEN_FISCAL_PERIODS' });
    expect(update).not.toHaveBeenCalled();
  });

  it('closes a fiscal year after every period is closed and records the actor', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'FY_A', status: 'CLOSED' });
    const findFirst = vi.fn().mockResolvedValue({
      id: 'FY_A', status: 'OPEN', periods: [{ status: 'CLOSED' }, { status: 'CLOSED' }],
    });
    const tx = { fiscalYear: { findFirst, update } };
    const prisma = { $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await service.setFiscalYearStatus('SHOP_A', 'FY_A', 'USER_A', 'CLOSED');
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'FY_A', shopId: 'SHOP_A' } }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'FY_A' },
      data: expect.objectContaining({ status: 'CLOSED', closedBy: 'USER_A', closedAt: expect.any(Date) }),
    }));
  });

  it('does not reopen a period when its fiscal year is closed', async () => {
    const update = vi.fn();
    const findFirst = vi.fn().mockResolvedValue({
      id: 'PERIOD_A', status: 'CLOSED', fiscalYear: { status: 'CLOSED' },
    });
    const tx = { fiscalPeriod: { findFirst, update } };
    const prisma = { $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    const service = new FinanceService(prisma);

    await expect(service.setFiscalPeriodStatus('SHOP_A', 'PERIOD_A', 'USER_A', 'OPEN', 'اصلاح اشتباه ثبت شده'))
      .rejects.toMatchObject({ code: 'FISCAL_YEAR_CLOSED' });
    expect(update).not.toHaveBeenCalled();
  });
});
