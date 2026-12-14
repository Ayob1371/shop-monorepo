-- Payments and treasury foundation. All monetary values are stored as exact NUMERIC.
-- No legacy Order.paymentStatus values are converted into fabricated Payment rows.

ALTER TYPE "Permission" ADD VALUE 'PAYMENTS_READ';
ALTER TYPE "Permission" ADD VALUE 'PAYMENTS_CREATE';
ALTER TYPE "Permission" ADD VALUE 'PAYMENTS_REFUND';

CREATE TYPE "PaymentDirection" AS ENUM ('INBOUND', 'OUTBOUND');
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'POS_CARD', 'GATEWAY', 'BANK_TRANSFER', 'WALLET', 'ON_ACCOUNT', 'OTHER');
CREATE TYPE "PaymentRecordStatus" AS ENUM ('PENDING', 'CAPTURED', 'FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED');
CREATE TYPE "PaymentAttemptStatus" AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED', 'CANCELLED');
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'PENDING', 'COMPLETED', 'FAILED', 'CANCELLED');
CREATE TYPE "FinancialAccountKind" AS ENUM ('CASH', 'BANK', 'GATEWAY_CLEARING', 'WALLET', 'OTHER');
CREATE TYPE "SettlementStatus" AS ENUM ('IMPORTED', 'MATCHED', 'POSTED', 'DISPUTED');
CREATE TYPE "TreasuryMovementType" AS ENUM ('RECEIVE', 'PAY', 'TRANSFER', 'ADJUST_IN', 'ADJUST_OUT');
CREATE TYPE "TreasuryMovementStatus" AS ENUM ('DRAFT', 'POSTED', 'REVERSED');

CREATE TABLE "FinancialAccount" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "FinancialAccountKind" NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "chartOfAccountId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "isDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinancialAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialAccount_code_check" CHECK (length(trim("code")) > 0),
  CONSTRAINT "FinancialAccount_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$')
);

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "direction" "PaymentDirection" NOT NULL DEFAULT 'INBOUND',
  "method" "PaymentMethod" NOT NULL,
  "status" "PaymentRecordStatus" NOT NULL DEFAULT 'PENDING',
  "amount" DECIMAL(24,4) NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "financialAccountId" TEXT,
  "provider" TEXT,
  "externalReference" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "description" TEXT,
  "createdBy" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "capturedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Payment_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "Payment_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "Payment_idempotency_check" CHECK (length(trim("idempotencyKey")) > 0)
);

CREATE TABLE "PaymentAttempt" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "attemptNo" INTEGER NOT NULL,
  "provider" TEXT NOT NULL,
  "status" "PaymentAttemptStatus" NOT NULL DEFAULT 'STARTED',
  "providerRequestId" TEXT,
  "providerReference" TEXT,
  "responseCode" TEXT,
  "responseMetadata" JSONB,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentAttempt_attemptNo_check" CHECK ("attemptNo" > 0)
);

CREATE TABLE "PaymentAllocation" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "allocatedAmount" DECIMAL(24,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentAllocation_amount_check" CHECK ("allocatedAmount" > 0)
);

CREATE TABLE "Refund" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "amount" DECIMAL(24,4) NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
  "reason" TEXT NOT NULL,
  "providerReference" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "requestedBy" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Refund_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Refund_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "Refund_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "Refund_reason_check" CHECK (length(trim("reason")) > 0),
  CONSTRAINT "Refund_idempotency_check" CHECK (length(trim("idempotencyKey")) > 0)
);

CREATE TABLE "Settlement" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "externalSettlementId" TEXT NOT NULL,
  "financialAccountId" TEXT,
  "grossAmount" DECIMAL(24,4) NOT NULL,
  "feeAmount" DECIMAL(24,4) NOT NULL,
  "netAmount" DECIMAL(24,4) NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "status" "SettlementStatus" NOT NULL DEFAULT 'IMPORTED',
  "settledAt" TIMESTAMP(3),
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Settlement_amounts_check" CHECK (
    "grossAmount" >= 0 AND "feeAmount" >= 0 AND
    "netAmount" >= 0 AND "grossAmount" = "feeAmount" + "netAmount"
  ),
  CONSTRAINT "Settlement_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "Settlement_external_id_check" CHECK (length(trim("externalSettlementId")) > 0)
);

CREATE TABLE "SettlementLine" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "settlementId" TEXT NOT NULL,
  "paymentId" TEXT,
  "refundId" TEXT,
  "grossAmount" DECIMAL(24,4) NOT NULL,
  "feeAmount" DECIMAL(24,4) NOT NULL,
  "netAmount" DECIMAL(24,4) NOT NULL,
  "reference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SettlementLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SettlementLine_one_source_check" CHECK (num_nonnulls("paymentId", "refundId") = 1),
  CONSTRAINT "SettlementLine_amounts_check" CHECK (
    "grossAmount" >= 0 AND "feeAmount" >= 0 AND
    "netAmount" >= 0 AND "grossAmount" = "feeAmount" + "netAmount"
  )
);

CREATE TABLE "TreasuryMovement" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "movementType" "TreasuryMovementType" NOT NULL,
  "fromFinancialAccountId" TEXT,
  "toFinancialAccountId" TEXT,
  "amount" DECIMAL(24,4) NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "referenceType" TEXT,
  "referenceId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "status" "TreasuryMovementStatus" NOT NULL DEFAULT 'POSTED',
  "reason" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TreasuryMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TreasuryMovement_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "TreasuryMovement_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "TreasuryMovement_idempotency_check" CHECK (length(trim("idempotencyKey")) > 0),
  CONSTRAINT "TreasuryMovement_shape_check" CHECK (
    ("movementType" = 'RECEIVE' AND "fromFinancialAccountId" IS NULL AND "toFinancialAccountId" IS NOT NULL) OR
    ("movementType" = 'PAY' AND "fromFinancialAccountId" IS NOT NULL AND "toFinancialAccountId" IS NULL) OR
    ("movementType" = 'TRANSFER' AND "fromFinancialAccountId" IS NOT NULL AND "toFinancialAccountId" IS NOT NULL AND "fromFinancialAccountId" <> "toFinancialAccountId") OR
    ("movementType" = 'ADJUST_IN' AND "fromFinancialAccountId" IS NULL AND "toFinancialAccountId" IS NOT NULL) OR
    ("movementType" = 'ADJUST_OUT' AND "fromFinancialAccountId" IS NOT NULL AND "toFinancialAccountId" IS NULL)
  )
);

CREATE UNIQUE INDEX "FinancialAccount_shopId_code_key" ON "FinancialAccount"("shopId", "code");
CREATE UNIQUE INDEX "FinancialAccount_shopId_id_key" ON "FinancialAccount"("shopId", "id");
CREATE INDEX "FinancialAccount_shopId_kind_isActive_idx" ON "FinancialAccount"("shopId", "kind", "isActive");

CREATE UNIQUE INDEX "Payment_shopId_id_key" ON "Payment"("shopId", "id");
CREATE UNIQUE INDEX "Payment_shopId_idempotencyKey_key" ON "Payment"("shopId", "idempotencyKey");
CREATE INDEX "Payment_shopId_status_occurredAt_idx" ON "Payment"("shopId", "status", "occurredAt");
CREATE INDEX "Payment_shopId_method_occurredAt_idx" ON "Payment"("shopId", "method", "occurredAt");
CREATE UNIQUE INDEX "Payment_shopId_provider_externalReference_key"
  ON "Payment"("shopId", "provider", "externalReference")
  WHERE "provider" IS NOT NULL AND "externalReference" IS NOT NULL;

CREATE UNIQUE INDEX "PaymentAttempt_shopId_id_key" ON "PaymentAttempt"("shopId", "id");
CREATE UNIQUE INDEX "PaymentAttempt_shopId_paymentId_attemptNo_key" ON "PaymentAttempt"("shopId", "paymentId", "attemptNo");
CREATE INDEX "PaymentAttempt_shopId_status_startedAt_idx" ON "PaymentAttempt"("shopId", "status", "startedAt");
CREATE UNIQUE INDEX "PaymentAttempt_provider_providerReference_key"
  ON "PaymentAttempt"("provider", "providerReference")
  WHERE "providerReference" IS NOT NULL;

CREATE UNIQUE INDEX "PaymentAllocation_shopId_id_key" ON "PaymentAllocation"("shopId", "id");
CREATE UNIQUE INDEX "PaymentAllocation_shopId_paymentId_orderId_key" ON "PaymentAllocation"("shopId", "paymentId", "orderId");
CREATE INDEX "PaymentAllocation_shopId_orderId_idx" ON "PaymentAllocation"("shopId", "orderId");

CREATE UNIQUE INDEX "Refund_shopId_id_key" ON "Refund"("shopId", "id");
CREATE UNIQUE INDEX "Refund_shopId_idempotencyKey_key" ON "Refund"("shopId", "idempotencyKey");
CREATE INDEX "Refund_shopId_paymentId_status_idx" ON "Refund"("shopId", "paymentId", "status");
CREATE UNIQUE INDEX "Refund_providerReference_key"
  ON "Refund"("providerReference")
  WHERE "providerReference" IS NOT NULL;

CREATE UNIQUE INDEX "Settlement_shopId_id_key" ON "Settlement"("shopId", "id");
CREATE UNIQUE INDEX "Settlement_shopId_provider_externalSettlementId_key" ON "Settlement"("shopId", "provider", "externalSettlementId");
CREATE INDEX "Settlement_shopId_status_importedAt_idx" ON "Settlement"("shopId", "status", "importedAt");

CREATE UNIQUE INDEX "SettlementLine_shopId_id_key" ON "SettlementLine"("shopId", "id");
CREATE INDEX "SettlementLine_shopId_settlementId_idx" ON "SettlementLine"("shopId", "settlementId");
CREATE INDEX "SettlementLine_shopId_paymentId_idx" ON "SettlementLine"("shopId", "paymentId");
CREATE INDEX "SettlementLine_shopId_refundId_idx" ON "SettlementLine"("shopId", "refundId");

CREATE UNIQUE INDEX "TreasuryMovement_shopId_id_key" ON "TreasuryMovement"("shopId", "id");
CREATE UNIQUE INDEX "TreasuryMovement_shopId_idempotencyKey_key" ON "TreasuryMovement"("shopId", "idempotencyKey");
CREATE INDEX "TreasuryMovement_shopId_occurredAt_idx" ON "TreasuryMovement"("shopId", "occurredAt");
CREATE INDEX "TreasuryMovement_shopId_fromFinancialAccountId_occurredAt_idx" ON "TreasuryMovement"("shopId", "fromFinancialAccountId", "occurredAt");
CREATE INDEX "TreasuryMovement_shopId_toFinancialAccountId_occurredAt_idx" ON "TreasuryMovement"("shopId", "toFinancialAccountId", "occurredAt");

ALTER TABLE "FinancialAccount"
  ADD CONSTRAINT "FinancialAccount_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "FinancialAccount_chartOfAccountId_fkey"
  FOREIGN KEY ("chartOfAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Payment_financialAccountId_fkey"
  FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentAttempt"
  ADD CONSTRAINT "PaymentAttempt_shopId_paymentId_fkey"
  FOREIGN KEY ("shopId", "paymentId") REFERENCES "Payment"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "PaymentAllocation_shopId_paymentId_fkey"
  FOREIGN KEY ("shopId", "paymentId") REFERENCES "Payment"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "PaymentAllocation_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Refund"
  ADD CONSTRAINT "Refund_shopId_paymentId_fkey"
  FOREIGN KEY ("shopId", "paymentId") REFERENCES "Payment"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Settlement"
  ADD CONSTRAINT "Settlement_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Settlement_financialAccountId_fkey"
  FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SettlementLine"
  ADD CONSTRAINT "SettlementLine_settlementId_fkey"
  FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SettlementLine_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SettlementLine_refundId_fkey"
  FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TreasuryMovement"
  ADD CONSTRAINT "TreasuryMovement_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "TreasuryMovement_fromFinancialAccountId_fkey"
  FOREIGN KEY ("fromFinancialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "TreasuryMovement_toFinancialAccountId_fkey"
  FOREIGN KEY ("toFinancialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additional database-level tenant guarantees for relations whose Prisma relation is represented by a simple id.
ALTER TABLE "FinancialAccount"
  ADD CONSTRAINT "FinancialAccount_shopId_chartOfAccountId_fkey"
  FOREIGN KEY ("shopId", "chartOfAccountId") REFERENCES "ChartOfAccount"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_shopId_financialAccountId_fkey"
  FOREIGN KEY ("shopId", "financialAccountId") REFERENCES "FinancialAccount"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "PaymentAllocation_shopId_orderId_fkey"
  FOREIGN KEY ("shopId", "orderId") REFERENCES "Order"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Settlement"
  ADD CONSTRAINT "Settlement_shopId_financialAccountId_fkey"
  FOREIGN KEY ("shopId", "financialAccountId") REFERENCES "FinancialAccount"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SettlementLine"
  ADD CONSTRAINT "SettlementLine_shopId_settlementId_fkey"
  FOREIGN KEY ("shopId", "settlementId") REFERENCES "Settlement"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SettlementLine_shopId_paymentId_fkey"
  FOREIGN KEY ("shopId", "paymentId") REFERENCES "Payment"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SettlementLine_shopId_refundId_fkey"
  FOREIGN KEY ("shopId", "refundId") REFERENCES "Refund"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TreasuryMovement"
  ADD CONSTRAINT "TreasuryMovement_shopId_fromFinancialAccountId_fkey"
  FOREIGN KEY ("shopId", "fromFinancialAccountId") REFERENCES "FinancialAccount"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "TreasuryMovement_shopId_toFinancialAccountId_fkey"
  FOREIGN KEY ("shopId", "toFinancialAccountId") REFERENCES "FinancialAccount"("shopId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Composite constraints prevent cross-tenant references even if application validation regresses.
CREATE UNIQUE INDEX "Order_shopId_id_key" ON "Order"("shopId", "id");

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "PaymentAllocation_shopId_orderId_fkey"
  FOREIGN KEY ("shopId", "orderId") REFERENCES "Order"("shopId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
