-- Versioned ToS + Data Use Policy acceptance, and AI-improvement opt-in (default off).

CREATE TYPE "PolicyKind" AS ENUM ('TERMS', 'DATA_USE');

ALTER TABLE "users"
  ADD COLUMN "ai_improvement_opt_in" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ai_improvement_opt_in_at" TIMESTAMPTZ(3),
  ADD COLUMN "ai_improvement_consent_version" VARCHAR(32);

CREATE TABLE "policy_documents" (
    "id" UUID NOT NULL,
    "kind" "PolicyKind" NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "policy_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "policy_acceptances" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "kind" "PolicyKind" NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "ip_hash" CHAR(64),
    CONSTRAINT "policy_acceptances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "policy_documents_kind_version_key" ON "policy_documents"("kind", "version");
CREATE INDEX "policy_documents_kind_effective_at_idx" ON "policy_documents"("kind", "effective_at" DESC);
CREATE INDEX "policy_acceptances_user_id_kind_accepted_at_idx" ON "policy_acceptances"("user_id", "kind", "accepted_at" DESC);
CREATE INDEX "policy_acceptances_document_id_idx" ON "policy_acceptances"("document_id");

ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "policy_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: seed immutable DRAFT policy documents for lawyer review.
INSERT INTO "policy_documents" ("id", "kind", "version", "content_hash", "title", "body", "effective_at")
VALUES
(
  '363642e8-60a4-5cec-9e06-110dbef995a2',
  'TERMS',
  '2026-10-28.draft.1',
  '6c18ae4ca306916fcc93a2afeda03151d92935c9ace057d8a2ce0346bce20fb6',
  'Terms of Service (DRAFT)',
  $$DRAFT — for lawyer review. Not final legal terms; counsel must approve before launch.

# Terms of Service (draft)

These draft terms describe early access to shipLua. They are a placeholder for counsel and must not be treated as binding final terms until lawyer review is complete and this draft banner is removed.

## Early access
shipLua is in early access. Features may change. The service is provided as is.

## Your studio and your game
Your studio owns its data and game content. shipLua uses them to run the service for you, as described in the Data Use Policy. shipLua never asks for your Roblox password or cookie. Brain and other AI features only read and propose; production changes need a person in your studio to approve them.

## Acceptable use
- Only connect experiences and upload code you have the right to use.
- Do not attack, overload, or bypass the security of the service.
- Do not access another studio's workspace.
- Do not use shipLua for anything that breaks Roblox's terms or the law.

## Changes
When these terms change, a new version is published. Continued use after notice requires re-acceptance of the new version. Acceptance history is kept as proof (user, version, timestamp, IP hash).

## Contact
Questions: use the contact page.
$$,
  TIMESTAMPTZ '2026-10-28 00:00:00+00'
),
(
  '925f8783-f712-5ec8-9cdd-a51eecea3844',
  'DATA_USE',
  '2026-10-28.draft.1',
  'b676c51fa17b8aaba22801a947e1441788a3fd58c7dcf6ea5fee901bb2dbcbf5',
  'Data Use Policy (DRAFT)',
  $$DRAFT — for lawyer review. Not final legal terms; counsel must approve before launch.

# Data Use Policy (draft)

This draft describes how shipLua uses account and studio data, including optional AI-improvement contributions. It is a placeholder for counsel.

## What we store
Account identity, studio work (experiences, tasks, Brain investigations, approvals), encrypted Roblox connection tokens you grant, and security logs. See also the privacy policy and data handling docs.

## Service operation
We use your data to operate shipLua for your studio: sign-in, Brain answers, Guardian, analytics summaries, billing, and security.

## AI features in product
Optional AI features send only the studio data needed for the request to our model provider. Scripts for AI review are sealed and erased when the review ends (or after 24 hours). Prompts never receive Roblox passwords or cookies.

## AI-improvement opt-in (separate, default off)
Separately from accepting these terms, you may opt in (Settings → AI) to let shipLua capture Brain investigations (question, tools used, answer, thumbs feedback, approval decision, later outcome) to improve prompts, few-shot examples, and retrieval. Default is off. You can turn it off anytime. Opting out stops new capture; already-trained models cannot be surgically unwound. No Roblox player PII is included; captures are anonymized before any training export.

## No sale of data
We do not sell your data or use it for advertising.

## Retention and deletion
You may delete your account. Policy acceptance proofs may be retained as required for compliance after counsel review. Learning captures still under our control are removed or tombstoned on opt-out or erasure where feasible.
$$,
  TIMESTAMPTZ '2026-10-28 00:00:00+00'
);
