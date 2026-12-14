-- Existing shifts remain NULL because their historical amount unit is not reliable.
ALTER TABLE "Shift"
  ADD COLUMN "amountUnit" "AmountUnit";
