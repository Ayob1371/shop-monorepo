import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import { FinancialAccountsService } from '../services/financial-accounts.service';

describe('FinancialAccountsService', () => {
  it('scopes account listing to the authenticated shop', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = { financialAccount: { findMany } } as unknown as PrismaClient;
    await new FinancialAccountsService(prisma).list('SHOP_A');
    expect(findMany).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A', isActive: true },
      orderBy: [{ kind: 'asc' }, { currencyCode: 'asc' }, { code: 'asc' }],
    });
  });

  it('rejects a chart account outside the shop or not eligible for posting', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const tx = { chartOfAccount: { findFirst } };
    const prisma = { $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    await expect(new FinancialAccountsService(prisma).create('SHOP_A', {
      code: 'CASH-01', name: 'Main cash', kind: 'CASH', currencyCode: 'IRR', chartOfAccountId: 'COA_FROM_B',
    })).rejects.toBeInstanceOf(DomainError);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'COA_FROM_B', shopId: 'SHOP_A', type: 'ASSET' }),
    }));
  });

  it('refuses to deactivate an account with pending payments', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'ACCOUNT_A' });
    const count = vi.fn().mockResolvedValue(1);
    const update = vi.fn();
    const tx = { financialAccount: { findFirst, update }, payment: { count } };
    const prisma = { $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    await expect(new FinancialAccountsService(prisma).deactivate('SHOP_A', 'ACCOUNT_A'))
      .rejects.toMatchObject({ code: 'FINANCIAL_ACCOUNT_HAS_PENDING_PAYMENTS' });
    expect(update).not.toHaveBeenCalled();
  });
});
