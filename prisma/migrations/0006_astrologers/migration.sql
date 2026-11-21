-- Staff role for astrologers, and the consultation product.
-- (New enum values can't be used in the same transaction they are added in; the plan row is in 0007.)
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ASTROLOGER';
ALTER TYPE "ProductCode" ADD VALUE IF NOT EXISTS 'CONSULTATION';

-- Astrologers: apply from their account, approved by an admin, shown to members ranked by feedback
CREATE TABLE "Astrologer" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "displayName" VARCHAR(80) NOT NULL,
  "bio" VARCHAR(1500) NOT NULL,
  "languages" TEXT[] NOT NULL DEFAULT '{}',
  "specialties" TEXT[] NOT NULL DEFAULT '{}',
  "experienceYears" SMALLINT NOT NULL CHECK ("experienceYears" BETWEEN 0 AND 80),
  "feePaise" INTEGER NOT NULL CHECK ("feePaise" BETWEEN 5000 AND 1000000),
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED','SUSPENDED')),
  "reviewNote" VARCHAR(300),
  "reviewedBy" UUID, "reviewedAt" TIMESTAMP(3),
  "ratingSum" INTEGER NOT NULL DEFAULT 0, "ratingCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Astrologer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Astrologer_userId_key" ON "Astrologer"("userId");

-- A paid question to one astrologer. The astrologer never sees the member's name, only an alias.
CREATE TABLE "Consultation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "astrologerId" UUID NOT NULL REFERENCES "Astrologer"("id"),
  "memberAlias" VARCHAR(20) NOT NULL,
  "topic" VARCHAR(40) NOT NULL,
  "shareBirth" BOOLEAN NOT NULL DEFAULT true,
  "status" VARCHAR(20) NOT NULL DEFAULT 'AWAITING_PAYMENT' CHECK ("status" IN ('AWAITING_PAYMENT','OPEN','ANSWERED','CLOSED','CANCELLED','REFUNDED')),
  "astrologerFeePaise" INTEGER NOT NULL, "platformFeePaise" INTEGER NOT NULL,
  "orderId" UUID,
  "rating" SMALLINT CHECK ("rating" BETWEEN 1 AND 5), "feedback" VARCHAR(1000), "feedbackAt" TIMESTAMP(3),
  "payoutId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3), "closedAt" TIMESTAMP(3),
  CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Consultation_userId_idx" ON "Consultation"("userId", "createdAt");
CREATE INDEX "Consultation_astrologerId_idx" ON "Consultation"("astrologerId", "status");

-- Every message (written or voice, both directions) is checked by the support team before the other side sees it.
CREATE TABLE "ConsultationMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "consultationId" UUID NOT NULL REFERENCES "Consultation"("id") ON DELETE CASCADE,
  "sender" VARCHAR(12) NOT NULL CHECK ("sender" IN ('MEMBER','ASTROLOGER')),
  "body" VARCHAR(4000),
  "audioKey" VARCHAR(200), "audioMime" VARCHAR(40), "audioSeconds" SMALLINT,
  "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED')),
  "reviewedBy" UUID, "reviewedAt" TIMESTAMP(3), "rejectReason" VARCHAR(300),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsultationMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsultationMessage_content_chk" CHECK ("body" IS NOT NULL OR "audioKey" IS NOT NULL)
);
CREATE INDEX "ConsultationMessage_consultation_idx" ON "ConsultationMessage"("consultationId", "createdAt");
CREATE INDEX "ConsultationMessage_pending_idx" ON "ConsultationMessage"("status") WHERE "status"='PENDING';

-- Money owed to astrologers, settled by Finance outside the site (bank transfer) and recorded here.
CREATE TABLE "AstrologerPayout" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "astrologerId" UUID NOT NULL REFERENCES "Astrologer"("id"),
  "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" > 0),
  "consultations" INTEGER NOT NULL,
  "reference" VARCHAR(120) NOT NULL,
  "createdBy" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AstrologerPayout_pkey" PRIMARY KEY ("id")
);

-- 10-porutham check bought from a matrimony profile (₹10): remembers which profile it was for
ALTER TABLE "HoroscopeAnalysis" ADD COLUMN IF NOT EXISTS "profileId" UUID REFERENCES "MatrimonyProfile"("id") ON DELETE SET NULL;
ALTER TABLE "HoroscopeAnalysis" ADD COLUMN IF NOT EXISTS "partnerRole" VARCHAR(5) CHECK ("partnerRole" IN ('bride','groom'));
CREATE INDEX IF NOT EXISTS "HoroscopeAnalysis_profile_idx" ON "HoroscopeAnalysis"("userId","profileId") WHERE "profileId" IS NOT NULL;
