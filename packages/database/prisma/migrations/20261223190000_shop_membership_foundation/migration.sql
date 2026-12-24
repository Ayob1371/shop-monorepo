-- Additive tenant-membership foundation.
-- Only Shop.ownerId is a proven user-to-shop relationship in the current schema.
-- Existing implicit User.shops links are intentionally NOT promoted: their roles
-- and lifecycle are unknown and must be reconciled explicitly before authorization.
CREATE TYPE "ShopMembershipRole" AS ENUM (
  'OWNER',
  'ADMIN',
  'MANAGER',
  'INVENTORY_MANAGER',
  'CASHIER',
  'WAITER',
  'KITCHEN',
  'SUPPORT',
  'VIEWER'
);

CREATE TYPE "ShopMembershipStatus" AS ENUM (
  'ACTIVE',
  'INVITED',
  'SUSPENDED',
  'REVOKED'
);

CREATE TABLE "ShopMembership" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "role" "ShopMembershipRole" NOT NULL DEFAULT 'CASHIER',
  "status" "ShopMembershipStatus" NOT NULL DEFAULT 'ACTIVE',
  "warehouseIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopMembership_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShopMembership_userId_shopId_key"
  ON "ShopMembership"("userId", "shopId");
CREATE INDEX "ShopMembership_shopId_status_idx"
  ON "ShopMembership"("shopId", "status");
CREATE INDEX "ShopMembership_userId_status_idx"
  ON "ShopMembership"("userId", "status");

ALTER TABLE "ShopMembership"
  ADD CONSTRAINT "ShopMembership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShopMembership"
  ADD CONSTRAINT "ShopMembership_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Safe, deterministic backfill: Shop.ownerId is an explicit ownership relation.
-- Do not infer staff membership from the legacy implicit many-to-many relation.
INSERT INTO "ShopMembership" (
  "id", "userId", "shopId", "role", "status", "warehouseIds", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  s."ownerId",
  s."id",
  'OWNER'::"ShopMembershipRole",
  'ACTIVE'::"ShopMembershipStatus",
  ARRAY[]::TEXT[],
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Shop" s
ON CONFLICT ("userId", "shopId") DO NOTHING;
