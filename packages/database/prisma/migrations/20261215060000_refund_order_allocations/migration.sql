-- Preserve the order-level source allocation for each refund.
-- Refunds against payments without order allocations may have no rows here.
CREATE TABLE "RefundAllocation" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "refundId" TEXT NOT NULL,
  "paymentAllocationId" TEXT NOT NULL,
  "amount" DECIMAL(24,4) NOT NULL,
  "amountUnit" "AmountUnit",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RefundAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RefundAllocation_amount_check" CHECK ("amount" > 0)
);

CREATE UNIQUE INDEX "RefundAllocation_shopId_id_key"
  ON "RefundAllocation"("shopId", "id");
CREATE UNIQUE INDEX "RefundAllocation_shopId_refundId_paymentAllocationId_key"
  ON "RefundAllocation"("shopId", "refundId", "paymentAllocationId");
CREATE INDEX "RefundAllocation_shopId_paymentAllocationId_idx"
  ON "RefundAllocation"("shopId", "paymentAllocationId");

ALTER TABLE "RefundAllocation"
  ADD CONSTRAINT "RefundAllocation_shopId_refundId_fkey"
    FOREIGN KEY ("shopId", "refundId")
    REFERENCES "Refund"("shopId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RefundAllocation_shopId_paymentAllocationId_fkey"
    FOREIGN KEY ("shopId", "paymentAllocationId")
    REFERENCES "PaymentAllocation"("shopId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
