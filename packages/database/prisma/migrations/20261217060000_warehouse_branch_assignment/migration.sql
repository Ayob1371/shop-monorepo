-- Link warehouses to an optional branch while preserving legacy rows.
-- The composite foreign key prevents assigning a warehouse to another shop's branch.
ALTER TABLE "Warehouse"
  ADD COLUMN "branchId" TEXT;

CREATE INDEX "Warehouse_shopId_branchId_idx"
  ON "Warehouse"("shopId", "branchId");

ALTER TABLE "Warehouse"
  ADD CONSTRAINT "Warehouse_shopId_branchId_fkey"
  FOREIGN KEY ("shopId", "branchId")
  REFERENCES "Branch"("shopId", "id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
