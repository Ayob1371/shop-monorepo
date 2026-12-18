-- Preserve verified item-level tax and monetary evidence for future sales-return credit notes.
-- Nullable columns intentionally keep legacy/unpriced orders ineligible for automatic tax reversal.
ALTER TABLE "OrderItem"
  ADD COLUMN "taxCode" TEXT,
  ADD COLUMN "taxRate" DECIMAL(9,6),
  ADD COLUMN "subtotalAmount" DECIMAL(24,4),
  ADD COLUMN "taxAmount" DECIMAL(24,4),
  ADD COLUMN "totalAmount" DECIMAL(24,4);
