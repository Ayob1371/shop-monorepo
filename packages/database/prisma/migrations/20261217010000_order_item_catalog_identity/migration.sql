-- Preserve the exact restaurant menu/variant identity selected for each sold line.
-- Legacy and non-restaurant lines remain NULL and are not eligible for automatic stock deduction.
ALTER TABLE "OrderItem"
  ADD COLUMN "menuItemId" TEXT,
  ADD COLUMN "productVariantId" TEXT;

CREATE INDEX "OrderItem_menuItemId_idx" ON "OrderItem"("menuItemId");
CREATE INDEX "OrderItem_productVariantId_idx" ON "OrderItem"("productVariantId");

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_menuItemId_fkey"
    FOREIGN KEY ("menuItemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderItem_productVariantId_fkey"
    FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
