-- CreateEnum
CREATE TYPE "StudioPairingStatus" AS ENUM ('PENDING', 'APPROVED', 'DENIED', 'CLAIMED');

-- AlterEnum
ALTER TYPE "SourceKind" ADD VALUE 'STUDIO_PLUGIN';

-- CreateTable
CREATE TABLE "studio_pairings" (
    "id" UUID NOT NULL,
    "user_code" VARCHAR(9) NOT NULL,
    "device_code_hash" BYTEA NOT NULL,
    "status" "StudioPairingStatus" NOT NULL DEFAULT 'PENDING',
    "place_name" VARCHAR(100),
    "place_id" BIGINT,
    "org_id" UUID,
    "project_id" UUID,
    "approved_by_id" UUID,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "studio_pairings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_tokens" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "place_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "studio_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "studio_pairings_expires_at_idx" ON "studio_pairings"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "studio_pairings_user_code_key" ON "studio_pairings"("user_code");

-- CreateIndex
CREATE UNIQUE INDEX "studio_pairings_device_code_hash_key" ON "studio_pairings"("device_code_hash");

-- CreateIndex
CREATE INDEX "studio_tokens_org_id_revoked_at_idx" ON "studio_tokens"("org_id", "revoked_at");

-- CreateIndex
CREATE INDEX "studio_tokens_user_id_idx" ON "studio_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "studio_tokens_token_hash_key" ON "studio_tokens"("token_hash");

-- AddForeignKey
ALTER TABLE "studio_tokens" ADD CONSTRAINT "studio_tokens_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_tokens" ADD CONSTRAINT "studio_tokens_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_tokens" ADD CONSTRAINT "studio_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── hand-written ─────────────

-- An approved or claimed pairing always names the workspace, experience and approver.
ALTER TABLE "studio_pairings" ADD CONSTRAINT "studio_pairings_approved_chk" CHECK (
  "status" IN ('PENDING', 'DENIED')
  OR ("org_id" IS NOT NULL AND "project_id" IS NOT NULL AND "approved_by_id" IS NOT NULL)
);

-- Credentials resolved before the workspace is known (like sessions), so no row-level security.
-- The service filters by org on every listing and re-checks membership on every request.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "studio_pairings", "studio_tokens" TO luaflow_app;
  END IF;
END
$$;
