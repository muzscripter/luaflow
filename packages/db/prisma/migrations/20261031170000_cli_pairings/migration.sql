-- CreateTable
CREATE TABLE "cli_pairings" (
    "id" UUID NOT NULL,
    "user_code" VARCHAR(9) NOT NULL,
    "device_code_hash" BYTEA NOT NULL,
    "status" "StudioPairingStatus" NOT NULL DEFAULT 'PENDING',
    "device_name" VARCHAR(64),
    "os" VARCHAR(32),
    "cli_version" VARCHAR(20),
    "org_id" UUID,
    "approved_by_id" UUID,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cli_pairings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cli_pairings_expires_at_idx" ON "cli_pairings"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "cli_pairings_user_code_key" ON "cli_pairings"("user_code");

-- CreateIndex
CREATE UNIQUE INDEX "cli_pairings_device_code_hash_key" ON "cli_pairings"("device_code_hash");

-- ───────────── hand-written ─────────────

-- An approved or claimed sign-in always names the workspace and the approver.
ALTER TABLE "cli_pairings" ADD CONSTRAINT "cli_pairings_approved_chk" CHECK (
  "status" IN ('PENDING', 'DENIED')
  OR ("org_id" IS NOT NULL AND "approved_by_id" IS NOT NULL)
);

-- Resolved before the workspace is known (like studio_pairings), so no row-level security.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "cli_pairings" TO luaflow_app;
  END IF;
END
$$;
