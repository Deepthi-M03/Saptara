-- 0003: free access (admin, first-time trial, admin grants, 100% coupons).
-- Free fulfilments are recorded as PaymentOrder rows with gateway='free' and amount 0,
-- so history, reports and "charge once" rules keep working unchanged.

ALTER TABLE "PaymentOrder" DROP CONSTRAINT "PaymentOrder_amounts_chk";
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_amounts_chk"
  CHECK ("listPricePaise" > 0 AND "creditPaise" >= 0 AND "amountPaise" <= "listPricePaise" - "creditPaise"
         AND ("amountPaise" > 0 OR ("amountPaise" = 0 AND "gateway" = 'free')));
ALTER TABLE "PaymentOrder" ADD COLUMN "freeReason" VARCHAR(30);   -- ADMIN | TRIAL | GRANT | COUPON
ALTER TABLE "PaymentOrder" ADD COLUMN "grantDays" INTEGER;        -- subscription length for free trials/grants

-- Admin-granted free uses (e.g. "5 free matchings") for one-time products.
CREATE TABLE "FreeCredit" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "productCode" "ProductCode" NOT NULL,
  "remaining" INTEGER NOT NULL CHECK ("remaining" >= 0),
  "expiresAt" TIMESTAMP(3),
  "reason" VARCHAR(200) NOT NULL,
  "grantedBy" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FreeCredit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FreeCredit_userId_product_idx" ON "FreeCredit"("userId","productCode");

ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_percent_chk" CHECK ("percentOff" IS NULL OR "percentOff" BETWEEN 1 AND 100);

-- First-time trial settings (editable in Admin → AI & platform settings).
INSERT INTO "AppSetting"(key, value, "updatedAt") VALUES
  ('trial.DAILY_PREDICTION.freeUses', '1', now()),
  ('trial.MATCH_ANALYSIS.freeUses', '1', now()),
  ('trial.LEGACY_SEARCH.days', '7', now()),
  ('trial.AI_MATRIMONY.days', '7', now())
ON CONFLICT (key) DO NOTHING;
