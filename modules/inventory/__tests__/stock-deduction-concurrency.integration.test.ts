import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@shop/database';
import { StockDeductionService } from '../services/StockDeductionService';

const probeId = 'inventory-deduction-concurrency-probe';
const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)('PostgreSQL stock deduction concurrency', () => {
  beforeAll(async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "InventoryConcurrencyProbe" (
        "id" TEXT PRIMARY KEY,
        "quantity" INTEGER NOT NULL CHECK ("quantity" >= 0)
      )
    `);
  });

  afterAll(async () => {
    await prisma.$executeRaw`
      DELETE FROM "InventoryConcurrencyProbe"
      WHERE "id" IN (${probeId}, ${probeId + '-line-a'}, ${probeId + '-line-b'})
    `;
  });

  it('allows only one concurrent deduction when stock is sufficient for one request', async () => {
    await prisma.$executeRaw`
      INSERT INTO "InventoryConcurrencyProbe" ("id", "quantity")
      VALUES (${probeId}, 10)
      ON CONFLICT ("id") DO UPDATE SET "quantity" = EXCLUDED."quantity"
    `;

    const attemptDeduction = () =>
      prisma.$transaction(async (tx) =>
        tx.$executeRaw`
          UPDATE "InventoryConcurrencyProbe"
          SET "quantity" = "quantity" - 7
          WHERE "id" = ${probeId} AND "quantity" >= 7
        `,
      );

    const results = await Promise.all([attemptDeduction(), attemptDeduction()]);

    expect(results.sort()).toEqual([0, 1]);

    const rows = await prisma.$queryRaw<Array<{ quantity: number }>>`
      SELECT "quantity"
      FROM "InventoryConcurrencyProbe"
      WHERE "id" = ${probeId}
    `;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].quantity)).toBe(3);
  });

  it('rolls back earlier ingredient deductions when a later ingredient fails', async () => {
    const firstId = probeId + '-line-a';
    const secondId = probeId + '-line-b';

    await prisma.$executeRaw`
      INSERT INTO "InventoryConcurrencyProbe" ("id", "quantity")
      VALUES (${firstId}, 10), (${secondId}, 2)
      ON CONFLICT ("id") DO UPDATE SET "quantity" = EXCLUDED."quantity"
    `;

    await expect(
      prisma.$transaction(async (tx) => {
        const first = await tx.$executeRaw`
          UPDATE "InventoryConcurrencyProbe"
          SET "quantity" = "quantity" - 7
          WHERE "id" = ${firstId} AND "quantity" >= 7
        `;
        if (first !== 1) throw new Error('FIRST_INGREDIENT_DEDUCTION_FAILED');

        const second = await tx.$executeRaw`
          UPDATE "InventoryConcurrencyProbe"
          SET "quantity" = "quantity" - 7
          WHERE "id" = ${secondId} AND "quantity" >= 7
        `;
        if (second !== 1) throw new Error('SECOND_INGREDIENT_DEDUCTION_FAILED');
      }),
    ).rejects.toThrow('SECOND_INGREDIENT_DEDUCTION_FAILED');

    const rows = await prisma.$queryRaw<Array<{ id: string; quantity: number }>>`
      SELECT "id", "quantity"
      FROM "InventoryConcurrencyProbe"
      WHERE "id" IN (${firstId}, ${secondId})
      ORDER BY "id"
    `;

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => Number(row.quantity))).toEqual([10, 2]);
  });

  it('rolls back real StockDeductionService stock updates when a later order line has insufficient stock', async () => {
    const firstId = probeId + '-line-a';
    const secondId = probeId + '-line-b';

    await prisma.$executeRaw`
      INSERT INTO "InventoryConcurrencyProbe" ("id", "quantity")
      VALUES (${firstId}, 10), (${secondId}, 2)
      ON CONFLICT ("id") DO UPDATE SET "quantity" = EXCLUDED."quantity"
    `;

    await expect(
      prisma.$transaction(async (tx) => {
        const adapter = {
          orderItem: { findFirst: async () => ({ id: 'integration-order-item', order: { branchId: null } }) },
          inventoryDeduction: {
            findUnique: async () => null,
            create: async () => ({ id: 'integration-deduction' }),
          },
          menuItem: { findFirst: async () => ({ id: 'menu-item' }) },
          warehouse: { findFirst: async () => ({ id: 'warehouse' }) },
          recipe: {
            findFirst: async ({ where }: { where: { menuItemId: string } }) => {
              const ingredientId = where.menuItemId === 'menu-a' ? firstId : secondId;
              return {
                currentRevision: {
                  id: 'revision-' + where.menuItemId,
                  revisionNumber: 1,
                  ingredients: [{
                    id: 'revision-ingredient-' + where.menuItemId,
                    ingredientId,
                    ingredientNameSnapshot: ingredientId,
                    quantity: '7',
                    unit: 'G',
                    normalizedBaseQuantity: '7',
                    baseUnitSymbolSnapshot: 'G',
                    conversionFactor: '1',
                    conversionRuleVersion: 'integration-test-v1',
                    ingredient: { shopId: 'shop-1' },
                  }],
                },
              };
            },
          },
          stock: {
            updateMany: async ({ where }: { where: { ingredientId: string; quantity: { gte: unknown } } }) => {
              const count = await tx.$executeRaw`
                UPDATE "InventoryConcurrencyProbe"
                SET "quantity" = "quantity" - 7
                WHERE "id" = ${where.ingredientId} AND "quantity" >= 7
              `;
              return { count: Number(count) };
            },
            findFirst: async ({ where }: { where: { ingredientId: string } }) => {
              const rows = await tx.$queryRaw<Array<{ quantity: number }>>`
                SELECT "quantity"
                FROM "InventoryConcurrencyProbe"
                WHERE "id" = ${where.ingredientId}
              `;
              return rows[0] ? { quantity: rows[0].quantity } : null;
            },
          },
          stockMovementLog: { create: async () => ({ id: 'integration-movement' }) },
        };

        const service = new StockDeductionService(adapter as never);
        for (const [menuItemId, orderItemId] of [
          ['menu-a', 'order-item-a'],
          ['menu-b', 'order-item-b'],
        ]) {
          await service.executeDeduction({
            shopId: 'shop-1',
            menuItemId,
            orderQuantity: 1,
            warehouseId: 'warehouse-1',
            referenceId: orderItemId,
            orderId: 'order-1',
            orderItemId,
          });
        }
      }),
    ).rejects.toThrow('Insufficient stock');

    const rows = await prisma.$queryRaw<Array<{ id: string; quantity: number }>>`
      SELECT "id", "quantity"
      FROM "InventoryConcurrencyProbe"
      WHERE "id" IN (${firstId}, ${secondId})
      ORDER BY "id"
    `;
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => Number(row.quantity))).toEqual([10, 2]);
  });

});
