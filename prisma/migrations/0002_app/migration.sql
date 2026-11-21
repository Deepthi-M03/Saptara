-- 0002: database-side defaults (so raw SQL and Prisma both work), plus tables for
-- member messaging, contact form and web-push subscriptions.

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='id' AND data_type='uuid' LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN "id" SET DEFAULT gen_random_uuid()', t);
  END LOOP;
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='updatedAt' LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP', t);
  END LOOP;
END $$;

-- Messages between two members whose interest was ACCEPTED (contact details stay private).
CREATE TABLE "MemberMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "interestId" UUID NOT NULL REFERENCES "ProfileInterest"("id") ON DELETE CASCADE,
  "senderProfileId" UUID NOT NULL REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE,
  "body" VARCHAR(2000) NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MemberMessage_interestId_createdAt_idx" ON "MemberMessage"("interestId","createdAt");

CREATE TABLE "ContactMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254),
  "mobile" VARCHAR(16),
  "subject" VARCHAR(160) NOT NULL,
  "body" VARCHAR(4000) NOT NULL,
  "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
  "ip" VARCHAR(45),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContactMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContactMessage_contact_chk" CHECK ("email" IS NOT NULL OR "mobile" IS NOT NULL)
);

-- Daily profile-view counter (anti-scraping cap).
CREATE TABLE "ProfileView" (
  "viewerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "profileId" UUID NOT NULL REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE,
  "day" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileView_pkey" PRIMARY KEY ("viewerId","profileId","day")
);
CREATE INDEX "ProfileView_viewerId_day_idx" ON "ProfileView"("viewerId","day");

-- Web Push subscriptions (PWA). PushToken stays for native Expo tokens.
CREATE TABLE "WebPushSubscription" (
  "endpoint" VARCHAR(600) NOT NULL,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "p256dh" VARCHAR(200) NOT NULL,
  "auth" VARCHAR(60) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebPushSubscription_pkey" PRIMARY KEY ("endpoint")
);
CREATE INDEX "WebPushSubscription_userId_idx" ON "WebPushSubscription"("userId");

-- Reminder bookkeeping so expiry reminders are sent once.
ALTER TABLE "UserSubscription" ADD COLUMN "remindedAt" TIMESTAMP(3);
-- A refund can be requested against an order once at a time.
CREATE UNIQUE INDEX "Refund_one_pending_per_txn" ON "Refund"("transactionId") WHERE "status" = 'PENDING';
-- Search support.
CREATE INDEX "MatrimonyProfile_status_gender_marital_idx" ON "MatrimonyProfile"("status","gender","maritalStatus");
CREATE INDEX "User_fullName_lower_idx" ON "User"(lower("fullName"));
