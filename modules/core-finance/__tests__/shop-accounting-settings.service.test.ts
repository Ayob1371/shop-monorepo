import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { ShopAccountingSettingsService } from '../services/shop-accounting-settings.service';

describe('ShopAccountingSettingsService', () => {
  it('returns null when a shop has not explicitly selected an amount unit', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const db = { shopAccountingSettings: { findUnique } } as unknown as PrismaClient;

    await expect(new ShopAccountingSettingsService(db).getDefaultAmountUnit('SHOP_A')).resolves.toBeNull();
    expect(findUnique).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A' },
      select: { defaultAmountUnit: true },
    });
  });

  it('updates the shop preference and audits the change atomically', async () => {
    const findUnique = vi.fn().mockResolvedValue({ defaultAmountUnit: null });
    const upsert = vi.fn().mockResolvedValue({ defaultAmountUnit: 'TOMAN' });
    const auditCreate = vi.fn().mockResolvedValue({ id: 'AUDIT_1' });
    const tx = {
      shopAccountingSettings: { findUnique, upsert },
      auditLog: { create: auditCreate },
    };
    const transaction = vi.fn(async (callback: (client: unknown) => unknown) => callback(tx));
    const db = { $transaction: transaction } as unknown as PrismaClient;

    await expect(new ShopAccountingSettingsService(db).setDefaultAmountUnit('SHOP_A', 'USER_A', 'TOMAN'))
      .resolves.toEqual({ defaultAmountUnit: 'TOMAN', previousAmountUnit: null, changed: true });

    expect(transaction).toHaveBeenCalledOnce();
    expect(upsert).toHaveBeenCalledWith({
      where: { shopId: 'SHOP_A' },
      create: { shopId: 'SHOP_A', defaultAmountUnit: 'TOMAN' },
      update: { defaultAmountUnit: 'TOMAN' },
      select: { defaultAmountUnit: true },
    });
    expect(auditCreate).toHaveBeenCalledWith({
      data: {
        entityType: 'SHOP_ACCOUNTING_SETTINGS',
        entityId: 'SHOP_A',
        userId: 'USER_A',
        reason: 'DEFAULT_AMOUNT_UNIT_CHANGED:UNSET->TOMAN',
        severity: 'NOTICE',
      },
    });
  });

  it('does not create a redundant audit event when the preference is unchanged', async () => {
    const findUnique = vi.fn().mockResolvedValue({ defaultAmountUnit: 'RIAL' });
    const upsert = vi.fn().mockResolvedValue({ defaultAmountUnit: 'RIAL' });
    const auditCreate = vi.fn();
    const tx = {
      shopAccountingSettings: { findUnique, upsert },
      auditLog: { create: auditCreate },
    };
    const db = {
      $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new ShopAccountingSettingsService(db).setDefaultAmountUnit('SHOP_A', 'USER_A', 'RIAL'))
      .resolves.toEqual({ defaultAmountUnit: 'RIAL', previousAmountUnit: 'RIAL', changed: false });
    expect(auditCreate).not.toHaveBeenCalled();
  });
});
