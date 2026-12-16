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
      DELETE FROM "InventoryConcurrencyProbe" WHERE "id" = ${probeId}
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
});
