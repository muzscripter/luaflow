-- CreateEnum
CREATE TYPE "GiftKind" AS ENUM ('PLAN', 'CREDITS');

-- CreateEnum
CREATE TYPE "GiftStatus" AS ENUM ('PENDING', 'PAID', 'REDEEMED', 'REVOKED');

-- CreateTable
CREATE TABLE "comp_plans" (
    "org_id" UUID NOT NULL,
    "plan" "BillingPlan" NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,
    "source" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "comp_plans_pkey" PRIMARY KEY ("org_id")
);

-- CreateTable
CREATE TABLE "gift_codes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "kind" "GiftKind" NOT NULL,
    "plan" "BillingPlan",
    "months" INTEGER,
    "credits" INTEGER,
    "amount_cents" INTEGER NOT NULL,
    "status" "GiftStatus" NOT NULL DEFAULT 'PENDING',
    "buyer_org_id" UUID NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "message" VARCHAR(200),
    "payment_ref" VARCHAR(64),
    "redeemed_org_id" UUID,
    "redeemed_by_user_id" UUID,
    "redeemed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gift_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "gift_codes_buyer_org_id_created_at_idx" ON "gift_codes"("buyer_org_id", "created_at");

-- CreateIndex
CREATE INDEX "gift_codes_payment_ref_idx" ON "gift_codes"("payment_ref");

-- CreateIndex
CREATE UNIQUE INDEX "gift_codes_code_key" ON "gift_codes"("code");

-- AddForeignKey
ALTER TABLE "comp_plans" ADD CONSTRAINT "comp_plans_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gift_codes" ADD CONSTRAINT "gift_codes_buyer_org_id_fkey" FOREIGN KEY ("buyer_org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written below.
ALTER TABLE "gift_codes" ADD CONSTRAINT "gift_codes_shape_chk" CHECK (
  "amount_cents" >= 0 AND
  (("kind" = 'PLAN' AND "plan" IS NOT NULL AND "plan" <> 'FREE' AND "months" BETWEEN 1 AND 12 AND "credits" IS NULL) OR
   ("kind" = 'CREDITS' AND "credits" > 0 AND "plan" IS NULL AND "months" IS NULL))
);
ALTER TABLE "comp_plans" ADD CONSTRAINT "comp_plans_not_free_chk" CHECK ("plan" <> 'FREE');

-- Comp plans are read and written inside the studio's own tenant transaction.
ALTER TABLE "comp_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comp_plans" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "comp_plans"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
CREATE POLICY platform_admin_read ON "comp_plans" FOR SELECT USING (app_platform_admin());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "comp_plans", "gift_codes" TO luaflow_app;
  END IF;
END $$;
