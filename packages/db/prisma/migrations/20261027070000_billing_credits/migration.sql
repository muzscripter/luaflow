-- CreateEnum
CREATE TYPE "BillingPlan" AS ENUM ('FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('NONE', 'TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED');

-- CreateEnum
CREATE TYPE "CreditBucketKind" AS ENUM ('MONTHLY', 'PROMO', 'PURCHASED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('HELD', 'SETTLED', 'RELEASED');

-- CreateEnum
CREATE TYPE "CreditEntryKind" AS ENUM ('GRANT', 'RESERVE', 'RELEASE', 'SPEND', 'EXPIRE', 'REVOKE', 'ADJUST');

-- CreateTable
CREATE TABLE "billing_accounts" (
    "org_id" UUID NOT NULL,
    "plan" "BillingPlan" NOT NULL DEFAULT 'FREE',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'NONE',
    "stripe_customer_id" VARCHAR(64),
    "stripe_subscription_id" VARCHAR(64),
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "trial_ends_at" TIMESTAMPTZ(3),
    "trial_used_at" TIMESTAMPTZ(3),
    "past_due_since" TIMESTAMPTZ(3),
    "monthly_spend_limit" INTEGER,
    "frozen_at" TIMESTAMPTZ(3),
    "frozen_reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_accounts_pkey" PRIMARY KEY ("org_id")
);

-- CreateTable
CREATE TABLE "credit_buckets" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "kind" "CreditBucketKind" NOT NULL,
    "granted" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "source" VARCHAR(128) NOT NULL,
    "payment_ref" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_reservations" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "purpose" VARCHAR(32) NOT NULL,
    "ref_id" VARCHAR(64) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'HELD',
    "held" INTEGER NOT NULL,
    "spent" INTEGER NOT NULL DEFAULT 0,
    "holds" JSONB NOT NULL,
    "actor_user_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settled_at" TIMESTAMPTZ(3),

    CONSTRAINT "credit_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_ledger" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "kind" "CreditEntryKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "bucket_id" UUID,
    "reservation_id" UUID,
    "reason" VARCHAR(200) NOT NULL,
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_events" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "reservation_id" UUID,
    "purpose" VARCHAR(32) NOT NULL,
    "ref_id" VARCHAR(64) NOT NULL,
    "provider" VARCHAR(16) NOT NULL,
    "model" VARCHAR(64) NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cache_read_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_micros" BIGINT NOT NULL DEFAULT 0,
    "credits" INTEGER NOT NULL DEFAULT 0,
    "shortfall" INTEGER NOT NULL DEFAULT 0,
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stripe_events" (
    "id" VARCHAR(64) NOT NULL,
    "type" VARCHAR(64) NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "org_id" UUID,
    "error" VARCHAR(500),
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beta_codes" (
    "id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "prefix" VARCHAR(8) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "credits" INTEGER NOT NULL,
    "max_uses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3),
    "disabled_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beta_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beta_redemptions" (
    "id" UUID NOT NULL,
    "code_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beta_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "key" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "note" VARCHAR(200),
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "billing_accounts_stripe_customer_id_key" ON "billing_accounts"("stripe_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_accounts_stripe_subscription_id_key" ON "billing_accounts"("stripe_subscription_id");

-- CreateIndex
CREATE INDEX "credit_buckets_org_id_kind_expires_at_idx" ON "credit_buckets"("org_id", "kind", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_buckets_org_id_source_key" ON "credit_buckets"("org_id", "source");

-- CreateIndex
CREATE INDEX "credit_reservations_org_id_status_expires_at_idx" ON "credit_reservations"("org_id", "status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_reservations_org_id_purpose_ref_id_key" ON "credit_reservations"("org_id", "purpose", "ref_id");

-- CreateIndex
CREATE INDEX "credit_ledger_org_id_created_at_idx" ON "credit_ledger"("org_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_usage_events_org_id_created_at_idx" ON "ai_usage_events"("org_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_usage_events_created_at_idx" ON "ai_usage_events"("created_at");

-- CreateIndex
CREATE INDEX "stripe_events_status_received_at_idx" ON "stripe_events"("status", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "beta_codes_code_hash_key" ON "beta_codes"("code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "beta_redemptions_org_id_key" ON "beta_redemptions"("org_id");

-- AddForeignKey
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_buckets" ADD CONSTRAINT "credit_buckets_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_events" ADD CONSTRAINT "ai_usage_events_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beta_redemptions" ADD CONSTRAINT "beta_redemptions_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "beta_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beta_redemptions" ADD CONSTRAINT "beta_redemptions_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Invariants the application must never break.
ALTER TABLE "credit_buckets" ADD CONSTRAINT "credit_buckets_amounts_chk"
  CHECK ("granted" >= 0 AND "remaining" >= 0 AND "remaining" <= "granted");
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_amounts_chk"
  CHECK ("held" >= 0 AND "spent" >= 0 AND "spent" <= "held");
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_limit_chk"
  CHECK ("monthly_spend_limit" IS NULL OR "monthly_spend_limit" >= 0);
ALTER TABLE "beta_codes" ADD CONSTRAINT "beta_codes_uses_chk"
  CHECK ("uses" >= 0 AND "uses" <= "max_uses" AND "credits" >= 0);

-- Tenant isolation for the credit tables. Platform admins get read-only access to them (and to
-- agent and job runs) only inside a transaction that sets app.platform_admin, which the API does
-- after checking the caller against PLATFORM_ADMIN_EMAILS and MFA.
CREATE OR REPLACE FUNCTION app_platform_admin() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.platform_admin', true), '') = 'on' $$;

ALTER TABLE "credit_buckets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_buckets" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "credit_buckets"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
CREATE POLICY platform_admin_read ON "credit_buckets" FOR SELECT USING (app_platform_admin());

ALTER TABLE "credit_reservations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_reservations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "credit_reservations"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
CREATE POLICY platform_admin_read ON "credit_reservations" FOR SELECT USING (app_platform_admin());

ALTER TABLE "credit_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_ledger" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "credit_ledger"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
CREATE POLICY platform_admin_read ON "credit_ledger" FOR SELECT USING (app_platform_admin());

ALTER TABLE "ai_usage_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ai_usage_events"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
CREATE POLICY platform_admin_read ON "ai_usage_events" FOR SELECT USING (app_platform_admin());

CREATE POLICY platform_admin_read ON "agent_runs" FOR SELECT USING (app_platform_admin());
CREATE POLICY platform_admin_read ON "job_runs" FOR SELECT USING (app_platform_admin());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "billing_accounts", "credit_buckets",
      "credit_reservations", "ai_usage_events", "stripe_events", "beta_codes",
      "beta_redemptions", "feature_flags" TO luaflow_app;
    -- The ledger is append-only for the application.
    GRANT SELECT, INSERT ON "credit_ledger" TO luaflow_app;
    REVOKE UPDATE, DELETE ON "credit_ledger" FROM luaflow_app;
    GRANT EXECUTE ON FUNCTION app_platform_admin() TO luaflow_app;
  END IF;
END $$;

-- Every existing studio starts on the free plan, its first period beginning now.
INSERT INTO "billing_accounts" ("org_id", "period_start", "period_end", "updated_at")
SELECT "id", now(), now() + interval '1 month', now() FROM "organizations"
ON CONFLICT DO NOTHING;
