import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { ShopAccountingAccountMappingService } from '../services/shop-accounting-account-mapping.service';

describe('ShopAccountingAccountMappingService', () => {
  it('lists only mappings belonging to the requested shop', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    await new ShopAccountingAccountMappingService(prisma).list('SHOP_A');
    expect(findMany).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A' },
      include: { chartOfAccount: { select: { id: true, code: true, name: true, type: true } } },
      orderBy: { role: 'asc' },
    });
  });

  it('rejects accounts from another shop, inactive accounts, and wrong account types', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const upsert = vi.fn();
    const tx = { chartOfAccount: { findFirst }, shopAccountingAccountMapping: { upsert } };
    const prisma = { $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    await expect(new ShopAccountingAccountMappingService(prisma).set('SHOP_A', 'SALES_REVENUE', 'COA_1'))
      .rejects.toMatchObject({ code: 'INVALID_ACCOUNTING_MAPPING_TARGET' });
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: 'COA_1', shopId: 'SHOP_A', isActive: true, allowPosting: true,
        archivedAt: null, type: 'REVENUE',
      },
      select: { id: true },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('creates or replaces a role mapping only within the shop scope', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'COA_CASH' });
    const upsert = vi.fn().mockResolvedValue({ id: 'MAP_1' });
    const tx = { chartOfAccount: { findFirst }, shopAccountingAccountMapping: { upsert } };
    const prisma = { $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)) } as unknown as PrismaClient;
    await new ShopAccountingAccountMappingService(prisma).set('SHOP_A', 'CASH_ON_HAND', 'COA_CASH');
    expect(upsert).toHaveBeenCalledWith({
      where: { shopId_role: { shopId: 'SHOP_A', role: 'CASH_ON_HAND' } },
      create: { shopId: 'SHOP_A', role: 'CASH_ON_HAND', chartOfAccountId: 'COA_CASH' },
      update: { chartOfAccountId: 'COA_CASH' },
      include: { chartOfAccount: { select: { id: true, code: true, name: true, type: true } } },
    });
  });

  it('clears only the requested shop role and reports whether it existed', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = { shopAccountingAccountMapping: { deleteMany } } as unknown as PrismaClient;
    await expect(new ShopAccountingAccountMappingService(prisma).clear('SHOP_A', 'BANK')).resolves.toBe(true);
    expect(deleteMany).toHaveBeenCalledWith({ where: { shopId: 'SHOP_A', role: 'BANK' } });
  });

  it('rejects unknown roles before database writes', async () => {
    const deleteMany = vi.fn();
    const prisma = { shopAccountingAccountMapping: { deleteMany } } as unknown as PrismaClient;
    await expect(new ShopAccountingAccountMappingService(prisma).clear('SHOP_A', 'UNKNOWN' as never))
      .rejects.toMatchObject({ code: 'INVALID_ACCOUNTING_MAPPING_ROLE' });
    expect(deleteMany).not.toHaveBeenCalled();
  });
  it('resolves required mappings and rejects a missing role', async () => {
    const findMany = vi.fn().mockResolvedValue([{
      role: 'SALES_REVENUE',
      chartOfAccount: { id: 'COA_REV', type: 'REVENUE', isActive: true, allowPosting: true, archivedAt: null },
    }]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    const service = new ShopAccountingAccountMappingService(prisma);
    await expect(service.resolveRequired('SHOP_A', ['SALES_REVENUE'])).resolves.toEqual({ SALES_REVENUE: 'COA_REV' });
    await expect(service.resolveRequired('SHOP_A', ['BANK'])).rejects.toMatchObject({ code: 'ACCOUNTING_MAPPING_MISSING' });
  });

  it('fails closed when a mapped ledger account becomes inactive', async () => {
    const findMany = vi.fn().mockResolvedValue([{
      role: 'CASH_ON_HAND',
      chartOfAccount: { id: 'COA_CASH', type: 'ASSET', isActive: false, allowPosting: true, archivedAt: null },
    }]);
    const prisma = { shopAccountingAccountMapping: { findMany } } as unknown as PrismaClient;
    await expect(new ShopAccountingAccountMappingService(prisma).resolveRequired('SHOP_A', ['CASH_ON_HAND']))
      .rejects.toMatchObject({ code: 'ACCOUNTING_MAPPING_STALE' });
  });

});
