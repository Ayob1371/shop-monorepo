-- Explicit sales-return documents, independent from payment refund records.
CREATE TABLE "SalesReturn" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "sourceRefundId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "currencyCode" TEXT NOT NULL,
    "amountUnit" "AmountUnit" NOT NULL,
    "totalAmount" DECIMAL(24,4) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "requestedBy" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesReturn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SalesReturnLine" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "salesReturnId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(24,4) NOT NULL,
    "discountAmount" DECIMAL(24,4) NOT NULL,
    "subtotalAmount" DECIMAL(24,4) NOT NULL,
    "taxCode" TEXT,
    "taxRate" DECIMAL(9,6),
    "taxAmount" DECIMAL(24,4) NOT NULL,
    "totalAmount" DECIMAL(24,4) NOT NULL,
    "amountUnit" "AmountUnit" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesReturnLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SalesReturn_shopId_id_key" ON "SalesReturn"("shopId", "id");
CREATE UNIQUE INDEX "OrderItem_orderId_id_key" ON "OrderItem"("orderId", "id");
CREATE UNIQUE INDEX "SalesReturn_shopId_id_orderId_key" ON "SalesReturn"("shopId", "id", "orderId");

CREATE UNIQUE INDEX "SalesReturn_shopId_idempotencyKey_key" ON "SalesReturn"("shopId", "idempotencyKey");
CREATE INDEX "SalesReturn_shopId_orderId_status_idx" ON "SalesReturn"("shopId", "orderId", "status");
CREATE INDEX "SalesReturn_shopId_sourceRefundId_idx" ON "SalesReturn"("shopId", "sourceRefundId");

CREATE UNIQUE INDEX "SalesReturnLine_shopId_id_key" ON "SalesReturnLine"("shopId", "id");
CREATE UNIQUE INDEX "SalesReturnLine_shopId_salesReturnId_orderItemId_key" ON "SalesReturnLine"("shopId", "salesReturnId", "orderItemId");
CREATE INDEX "SalesReturnLine_shopId_orderItemId_idx" ON "SalesReturnLine"("shopId", "orderItemId");

ALTER TABLE "SalesReturn"
ADD CONSTRAINT "SalesReturn_shopId_fkey"
FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SalesReturn"
ADD CONSTRAINT "SalesReturn_shopId_orderId_fkey"
FOREIGN KEY ("shopId", "orderId") REFERENCES "Order"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SalesReturnLine"
ADD CONSTRAINT "SalesReturnLine_shopId_salesReturnId_orderId_fkey"
FOREIGN KEY ("shopId", "salesReturnId", "orderId") REFERENCES "SalesReturn"("shopId", "id", "orderId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SalesReturnLine"
ADD CONSTRAINT "SalesReturnLine_orderId_orderItemId_fkey"
FOREIGN KEY ("orderId", "orderItemId") REFERENCES "OrderItem"("orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
