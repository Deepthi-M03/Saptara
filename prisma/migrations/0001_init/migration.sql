-- Saptara initial schema. Mirrors prisma/schema.prisma, plus the SQL-only safety
-- constraints at the bottom (partial unique indexes, CHECKs, append-only audit log).

-- ───────── enums ─────────
CREATE TYPE "Role" AS ENUM ('USER','SUPPORT','MODERATOR','FINANCE','ADMIN');
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION','ACTIVE','SUSPENDED','DELETION_REQUESTED','DELETED');
CREATE TYPE "Gender" AS ENUM ('FEMALE','MALE','OTHER');
CREATE TYPE "Language" AS ENUM ('en','ta','ml');
CREATE TYPE "OtpPurpose" AS ENUM ('REGISTER','LOGIN','RESET_PASSWORD','CHANGE_MOBILE','DELETE_ACCOUNT');
CREATE TYPE "OtpChannel" AS ENUM ('SMS','EMAIL');
CREATE TYPE "MatchingTradition" AS ENUM ('TAMIL','KERALA');
CREATE TYPE "AnalysisStatus" AS ENUM ('INVALID_INPUT','AWAITING_PAYMENT','PAID');
CREATE TYPE "ProductCode" AS ENUM ('DAILY_PREDICTION','MATCH_ANALYSIS','LEGACY_SEARCH','AI_MATRIMONY');
CREATE TYPE "BillingType" AS ENUM ('ONE_TIME','MONTHLY');
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE','EXPIRED','CANCELLED','UPGRADED');
CREATE TYPE "OrderStatus" AS ENUM ('CREATED','ATTEMPTED','PAID','FAILED','EXPIRED','REFUNDED','PARTIALLY_REFUNDED');
CREATE TYPE "TransactionStatus" AS ENUM ('CREATED','AUTHORIZED','CAPTURED','FAILED','REFUNDED');
CREATE TYPE "RefundStatus" AS ENUM ('PENDING','PROCESSED','FAILED');
CREATE TYPE "ProfileStatus" AS ENUM ('DRAFT','PENDING_REVIEW','APPROVED','REJECTED','SUSPENDED');
CREATE TYPE "Visibility" AS ENUM ('EVERYONE_SIGNED_IN','SUBSCRIBERS','ACCEPTED_INTERESTS','ONLY_ME');
CREATE TYPE "MaritalStatus" AS ENUM ('NEVER_MARRIED','DIVORCED','WIDOWED','AWAITING_DIVORCE','ANNULLED');
CREATE TYPE "InterestStatus" AS ENUM ('PENDING','ACCEPTED','DECLINED','WITHDRAWN');
CREATE TYPE "ListKind" AS ENUM ('SHORTLIST','FAVOURITE');
CREATE TYPE "ReportStatus" AS ENUM ('OPEN','UNDER_REVIEW','ACTION_TAKEN','DISMISSED');
CREATE TYPE "TicketStatus" AS ENUM ('OPEN','WAITING_ON_USER','RESOLVED','CLOSED');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP','EMAIL','SMS','PUSH');
CREATE TYPE "ConsentPurpose" AS ENUM ('TERMS_AND_PRIVACY','ASTROLOGY_PROCESSING','MATRIMONY_PROFILE_VISIBILITY','SENSITIVE_FIELDS_DISPLAY','AI_ANALYSIS','MARKETING');

-- ───────── identity ─────────
CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "fullName" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254),
  "emailVerifiedAt" TIMESTAMP(3),
  "mobile" VARCHAR(16),
  "mobileVerifiedAt" TIMESTAMP(3),
  "passwordHash" TEXT,
  "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
  "preferredLanguage" "Language" NOT NULL DEFAULT 'en',
  "totpSecretEnc" TEXT,
  "lastLoginAt" TIMESTAMP(3),
  "deletionRequestedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_mobile_key" ON "User"("mobile");
CREATE INDEX "User_status_createdAt_idx" ON "User"("status","createdAt");

CREATE TABLE "UserRole" (
  "userId" UUID NOT NULL,
  "role" "Role" NOT NULL,
  "grantedBy" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","role")
);

CREATE TABLE "UserSession" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "refreshTokenHash" TEXT NOT NULL,
  "userAgent" VARCHAR(400),
  "ip" VARCHAR(45),
  "platform" VARCHAR(16),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserSession_refreshTokenHash_key" ON "UserSession"("refreshTokenHash");
CREATE INDEX "UserSession_userId_revokedAt_idx" ON "UserSession"("userId","revokedAt");

CREATE TABLE "OtpVerification" (
  "id" UUID NOT NULL,
  "target" VARCHAR(254) NOT NULL,
  "channel" "OtpChannel" NOT NULL,
  "purpose" "OtpPurpose" NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "ip" VARCHAR(45),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtpVerification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OtpVerification_target_purpose_createdAt_idx" ON "OtpVerification"("target","purpose","createdAt");

CREATE TABLE "ConsentRecord" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "purpose" "ConsentPurpose" NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "noticeVersion" VARCHAR(20) NOT NULL,
  "language" "Language" NOT NULL,
  "ip" VARCHAR(45),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConsentRecord_userId_purpose_createdAt_idx" ON "ConsentRecord"("userId","purpose","createdAt");

-- ───────── jathagam ─────────
CREATE TABLE "UserBirthDetails" (
  "userId" UUID NOT NULL,
  "gender" "Gender" NOT NULL,
  "dateOfBirth" DATE NOT NULL,
  "birthTime" TIME(0) NOT NULL,
  "birthTimeKnown" BOOLEAN NOT NULL DEFAULT true,
  "placeName" VARCHAR(160) NOT NULL,
  "country" VARCHAR(2) NOT NULL,
  "state" VARCHAR(80) NOT NULL,
  "district" VARCHAR(80) NOT NULL,
  "latitude" DECIMAL(8,5) NOT NULL,
  "longitude" DECIMAL(8,5) NOT NULL,
  "timezone" VARCHAR(40) NOT NULL,
  "geocodeSource" VARCHAR(40) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserBirthDetails_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "HoroscopeProfile" (
  "userId" UUID NOT NULL,
  "rasi" SMALLINT NOT NULL,
  "nakshatra" SMALLINT NOT NULL,
  "pada" SMALLINT NOT NULL,
  "lagna" SMALLINT,
  "ayanamsa" VARCHAR(20) NOT NULL DEFAULT 'LAHIRI',
  "chart" JSONB NOT NULL,
  "engineVersion" VARCHAR(20) NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HoroscopeProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "HoroscopePrediction" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "forDate" DATE NOT NULL,
  "rasi" SMALLINT NOT NULL,
  "nakshatra" SMALLINT NOT NULL,
  "content" JSONB NOT NULL,
  "inputs" JSONB NOT NULL,
  "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
  "orderId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HoroscopePrediction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HoroscopePrediction_orderId_key" ON "HoroscopePrediction"("orderId");
CREATE UNIQUE INDEX "HoroscopePrediction_userId_forDate_key" ON "HoroscopePrediction"("userId","forDate");

CREATE TABLE "HoroscopeAnalysis" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tradition" "MatchingTradition" NOT NULL,
  "bride" JSONB NOT NULL,
  "groom" JSONB NOT NULL,
  "status" "AnalysisStatus" NOT NULL,
  "result" JSONB,
  "score" DECIMAL(4,1),
  "maxScore" SMALLINT,
  "explanation" JSONB,
  "engineVersion" VARCHAR(20) NOT NULL,
  "errorCode" VARCHAR(40),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  CONSTRAINT "HoroscopeAnalysis_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HoroscopeAnalysis_userId_createdAt_idx" ON "HoroscopeAnalysis"("userId","createdAt");

CREATE TABLE "HoroscopeReport" (
  "id" UUID NOT NULL,
  "analysisId" UUID,
  "userId" UUID NOT NULL,
  "kind" VARCHAR(30) NOT NULL,
  "language" "Language" NOT NULL,
  "storageKey" VARCHAR(300) NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "templateId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HoroscopeReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HoroscopeReport_userId_createdAt_idx" ON "HoroscopeReport"("userId","createdAt");

CREATE TABLE "ReportTemplate" (
  "id" UUID NOT NULL,
  "kind" VARCHAR(30) NOT NULL,
  "language" "Language" NOT NULL,
  "version" INTEGER NOT NULL,
  "html" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReportTemplate_kind_language_version_key" ON "ReportTemplate"("kind","language","version");

-- ───────── matrimony ─────────
CREATE TABLE "MatrimonyProfile" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "publicCode" VARCHAR(10) NOT NULL,
  "status" "ProfileStatus" NOT NULL DEFAULT 'DRAFT',
  "verifiedAt" TIMESTAMP(3),
  "displayName" VARCHAR(80) NOT NULL,
  "gender" "Gender" NOT NULL,
  "dateOfBirth" DATE NOT NULL,
  "heightCm" SMALLINT NOT NULL,
  "maritalStatus" "MaritalStatus" NOT NULL,
  "religion" VARCHAR(40),
  "community" VARCHAR(80),
  "motherTongue" VARCHAR(30) NOT NULL,
  "country" VARCHAR(2) NOT NULL,
  "state" VARCHAR(80) NOT NULL,
  "district" VARCHAR(80) NOT NULL,
  "currentCity" VARCHAR(80) NOT NULL,
  "qualification" VARCHAR(80) NOT NULL,
  "institution" VARCHAR(160),
  "fieldOfStudy" VARCHAR(80),
  "occupation" VARCHAR(80) NOT NULL,
  "employer" VARCHAR(120),
  "annualIncomeLakh" SMALLINT,
  "fatherOccupation" VARCHAR(80),
  "motherOccupation" VARCHAR(80),
  "siblings" VARCHAR(200),
  "familyBackground" VARCHAR(1000),
  "aboutMe" VARCHAR(2000),
  "lifestyle" JSONB,
  "profileVisibility" "Visibility" NOT NULL DEFAULT 'EVERYONE_SIGNED_IN',
  "photoVisibility" "Visibility" NOT NULL DEFAULT 'SUBSCRIBERS',
  "showSensitive" BOOLEAN NOT NULL DEFAULT false,
  "completeness" SMALLINT NOT NULL DEFAULT 0,
  "rejectionReason" VARCHAR(400),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "MatrimonyProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MatrimonyProfile_userId_key" ON "MatrimonyProfile"("userId");
CREATE UNIQUE INDEX "MatrimonyProfile_publicCode_key" ON "MatrimonyProfile"("publicCode");
CREATE INDEX "MatrimonyProfile_status_gender_dateOfBirth_idx" ON "MatrimonyProfile"("status","gender","dateOfBirth");
CREATE INDEX "MatrimonyProfile_status_gender_state_district_idx" ON "MatrimonyProfile"("status","gender","state","district");
CREATE INDEX "MatrimonyProfile_status_gender_heightCm_idx" ON "MatrimonyProfile"("status","gender","heightCm");

CREATE TABLE "MatrimonyPreference" (
  "profileId" UUID NOT NULL,
  "ageMin" SMALLINT NOT NULL,
  "ageMax" SMALLINT NOT NULL,
  "heightMinCm" SMALLINT,
  "heightMaxCm" SMALLINT,
  "maritalStatuses" "MaritalStatus"[],
  "qualifications" TEXT[],
  "occupations" TEXT[],
  "states" TEXT[],
  "districts" TEXT[],
  "motherTongues" TEXT[],
  "religions" TEXT[],
  "notes" VARCHAR(1000),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MatrimonyPreference_pkey" PRIMARY KEY ("profileId")
);

CREATE TABLE "ProfilePhoto" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "storageKey" VARCHAR(300) NOT NULL,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" SMALLINT NOT NULL DEFAULT 0,
  "status" "ProfileStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "ProfilePhoto_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProfilePhoto_profileId_sortOrder_idx" ON "ProfilePhoto"("profileId","sortOrder");

CREATE TABLE "ProfileInterest" (
  "id" UUID NOT NULL,
  "senderId" UUID NOT NULL,
  "receiverId" UUID NOT NULL,
  "status" "InterestStatus" NOT NULL DEFAULT 'PENDING',
  "message" VARCHAR(500),
  "respondedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileInterest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProfileInterest_senderId_receiverId_key" ON "ProfileInterest"("senderId","receiverId");
CREATE INDEX "ProfileInterest_receiverId_status_createdAt_idx" ON "ProfileInterest"("receiverId","status","createdAt");

CREATE TABLE "ShortlistedProfile" (
  "userId" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "kind" "ListKind" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShortlistedProfile_pkey" PRIMARY KEY ("userId","profileId","kind")
);

CREATE TABLE "UserBlock" (
  "blockerId" UUID NOT NULL,
  "blockedId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);
CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

CREATE TABLE "MatchRecommendation" (
  "id" UUID NOT NULL,
  "forProfileId" UUID NOT NULL,
  "candidateId" UUID NOT NULL,
  "score" DECIMAL(5,2) NOT NULL,
  "factors" JSONB NOT NULL,
  "explanation" JSONB,
  "modelVersion" VARCHAR(30) NOT NULL,
  "dismissedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MatchRecommendation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MatchRecommendation_forProfileId_candidateId_modelVersion_key" ON "MatchRecommendation"("forProfileId","candidateId","modelVersion");
CREATE INDEX "MatchRecommendation_forProfileId_score_idx" ON "MatchRecommendation"("forProfileId","score");

CREATE TABLE "AiAnalysis" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "kind" VARCHAR(40) NOT NULL,
  "subjectId" UUID,
  "input" JSONB NOT NULL,
  "output" JSONB NOT NULL,
  "valid" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiAnalysis_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiAnalysis_userId_kind_createdAt_idx" ON "AiAnalysis"("userId","kind","createdAt");

CREATE TABLE "AiUsage" (
  "id" UUID NOT NULL,
  "userId" UUID,
  "provider" VARCHAR(20) NOT NULL,
  "model" VARCHAR(60) NOT NULL,
  "feature" VARCHAR(40) NOT NULL,
  "inputTokens" INTEGER NOT NULL,
  "outputTokens" INTEGER NOT NULL,
  "costMicroUsd" BIGINT NOT NULL,
  "latencyMs" INTEGER NOT NULL,
  "ok" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiUsage_createdAt_idx" ON "AiUsage"("createdAt");
CREATE INDEX "AiUsage_userId_createdAt_idx" ON "AiUsage"("userId","createdAt");

-- ───────── billing ─────────
CREATE TABLE "SubscriptionPlan" (
  "code" "ProductCode" NOT NULL,
  "billingType" "BillingType" NOT NULL,
  "pricePaise" INTEGER NOT NULL,
  "periodDays" INTEGER,
  "tier" SMALLINT NOT NULL DEFAULT 0,
  "razorpayPlanId" VARCHAR(40),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "names" JSONB NOT NULL,
  "features" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "UserSubscription" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "planCode" "ProductCode" NOT NULL,
  "status" "SubscriptionStatus" NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "autoRenew" BOOLEAN NOT NULL DEFAULT false,
  "razorpaySubscriptionId" VARCHAR(40),
  "cancelledAt" TIMESTAMP(3),
  "orderId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserSubscription_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserSubscription_razorpaySubscriptionId_key" ON "UserSubscription"("razorpaySubscriptionId");
CREATE UNIQUE INDEX "UserSubscription_orderId_key" ON "UserSubscription"("orderId");
CREATE INDEX "UserSubscription_userId_status_expiresAt_idx" ON "UserSubscription"("userId","status","expiresAt");
CREATE INDEX "UserSubscription_status_expiresAt_idx" ON "UserSubscription"("status","expiresAt");

CREATE TABLE "DiscountCode" (
  "code" VARCHAR(30) NOT NULL,
  "percentOff" SMALLINT,
  "amountOffPaise" INTEGER,
  "appliesTo" "ProductCode"[],
  "maxRedemptions" INTEGER,
  "redeemed" INTEGER NOT NULL DEFAULT 0,
  "validFrom" TIMESTAMP(3) NOT NULL,
  "validUntil" TIMESTAMP(3) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiscountCode_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "PaymentOrder" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "productCode" "ProductCode" NOT NULL,
  "targetRef" VARCHAR(64) NOT NULL,
  "idempotencyKey" VARCHAR(64) NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "listPricePaise" INTEGER NOT NULL,
  "creditPaise" INTEGER NOT NULL DEFAULT 0,
  "discountCode" VARCHAR(30),
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "status" "OrderStatus" NOT NULL DEFAULT 'CREATED',
  "gateway" VARCHAR(16) NOT NULL DEFAULT 'razorpay',
  "gatewayOrderId" VARCHAR(40),
  "analysisId" UUID,
  "fulfilledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentOrder_gatewayOrderId_key" ON "PaymentOrder"("gatewayOrderId");
CREATE UNIQUE INDEX "PaymentOrder_userId_idempotencyKey_key" ON "PaymentOrder"("userId","idempotencyKey");
CREATE INDEX "PaymentOrder_status_createdAt_idx" ON "PaymentOrder"("status","createdAt");
CREATE INDEX "PaymentOrder_userId_createdAt_idx" ON "PaymentOrder"("userId","createdAt");

CREATE TABLE "PaymentTransaction" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "gatewayPaymentId" VARCHAR(40) NOT NULL,
  "status" "TransactionStatus" NOT NULL,
  "method" VARCHAR(20),
  "vpaMasked" VARCHAR(80),
  "cardLast4" CHAR(4),
  "cardNetwork" VARCHAR(20),
  "bank" VARCHAR(40),
  "amountPaise" INTEGER NOT NULL,
  "feePaise" INTEGER,
  "taxPaise" INTEGER,
  "errorCode" VARCHAR(60),
  "errorDescription" VARCHAR(400),
  "signatureVerified" BOOLEAN NOT NULL DEFAULT false,
  "raw" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentTransaction_gatewayPaymentId_key" ON "PaymentTransaction"("gatewayPaymentId");
CREATE INDEX "PaymentTransaction_orderId_idx" ON "PaymentTransaction"("orderId");
CREATE INDEX "PaymentTransaction_status_createdAt_idx" ON "PaymentTransaction"("status","createdAt");
CREATE INDEX "PaymentTransaction_method_createdAt_idx" ON "PaymentTransaction"("method","createdAt");

CREATE TABLE "PaymentWebhook" (
  "id" UUID NOT NULL,
  "gateway" VARCHAR(16) NOT NULL,
  "eventId" VARCHAR(60) NOT NULL,
  "eventType" VARCHAR(60) NOT NULL,
  "signatureOk" BOOLEAN NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "error" VARCHAR(400),
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentWebhook_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentWebhook_gateway_eventId_key" ON "PaymentWebhook"("gateway","eventId");
CREATE INDEX "PaymentWebhook_eventType_receivedAt_idx" ON "PaymentWebhook"("eventType","receivedAt");

CREATE TABLE "Invoice" (
  "id" UUID NOT NULL,
  "number" VARCHAR(30) NOT NULL,
  "orderId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "billedName" VARCHAR(120) NOT NULL,
  "taxablePaise" INTEGER NOT NULL,
  "gstPaise" INTEGER NOT NULL,
  "totalPaise" INTEGER NOT NULL,
  "gstin" VARCHAR(15),
  "storageKey" VARCHAR(300),
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");
CREATE UNIQUE INDEX "Invoice_orderId_key" ON "Invoice"("orderId");
CREATE INDEX "Invoice_userId_issuedAt_idx" ON "Invoice"("userId","issuedAt");

CREATE TABLE "Refund" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "transactionId" UUID NOT NULL,
  "gatewayRefundId" VARCHAR(40),
  "amountPaise" INTEGER NOT NULL,
  "reason" VARCHAR(200) NOT NULL,
  "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
  "initiatedBy" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Refund_gatewayRefundId_key" ON "Refund"("gatewayRefundId");
CREATE INDEX "Refund_status_createdAt_idx" ON "Refund"("status","createdAt");

-- ───────── engagement & ops ─────────
CREATE TABLE "Notification" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "type" VARCHAR(40) NOT NULL,
  "title" JSONB NOT NULL,
  "body" JSONB NOT NULL,
  "data" JSONB,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId","readAt","createdAt");

CREATE TABLE "NotificationPreference" (
  "userId" UUID NOT NULL,
  "type" VARCHAR(40) NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","type","channel")
);

CREATE TABLE "PushToken" (
  "token" VARCHAR(200) NOT NULL,
  "userId" UUID NOT NULL,
  "platform" VARCHAR(10) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushToken_pkey" PRIMARY KEY ("token")
);
CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

CREATE TABLE "UserReport" (
  "id" UUID NOT NULL,
  "reporterId" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "reason" VARCHAR(40) NOT NULL,
  "details" VARCHAR(1000),
  "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
  "resolvedBy" UUID,
  "resolution" VARCHAR(400),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "UserReport_status_createdAt_idx" ON "UserReport"("status","createdAt");

CREATE TABLE "SupportTicket" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "subject" VARCHAR(160) NOT NULL,
  "category" VARCHAR(30) NOT NULL,
  "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status","createdAt");

CREATE TABLE "SupportMessage" (
  "id" UUID NOT NULL,
  "ticketId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "isStaff" BOOLEAN NOT NULL,
  "body" VARCHAR(4000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdminAuditLog" (
  "id" UUID NOT NULL,
  "actorId" UUID NOT NULL,
  "action" VARCHAR(60) NOT NULL,
  "targetType" VARCHAR(40) NOT NULL,
  "targetId" VARCHAR(64) NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "ip" VARCHAR(45),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AdminAuditLog_targetType_targetId_idx" ON "AdminAuditLog"("targetType","targetId");
CREATE INDEX "AdminAuditLog_actorId_createdAt_idx" ON "AdminAuditLog"("actorId","createdAt");

CREATE TABLE "ContentBlock" (
  "key" VARCHAR(80) NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "content" JSONB NOT NULL,
  "published" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "updatedBy" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentBlock_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "AppSetting" (
  "key" VARCHAR(80) NOT NULL,
  "value" JSONB NOT NULL,
  "updatedBy" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- ───────── foreign keys ─────────
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBirthDetails" ADD CONSTRAINT "UserBirthDetails_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HoroscopeProfile" ADD CONSTRAINT "HoroscopeProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HoroscopePrediction" ADD CONSTRAINT "HoroscopePrediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HoroscopePrediction" ADD CONSTRAINT "HoroscopePrediction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HoroscopeAnalysis" ADD CONSTRAINT "HoroscopeAnalysis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HoroscopeReport" ADD CONSTRAINT "HoroscopeReport_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "HoroscopeAnalysis"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MatrimonyProfile" ADD CONSTRAINT "MatrimonyProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatrimonyPreference" ADD CONSTRAINT "MatrimonyPreference_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfilePhoto" ADD CONSTRAINT "ProfilePhoto_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfileInterest" ADD CONSTRAINT "ProfileInterest_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfileInterest" ADD CONSTRAINT "ProfileInterest_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShortlistedProfile" ADD CONSTRAINT "ShortlistedProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShortlistedProfile" ADD CONSTRAINT "ShortlistedProfile_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchRecommendation" ADD CONSTRAINT "MatchRecommendation_forProfileId_fkey" FOREIGN KEY ("forProfileId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchRecommendation" ADD CONSTRAINT "MatchRecommendation_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_planCode_fkey" FOREIGN KEY ("planCode") REFERENCES "SubscriptionPlan"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_productCode_fkey" FOREIGN KEY ("productCode") REFERENCES "SubscriptionPlan"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "HoroscopeAnalysis"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "MatrimonyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════ SQL-only safety constraints (not expressible in Prisma) ═════════

-- Never charge twice: at most one live order per (user, product, thing being bought).
CREATE UNIQUE INDEX "PaymentOrder_one_live_per_target"
  ON "PaymentOrder"("userId","productCode","targetRef")
  WHERE "status" IN ('CREATED','ATTEMPTED','PAID');

-- A ₹10 analysis can only be paid for once (even across users / retries).
CREATE UNIQUE INDEX "PaymentOrder_one_paid_per_analysis"
  ON "PaymentOrder"("analysisId") WHERE "status" = 'PAID' AND "analysisId" IS NOT NULL;

-- Only one ACTIVE subscription per user per plan.
CREATE UNIQUE INDEX "UserSubscription_one_active_per_plan"
  ON "UserSubscription"("userId","planCode") WHERE "status" = 'ACTIVE';

-- One primary photo per profile.
CREATE UNIQUE INDEX "ProfilePhoto_one_primary"
  ON "ProfilePhoto"("profileId") WHERE "isPrimary" AND "deletedAt" IS NULL;

ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_amounts_chk"
  CHECK ("amountPaise" > 0 AND "listPricePaise" > 0 AND "creditPaise" >= 0
         AND "amountPaise" <= "listPricePaise" - "creditPaise");
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_analysis_target_chk"
  CHECK ("productCode" <> 'MATCH_ANALYSIS' OR "analysisId" IS NOT NULL);
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_price_chk"
  CHECK ("pricePaise" > 0 AND (("billingType" = 'MONTHLY') = ("periodDays" IS NOT NULL)));
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_period_chk" CHECK ("expiresAt" > "startsAt");
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount_chk" CHECK ("amountPaise" > 0);
ALTER TABLE "HoroscopeProfile" ADD CONSTRAINT "HoroscopeProfile_ranges_chk"
  CHECK ("rasi" BETWEEN 1 AND 12 AND "nakshatra" BETWEEN 1 AND 27 AND "pada" BETWEEN 1 AND 4);
ALTER TABLE "HoroscopePrediction" ADD CONSTRAINT "HoroscopePrediction_ranges_chk"
  CHECK ("rasi" BETWEEN 1 AND 12 AND "nakshatra" BETWEEN 1 AND 27);
ALTER TABLE "HoroscopeAnalysis" ADD CONSTRAINT "HoroscopeAnalysis_paid_has_result_chk"
  CHECK ("status" <> 'PAID' OR ("result" IS NOT NULL AND "paidAt" IS NOT NULL));
ALTER TABLE "HoroscopeAnalysis" ADD CONSTRAINT "HoroscopeAnalysis_invalid_has_error_chk"
  CHECK ("status" <> 'INVALID_INPUT' OR "errorCode" IS NOT NULL);
ALTER TABLE "OtpVerification" ADD CONSTRAINT "OtpVerification_attempts_chk" CHECK ("attempts" BETWEEN 0 AND 5);
ALTER TABLE "ProfileInterest" ADD CONSTRAINT "ProfileInterest_not_self_chk" CHECK ("senderId" <> "receiverId");
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_not_self_chk" CHECK ("blockerId" <> "blockedId");
ALTER TABLE "MatrimonyProfile" ADD CONSTRAINT "MatrimonyProfile_height_chk" CHECK ("heightCm" BETWEEN 120 AND 230);
ALTER TABLE "MatrimonyPreference" ADD CONSTRAINT "MatrimonyPreference_age_chk"
  CHECK ("ageMin" >= 18 AND "ageMax" >= "ageMin" AND "ageMax" <= 99);
ALTER TABLE "User" ADD CONSTRAINT "User_contact_chk" CHECK ("email" IS NOT NULL OR "mobile" IS NOT NULL);

-- Gapless invoice numbering (one sequence; FY prefix added by the API).
CREATE SEQUENCE "invoice_seq" START 1;

-- Audit log is append-only.
CREATE FUNCTION "audit_log_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AdminAuditLog is append-only';
END $$;
CREATE TRIGGER "AdminAuditLog_no_update" BEFORE UPDATE OR DELETE ON "AdminAuditLog"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_immutable"();
