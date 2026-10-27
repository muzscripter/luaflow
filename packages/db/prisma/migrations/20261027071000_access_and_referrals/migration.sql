-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'QUALIFIED', 'REWARDED', 'REJECTED');

-- CreateTable
CREATE TABLE "access_invites" (
    "id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "prefix" VARCHAR(8) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "email" VARCHAR(320),
    "max_uses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_invite_uses" (
    "id" UUID NOT NULL,
    "invite_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_invite_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referrals" (
    "id" UUID NOT NULL,
    "code_id" UUID NOT NULL,
    "referrer_user_id" UUID NOT NULL,
    "referred_user_id" UUID NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "referred_org_id" UUID,
    "qualified_at" TIMESTAMPTZ(3),
    "payable_at" TIMESTAMPTZ(3),
    "rewarded_at" TIMESTAMPTZ(3),
    "referrer_credits" INTEGER NOT NULL DEFAULT 0,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_invites_code_hash_key" ON "access_invites"("code_hash");

-- CreateIndex
CREATE INDEX "access_invite_uses_invite_id_idx" ON "access_invite_uses"("invite_id");

-- CreateIndex
CREATE UNIQUE INDEX "access_invite_uses_user_id_key" ON "access_invite_uses"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_user_id_key" ON "referral_codes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_code_key" ON "referral_codes"("code");

-- CreateIndex
CREATE INDEX "referrals_referrer_user_id_status_idx" ON "referrals"("referrer_user_id", "status");

-- CreateIndex
CREATE INDEX "referrals_status_payable_at_idx" ON "referrals"("status", "payable_at");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_referred_user_id_key" ON "referrals"("referred_user_id");

-- AddForeignKey
ALTER TABLE "access_invite_uses" ADD CONSTRAINT "access_invite_uses_invite_id_fkey" FOREIGN KEY ("invite_id") REFERENCES "access_invites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "referral_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Invariants.
ALTER TABLE "access_invites" ADD CONSTRAINT "access_invites_uses_chk"
  CHECK ("uses" >= 0 AND "uses" <= "max_uses");
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_not_self_chk"
  CHECK ("referrer_user_id" <> "referred_user_id");

-- Platform-level tables (like invitations and beta codes): no tenant column, so no RLS.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "access_invites", "access_invite_uses",
      "referral_codes", "referrals" TO luaflow_app;
  END IF;
END $$;
