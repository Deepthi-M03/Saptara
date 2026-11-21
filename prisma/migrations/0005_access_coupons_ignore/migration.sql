-- 1. Access level: General user (Jathagam only) or General + Matrimony. Admins always have both.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "matrimonyAccess" BOOLEAN NOT NULL DEFAULT true;
INSERT INTO "AppSetting"(key, value, "updatedAt") VALUES ('access.matrimonyByDefault', 'true', now()) ON CONFLICT (key) DO NOTHING;

-- 2. Free access measured in hours as well as days
ALTER TABLE "PaymentOrder" ADD COLUMN IF NOT EXISTS "grantHours" INTEGER;

-- 3. Personal gift coupons (₹ amount) given by the admin to one user
ALTER TABLE "DiscountCode" ADD COLUMN IF NOT EXISTS "userId" UUID REFERENCES "User"("id") ON DELETE CASCADE;
ALTER TABLE "DiscountCode" ADD COLUMN IF NOT EXISTS "note" VARCHAR(200);
ALTER TABLE "DiscountCode" ADD COLUMN IF NOT EXISTS "createdBy" UUID;
CREATE INDEX IF NOT EXISTS "DiscountCode_userId_idx" ON "DiscountCode"("userId");

-- 4. Matrimony: sub-caste, and "caste no bar" / chosen castes in partner preferences
ALTER TABLE "MatrimonyProfile" ADD COLUMN IF NOT EXISTS "subCaste" VARCHAR(80);
ALTER TABLE "MatrimonyPreference" ADD COLUMN IF NOT EXISTS "casteNoBar" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MatrimonyPreference" ADD COLUMN IF NOT EXISTS "communities" TEXT[] NOT NULL DEFAULT '{}';

-- 5. Profiles a member chose to ignore: hidden from their search and recommendations
CREATE TABLE IF NOT EXISTS "IgnoredProfile" (
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "profileId" UUID NOT NULL REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IgnoredProfile_pkey" PRIMARY KEY ("userId","profileId")
);
