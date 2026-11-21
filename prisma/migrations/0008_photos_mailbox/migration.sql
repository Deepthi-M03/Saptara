-- Nov 2026: optional account photo; shared support mailbox (adminsaptara@gmail.com) read and answered
-- by Admin/Support inside the admin panel. Additive only: no existing data is changed.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "photoKey" VARCHAR(300);

CREATE TABLE "MailThread" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "subject" VARCHAR(500) NOT NULL DEFAULT '',
  "status" VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN','DONE')),
  "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "unread" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MailThread_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MailThread_status_last_idx" ON "MailThread"("status", "lastMessageAt" DESC);

CREATE TABLE "MailMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "threadId" UUID NOT NULL REFERENCES "MailThread"("id") ON DELETE CASCADE,
  "direction" VARCHAR(3) NOT NULL CHECK ("direction" IN ('IN','OUT')),
  "uidValidity" BIGINT, "uid" BIGINT,
  "messageId" VARCHAR(500), "inReplyTo" VARCHAR(500), "references" TEXT,
  "fromAddr" VARCHAR(320), "fromName" VARCHAR(200), "replyTo" VARCHAR(320),
  "toAddrs" TEXT[] NOT NULL DEFAULT '{}', "ccAddrs" TEXT[] NOT NULL DEFAULT '{}',
  "subject" VARCHAR(500) NOT NULL DEFAULT '',
  "textBody" TEXT, "htmlBody" TEXT, "snippet" VARCHAR(300) NOT NULL DEFAULT '',
  "attachments" JSONB NOT NULL DEFAULT '[]',
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "sentBy" UUID REFERENCES "User"("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MailMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MailMessage_imap_uid" ON "MailMessage"("uidValidity", "uid") WHERE "uid" IS NOT NULL;
CREATE INDEX "MailMessage_messageId_idx" ON "MailMessage"("messageId");
CREATE INDEX "MailMessage_thread_idx" ON "MailMessage"("threadId", "sentAt");

CREATE TABLE "MailboxState" (
  "id" SMALLINT NOT NULL DEFAULT 1 CHECK ("id" = 1),
  "uidValidity" BIGINT, "lastUid" BIGINT NOT NULL DEFAULT 0,
  "lastSyncAt" TIMESTAMP(3), "lastError" VARCHAR(500),
  CONSTRAINT "MailboxState_pkey" PRIMARY KEY ("id")
);
INSERT INTO "MailboxState"("id") VALUES (1);
