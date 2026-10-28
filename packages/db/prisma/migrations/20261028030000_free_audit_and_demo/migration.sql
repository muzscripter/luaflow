-- Free Audit allowance + limited demo overlay on billing accounts; track free-path AI reviews.

ALTER TABLE "billing_accounts"
  ADD COLUMN "free_audit_credits_remaining" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "free_audit_credits_granted" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "demo_until" TIMESTAMPTZ(3);

ALTER TABLE "ai_reviews"
  ADD COLUMN "used_free_audit" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "billing_accounts"
  ADD CONSTRAINT "billing_accounts_free_audit_chk"
  CHECK (
    "free_audit_credits_remaining" >= 0 AND
    "free_audit_credits_granted" >= 0 AND
    "free_audit_credits_remaining" <= "free_audit_credits_granted"
  );
