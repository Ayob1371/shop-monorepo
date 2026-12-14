import type { AmountUnit, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient;

export class ShopAccountingSettingsService {
  constructor(private readonly db: DbClient) {}

  /**
   * null means the shop has not explicitly chosen a display unit yet.
   * Never infer a value from legacy UI labels or stored order amounts.
   */
  async getDefaultAmountUnit(shopId: string): Promise<AmountUnit | null> {
    const settings = await this.db.shopAccountingSettings.findUnique({
      where: { shopId },
      select: { defaultAmountUnit: true },
    });
    return settings?.defaultAmountUnit ?? null;
  }

  /**
   * Changes the shop-wide display preference only. It does not rewrite
   * invoice, payment, inventory, or ledger amounts.
   */
  async setDefaultAmountUnit(
    shopId: string,
    actorUserId: string,
    amountUnit: AmountUnit,
  ): Promise<{ defaultAmountUnit: AmountUnit; previousAmountUnit: AmountUnit | null; changed: boolean }> {
    return this.db.$transaction(async (tx) => {
      const previous = await tx.shopAccountingSettings.findUnique({
        where: { shopId },
        select: { defaultAmountUnit: true },
      });
      const previousAmountUnit = previous?.defaultAmountUnit ?? null;
      const changed = previousAmountUnit !== amountUnit;

      const saved = await tx.shopAccountingSettings.upsert({
        where: { shopId },
        create: { shopId, defaultAmountUnit: amountUnit },
        update: { defaultAmountUnit: amountUnit },
        select: { defaultAmountUnit: true },
      });

      if (changed) {
        await tx.auditLog.create({
          data: {
            entityType: 'SHOP_ACCOUNTING_SETTINGS',
            entityId: shopId,
            userId: actorUserId,
            reason: `DEFAULT_AMOUNT_UNIT_CHANGED:${previousAmountUnit ?? 'UNSET'}->${amountUnit}`,
            severity: 'NOTICE',
          },
        });
      }

      if (saved.defaultAmountUnit === null) {
        throw new Error('Shop amount unit must be non-null after an explicit update.');
      }

      return {
        defaultAmountUnit: saved.defaultAmountUnit,
        previousAmountUnit,
        changed,
      };
    });
  }
}
