-- Accounting foundation: additive phase A.
-- This migration does not backfill or reinterpret legacy monetary amounts.

ALTER TYPE "VoucherStatus" ADD VALUE 'PENDING_APPROVAL' AFTER 'DRAFT';
ALTER TYPE "VoucherStatus" ADD VALUE 'APPROVED' AFTER 'PENDING_APPROVAL';

CREATE TYPE "AccountingPeriodStatus" AS ENUM ('OPEN', 'CLOSING', 'CLOSED');

ALTER TABLE "ChartOfAccount"
  ADD COLUMN "allowPosting" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "ChartOfAccount_shopId_id_key"
  ON "ChartOfAccount"("shopId", "id");

ALTER TABLE "JournalVoucher"
  ADD COLUMN "fiscalPeriodId" TEXT,
  ADD COLUMN "seriesCode" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "sequenceNumber" INTEGER,
  ADD COLUMN "voucherType" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "sourceType" TEXT,
  ADD COLUMN "sourceId" TEXT,
  ADD COLUMN "sourceEventId" TEXT,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "createdBy" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "approvedBy" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "postedBy" TEXT,
  ADD COLUMN "postedAt" TIMESTAMP(3),
  ADD COLUMN "reversalOfId" TEXT,
  ADD COLUMN "reversalReason" TEXT;

CREATE UNIQUE INDEX "JournalVoucher_shopId_id_key"
  ON "JournalVoucher"("shopId", "id");

CREATE UNIQUE INDEX "JournalVoucher_shopId_idempotencyKey_key"
  ON "JournalVoucher"("shopId", "idempotencyKey");

CREATE UNIQUE INDEX "JournalVoucher_shopId_fiscalPeriodId_seriesCode_sequenceNumber_key"
  ON "JournalVoucher"("shopId", "fiscalPeriodId", "seriesCode", "sequenceNumber");

CREATE UNIQUE INDEX "JournalVoucher_reversalOfId_key"
  ON "JournalVoucher"("reversalOfId");

CREATE INDEX "JournalVoucher_shopId_fiscalPeriodId_status_idx"
  ON "JournalVoucher"("shopId", "fiscalPeriodId", "status");

CREATE TABLE "ShopAccountingSettings" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "baseCurrencyCode" TEXT NOT NULL DEFAULT 'IRR',
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Tehran',
  "calendarType" TEXT NOT NULL DEFAULT 'JALALI',
  "roundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
  "fiscalYearStartMonth" INTEGER NOT NULL DEFAULT 1,
  "fiscalYearStartDay" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShopAccountingSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Branch" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "isDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Branch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Branch_code_not_empty_check" CHECK (length(trim("code")) > 0)
);

CREATE TABLE "FiscalYear" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startsOn" DATE NOT NULL,
  "endsOn" DATE NOT NULL,
  "status" "AccountingPeriodStatus" NOT NULL DEFAULT 'OPEN',
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "closedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FiscalYear_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FiscalYear_date_range_check" CHECK ("startsOn" < "endsOn")
);

CREATE TABLE "FiscalPeriod" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "fiscalYearId" TEXT NOT NULL,
  "periodNo" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "startsOn" DATE NOT NULL,
  "endsOn" DATE NOT NULL,
  "status" "AccountingPeriodStatus" NOT NULL DEFAULT 'OPEN',
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "closedBy" TEXT,
  "reopenedAt" TIMESTAMP(3),
  "reopenedBy" TEXT,
  "reopenReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FiscalPeriod_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FiscalPeriod_date_range_check" CHECK ("startsOn" < "endsOn"),
  CONSTRAINT "FiscalPeriod_periodNo_check" CHECK ("periodNo" > 0)
);

CREATE TABLE "VoucherSequence" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "fiscalPeriodId" TEXT NOT NULL,
  "seriesCode" TEXT NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VoucherSequence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VoucherSequence_lastNumber_check" CHECK ("lastNumber" >= 0),
  CONSTRAINT "VoucherSequence_seriesCode_check" CHECK (length(trim("seriesCode")) > 0)
);

CREATE UNIQUE INDEX "ShopAccountingSettings_shopId_key"
  ON "ShopAccountingSettings"("shopId");

CREATE UNIQUE INDEX "Branch_shopId_code_key"
  ON "Branch"("shopId", "code");
CREATE UNIQUE INDEX "Branch_shopId_id_key"
  ON "Branch"("shopId", "id");
CREATE INDEX "Branch_shopId_isActive_idx"
  ON "Branch"("shopId", "isActive");

CREATE UNIQUE INDEX "FiscalYear_shopId_code_key"
  ON "FiscalYear"("shopId", "code");
CREATE UNIQUE INDEX "FiscalYear_shopId_id_key"
  ON "FiscalYear"("shopId", "id");
CREATE INDEX "FiscalYear_shopId_startsOn_endsOn_idx"
  ON "FiscalYear"("shopId", "startsOn", "endsOn");

CREATE UNIQUE INDEX "FiscalPeriod_shopId_fiscalYearId_periodNo_key"
  ON "FiscalPeriod"("shopId", "fiscalYearId", "periodNo");
CREATE UNIQUE INDEX "FiscalPeriod_shopId_id_key"
  ON "FiscalPeriod"("shopId", "id");
CREATE INDEX "FiscalPeriod_shopId_startsOn_endsOn_status_idx"
  ON "FiscalPeriod"("shopId", "startsOn", "endsOn", "status");

CREATE UNIQUE INDEX "VoucherSequence_shopId_fiscalPeriodId_seriesCode_key"
  ON "VoucherSequence"("shopId", "fiscalPeriodId", "seriesCode");
CREATE UNIQUE INDEX "VoucherSequence_shopId_id_key"
  ON "VoucherSequence"("shopId", "id");

ALTER TABLE "ShopAccountingSettings"
  ADD CONSTRAINT "ShopAccountingSettings_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Branch"
  ADD CONSTRAINT "Branch_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FiscalYear"
  ADD CONSTRAINT "FiscalYear_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FiscalPeriod"
  ADD CONSTRAINT "FiscalPeriod_shopId_fiscalYearId_fkey"
  FOREIGN KEY ("shopId", "fiscalYearId") REFERENCES "FiscalYear"("shopId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VoucherSequence"
  ADD CONSTRAINT "VoucherSequence_shopId_fiscalPeriodId_fkey"
  FOREIGN KEY ("shopId", "fiscalPeriodId") REFERENCES "FiscalPeriod"("shopId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "JournalVoucher"
  ADD CONSTRAINT "JournalVoucher_fiscalPeriodId_fkey"
  FOREIGN KEY ("fiscalPeriodId") REFERENCES "FiscalPeriod"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "JournalVoucher"
  ADD CONSTRAINT "JournalVoucher_reversalOfId_fkey"
  FOREIGN KEY ("reversalOfId") REFERENCES "JournalVoucher"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Date ranges are half-open: startsOn inclusive, endsOn exclusive.
-- This allows adjacent years/periods without overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "FiscalYear"
  ADD CONSTRAINT "FiscalYear_no_overlap_excl"
  EXCLUDE USING gist (
    "shopId" WITH =,
    daterange("startsOn", "endsOn", '[)') WITH &&
  );

ALTER TABLE "FiscalPeriod"
  ADD CONSTRAINT "FiscalPeriod_no_overlap_excl"
  EXCLUDE USING gist (
    "shopId" WITH =,
    daterange("startsOn", "endsOn", '[)') WITH &&
  );

ALTER TABLE "JournalVoucher"
  ADD CONSTRAINT "JournalVoucher_sequenceNumber_check"
  CHECK ("sequenceNumber" IS NULL OR "sequenceNumber" > 0);

ALTER TABLE "ShopAccountingSettings"
  ADD CONSTRAINT "ShopAccountingSettings_fiscalYearStartMonth_check"
  CHECK ("fiscalYearStartMonth" BETWEEN 1 AND 12),
  ADD CONSTRAINT "ShopAccountingSettings_fiscalYearStartDay_check"
  CHECK ("fiscalYearStartDay" BETWEEN 1 AND 31);
