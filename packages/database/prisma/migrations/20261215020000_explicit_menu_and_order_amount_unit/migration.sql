-- Preserve legacy ambiguity: existing menu prices and orders receive NULL.
-- New menu prices must be explicitly attested as RIAL or TOMAN.
ALTER TABLE "MenuItem"
  ADD COLUMN "priceAmountUnit" "AmountUnit";

ALTER TABLE "Order"
  ADD COLUMN "amountUnit" "AmountUnit";
