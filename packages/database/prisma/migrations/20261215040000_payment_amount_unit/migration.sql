-- Explicitly retain the Rial/Toman denomination used by payment-related records.
-- NULL intentionally preserves historical rows whose unit cannot be established.
ALTER TABLE "Payment" ADD COLUMN "amountUnit" "AmountUnit";
ALTER TABLE "PaymentAllocation" ADD COLUMN "amountUnit" "AmountUnit";
ALTER TABLE "Refund" ADD COLUMN "amountUnit" "AmountUnit";
ALTER TABLE "TreasuryMovement" ADD COLUMN "amountUnit" "AmountUnit";
