import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@shop/database';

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
});
