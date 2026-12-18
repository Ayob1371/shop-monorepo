import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@shop/database';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const suffix = randomUUID();
const userId = `warehouse-branch-user-${suffix}`;
const shopAId = `warehouse-branch-shop-a-${suffix}`;
const shopBId = `warehouse-branch-shop-b-${suffix}`;
const branchAId = `warehouse-branch-a-${suffix}`;
const branchBId = `warehouse-branch-b-${suffix}`;
const warehouseAId = `warehouse-branch-warehouse-a-${suffix}`;
const warehouseBId = `warehouse-branch-warehouse-b-${suffix}`;
const legacyWarehouseId = `warehouse-branch-legacy-${suffix}`;
const orderAId = `warehouse-branch-order-a-${suffix}`;
const orderBId = `warehouse-branch-order-b-${suffix}`;

describe.skipIf(!hasDatabase)('PostgreSQL warehouse branch assignment', () => {
  beforeAll(async () => {
    const now = new Date();
    await prisma.$executeRaw`
      INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
      VALUES (${userId}, ${`${suffix}@warehouse-branch.test`}, 'integration-test-hash', ${now})
    `;

    await prisma.$executeRaw`
      INSERT INTO "Shop" ("id", "name", "domain", "ownerId", "updatedAt")
      VALUES
        (${shopAId}, 'Warehouse branch shop A', ${`a-${suffix}.warehouse-branch.test`}, ${userId}, ${now}),
        (${shopBId}, 'Warehouse branch shop B', ${`b-${suffix}.warehouse-branch.test`}, ${userId}, ${now})
    `;

    await prisma.$executeRaw`
      INSERT INTO "Branch" ("id", "shopId", "code", "name", "updatedAt")
      VALUES
        (${branchAId}, ${shopAId}, 'MAIN', 'Shop A main branch', ${now}),
        (${branchBId}, ${shopBId}, 'MAIN', 'Shop B main branch', ${now})
    `;
  });

  afterAll(async () => {
    await prisma.$executeRaw`
      DELETE FROM "Order" WHERE "id" IN (${orderAId}, ${orderBId})
    `;
    await prisma.$executeRaw`
      DELETE FROM "Warehouse"
      WHERE "id" IN (${warehouseAId}, ${warehouseBId}, ${legacyWarehouseId})
    `;
    await prisma.$executeRaw`
      DELETE FROM "Branch" WHERE "id" IN (${branchAId}, ${branchBId})
    `;
    await prisma.$executeRaw`
      DELETE FROM "Shop" WHERE "id" IN (${shopAId}, ${shopBId})
    `;
    await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = ${userId}`;
  });

  it('allows a warehouse to reference a branch belonging to the same shop', async () => {
    await prisma.$executeRaw`
      INSERT INTO "Warehouse" ("id", "name", "shopId", "branchId")
      VALUES (${warehouseAId}, 'Shop A warehouse', ${shopAId}, ${branchAId})
    `;

    const rows = await prisma.$queryRaw<Array<{ shopId: string; branchId: string | null }>>`
      SELECT "shopId", "branchId" FROM "Warehouse" WHERE "id" = ${warehouseAId}
    `;

    expect(rows).toEqual([{ shopId: shopAId, branchId: branchAId }]);
  });

  it('rejects assigning a warehouse to a branch owned by another shop', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO "Warehouse" ("id", "name", "shopId", "branchId")
        VALUES (${warehouseBId}, 'Invalid cross-tenant warehouse', ${shopAId}, ${branchBId})
      `,
    ).rejects.toThrow();
  });

  it('prevents deleting a branch while a warehouse references it', async () => {
    await expect(
      prisma.$executeRaw`DELETE FROM "Branch" WHERE "id" = ${branchAId}`,
    ).rejects.toThrow();
  });

  it('allows an order to reference a branch from its own shop', async () => {
    await prisma.$executeRaw`
      INSERT INTO "Order" ("id", "shopId", "branchId", "updatedAt")
      VALUES (${orderAId}, ${shopAId}, ${branchAId}, ${new Date()})
    `;

    const rows = await prisma.$queryRaw<Array<{ shopId: string | null; branchId: string | null }>>`
      SELECT "shopId", "branchId" FROM "Order" WHERE "id" = ${orderAId}
    `;
    expect(rows).toEqual([{ shopId: shopAId, branchId: branchAId }]);
  });

  it('rejects an order assigned to a branch from another shop', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO "Order" ("id", "shopId", "branchId", "updatedAt")
        VALUES (${orderBId}, ${shopAId}, ${branchBId}, ${new Date()})
      `,
    ).rejects.toThrow();
  });

  it('preserves legacy warehouses without a branch assignment', async () => {
    await prisma.$executeRaw`
      INSERT INTO "Warehouse" ("id", "name", "shopId")
      VALUES (${legacyWarehouseId}, 'Legacy unassigned warehouse', ${shopAId})
    `;

    const rows = await prisma.$queryRaw<Array<{ branchId: string | null }>>`
      SELECT "branchId" FROM "Warehouse" WHERE "id" = ${legacyWarehouseId}
    `;

    expect(rows).toEqual([{ branchId: null }]);
  });
});
