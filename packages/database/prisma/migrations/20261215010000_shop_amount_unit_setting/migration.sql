-- Shop-wide operational amount unit. NULL is intentional until an authorized
-- user explicitly chooses RIAL or TOMAN; do not infer it from legacy UI labels.
CREATE TYPE "AmountUnit" AS ENUM ('RIAL', 'TOMAN');

ALTER TABLE "ShopAccountingSettings"
  ADD COLUMN "defaultAmountUnit" "AmountUnit";
