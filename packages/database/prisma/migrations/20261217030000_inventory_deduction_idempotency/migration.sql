-- One durable idempotency record per sold order line.
-- This table is written in the same transaction as stock decrements and movement logs.
CREATE TABLE "InventoryDeduction" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryDeduction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryDeduction_orderItemId_key"
    ON "InventoryDeduction"("orderItemId");

CREATE INDEX "InventoryDeduction_shopId_orderId_idx"
    ON "InventoryDeduction"("shopId", "orderId");

ALTER TABLE "InventoryDeduction"
    ADD CONSTRAINT "InventoryDeduction_orderItemId_fkey"
    FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
