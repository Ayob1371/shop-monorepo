-- Persist the physical receipt audit separately from payment and accounting effects.
ALTER TABLE "SalesReturn"
  ADD COLUMN "receivedAt" TIMESTAMP(3),
  ADD COLUMN "receivedBy" TEXT,
  ADD COLUMN "receiptDetails" JSONB;

CREATE INDEX "SalesReturn_shopId_status_receivedAt_idx"
  ON "SalesReturn"("shopId", "status", "receivedAt");
