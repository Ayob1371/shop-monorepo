-- Explicit order currency marker. NULL is intentional for legacy records
-- until their stored amount unit is audited; do not backfill from defaults.
ALTER TABLE "Order" ADD COLUMN "currencyCode" TEXT;
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_currencyCode_check"
  CHECK ("currencyCode" IS NULL OR "currencyCode" ~ '^[A-Z]{3}$');
