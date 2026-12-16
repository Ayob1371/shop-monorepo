-- Associate each new branch-aware order with a branch while preserving legacy orders.
ALTER TABLE "Order"
  ADD COLUMN "branchId" TEXT;

CREATE INDEX "Order_shopId_branchId_idx"
  ON "Order"("shopId", "branchId");

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_shopId_branchId_fkey"
  FOREIGN KEY ("shopId", "branchId")
  REFERENCES "Branch"("shopId", "id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
