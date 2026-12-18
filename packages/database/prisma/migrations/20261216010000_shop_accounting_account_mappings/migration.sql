-- Tenant-scoped mapping from restaurant accounting roles to posting ledger accounts.
CREATE TABLE "ShopAccountingAccountMapping" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "chartOfAccountId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShopAccountingAccountMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShopAccountingAccountMapping_shopId_role_key"
  ON "ShopAccountingAccountMapping"("shopId", "role");
CREATE UNIQUE INDEX "ShopAccountingAccountMapping_shopId_id_key"
  ON "ShopAccountingAccountMapping"("shopId", "id");
CREATE INDEX "ShopAccountingAccountMapping_shopId_chartOfAccountId_idx"
  ON "ShopAccountingAccountMapping"("shopId", "chartOfAccountId");

ALTER TABLE "ShopAccountingAccountMapping"
  ADD CONSTRAINT "ShopAccountingAccountMapping_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShopAccountingAccountMapping"
  ADD CONSTRAINT "ShopAccountingAccountMapping_shopId_chartOfAccountId_fkey"
  FOREIGN KEY ("shopId", "chartOfAccountId") REFERENCES "ChartOfAccount"("shopId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
