-- E-mail + password and "Sign in with Google" replace phone OTP.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "googleSub" VARCHAR(64);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarUrl" VARCHAR(500);
CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSub_key" ON "User"("googleSub");

-- One-time links sent by e-mail (password reset, e-mail verification). Only a hash of the token is stored.
CREATE TABLE IF NOT EXISTS "AuthToken" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "purpose" VARCHAR(30) NOT NULL CHECK ("purpose" IN ('RESET_PASSWORD','VERIFY_EMAIL')),
  "tokenHash" CHAR(64) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "ip" VARCHAR(64),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "AuthToken_userId_purpose_idx" ON "AuthToken"("userId","purpose","createdAt");

-- Accounts waiting for an SMS code under the old flow become usable.
UPDATE "User" SET status='ACTIVE' WHERE status='PENDING_VERIFICATION' AND "passwordHash" IS NOT NULL AND email IS NOT NULL;
