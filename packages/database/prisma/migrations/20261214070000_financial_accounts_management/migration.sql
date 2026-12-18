-- Financial account management permissions and one active default per kind/currency.
ALTER TYPE "Permission" ADD VALUE 'FINANCIAL_ACCOUNTS_READ';
ALTER TYPE "Permission" ADD VALUE 'FINANCIAL_ACCOUNTS_MANAGE';

CREATE UNIQUE INDEX "FinancialAccount_one_active_default_per_kind_currency"
ON "FinancialAccount" ("shopId", "kind", "currencyCode")
WHERE "isActive" = TRUE AND "isDefault" = TRUE;
