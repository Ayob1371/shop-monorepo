-- Reconcile schema objects that were historically added to schema.prisma
-- without corresponding migrations. This migration is additive and safe for
-- existing rows: newly added columns are nullable or have explicit defaults.

CREATE TYPE "RatingTargetType" AS ENUM ('MENU_ITEM', 'ORDER', 'DELIVERY', 'SUPPORT', 'SERVICE');
CREATE TYPE "TicketState" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

ALTER TABLE "MenuItem"
  ADD COLUMN "category" TEXT,
  ADD COLUMN "descEn" TEXT,
  ADD COLUMN "descFa" TEXT,
  ADD COLUMN "imageUrl" TEXT,
  ADD COLUMN "msrp" DECIMAL(65,30),
  ADD COLUMN "nameEn" TEXT,
  ADD COLUMN "prepMinutes" INTEGER,
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "User"
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "mobile" TEXT,
  ADD COLUMN "sections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "sectionsManaged" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "Rating" (
  "id" TEXT NOT NULL,
  "targetType" "RatingTargetType" NOT NULL,
  "targetId" TEXT NOT NULL,
  "stars" INTEGER NOT NULL,
  "comment" TEXT,
  "name" TEXT,
  "phone" TEXT,
  "orderId" TEXT,
  "status" "ReviewStatus" NOT NULL DEFAULT 'APPROVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VipSubscription" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "plan" "CustomerTier" NOT NULL,
  "subscriptionNo" TEXT NOT NULL,
  "pricePaid" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "VipSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Coupon" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "percentOff" INTEGER NOT NULL DEFAULT 10,
  "maxDiscount" DECIMAL(65,30),
  "minOrder" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "vipOnly" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usageLimit" INTEGER NOT NULL DEFAULT 100,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CouponRedemption" (
  "id" TEXT NOT NULL,
  "couponId" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "orderId" TEXT,
  "discount" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContestEntry" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "name" TEXT,
  "weekKey" TEXT NOT NULL,
  "prize" TEXT,
  "won" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContestEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupportTicket" (
  "id" TEXT NOT NULL,
  "name" TEXT,
  "phone" TEXT,
  "subject" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'WEB',
  "orderRef" TEXT,
  "status" "TicketState" NOT NULL DEFAULT 'OPEN',
  "rating" INTEGER,
  "ratingNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TicketReply" (
  "id" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "author" TEXT NOT NULL DEFAULT 'STAFF',
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TicketReply_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LoginAudit" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "userId" TEXT,
  "role" TEXT,
  "ok" BOOLEAN NOT NULL,
  "reason" TEXT,
  "ip" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginAudit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CourtyardSpace" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "nameFa" TEXT NOT NULL,
  "nameEn" TEXT NOT NULL,
  "descFa" TEXT NOT NULL DEFAULT '',
  "descEn" TEXT NOT NULL DEFAULT '',
  "capacity" INTEGER NOT NULL DEFAULT 4,
  "photos" JSONB NOT NULL DEFAULT '[]',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CourtyardSpace_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SiteSetting" (
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "Rating_targetType_targetId_idx" ON "Rating"("targetType", "targetId");
CREATE INDEX "Rating_orderId_idx" ON "Rating"("orderId");
CREATE INDEX "Rating_createdAt_idx" ON "Rating"("createdAt");
CREATE UNIQUE INDEX "VipSubscription_subscriptionNo_key" ON "VipSubscription"("subscriptionNo");
CREATE INDEX "VipSubscription_customerId_idx" ON "VipSubscription"("customerId");
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");
CREATE INDEX "CouponRedemption_couponId_idx" ON "CouponRedemption"("couponId");
CREATE INDEX "CouponRedemption_phone_idx" ON "CouponRedemption"("phone");
CREATE INDEX "ContestEntry_weekKey_idx" ON "ContestEntry"("weekKey");
CREATE UNIQUE INDEX "ContestEntry_phone_weekKey_key" ON "ContestEntry"("phone", "weekKey");
CREATE INDEX "SupportTicket_phone_idx" ON "SupportTicket"("phone");
CREATE INDEX "SupportTicket_status_idx" ON "SupportTicket"("status");
CREATE INDEX "TicketReply_ticketId_idx" ON "TicketReply"("ticketId");
CREATE INDEX "LoginAudit_email_idx" ON "LoginAudit"("email");
CREATE INDEX "LoginAudit_createdAt_idx" ON "LoginAudit"("createdAt");
CREATE UNIQUE INDEX "User_mobile_key" ON "User"("mobile");
CREATE INDEX "User_mobile_idx" ON "User"("mobile");

ALTER TABLE "VipSubscription"
  ADD CONSTRAINT "VipSubscription_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CouponRedemption"
  ADD CONSTRAINT "CouponRedemption_couponId_fkey"
  FOREIGN KEY ("couponId") REFERENCES "Coupon"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TicketReply"
  ADD CONSTRAINT "TicketReply_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
