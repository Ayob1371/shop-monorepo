-- Preserve the denomination entered by the operator for each new journal voucher.
-- Existing NULL rows remain ambiguous and must not be silently reinterpreted.
ALTER TABLE "JournalVoucher" ADD COLUMN "amountUnit" "AmountUnit";
