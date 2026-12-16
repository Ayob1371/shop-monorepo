-- Preserve the originating branch on sale journal vouchers.
ALTER TABLE "JournalVoucher"
  ADD COLUMN "branchId" TEXT;

CREATE INDEX "JournalVoucher_shopId_branchId_idx"
  ON "JournalVoucher"("shopId", "branchId");

ALTER TABLE "JournalVoucher"
  ADD CONSTRAINT "JournalVoucher_shopId_branchId_fkey"
  FOREIGN KEY ("shopId", "branchId")
  REFERENCES "Branch"("shopId", "id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
