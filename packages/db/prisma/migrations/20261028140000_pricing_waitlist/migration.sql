-- CreateTable
CREATE TABLE "pricing_waitlist" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "plan" VARCHAR(32) NOT NULL,
    "ip_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pricing_waitlist_created_at_idx" ON "pricing_waitlist"("created_at");


-- ───────────── hand-written ─────────────
-- Write-only for the application: it can add a signup but never read, change or delete one.
-- Additive only: no existing table is rewritten, so a deploy can roll forward beside the old app.
ALTER TABLE "pricing_waitlist" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pricing_waitlist" FORCE ROW LEVEL SECURITY;
CREATE POLICY pricing_waitlist_insert_only ON "pricing_waitlist" FOR INSERT WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    REVOKE SELECT, UPDATE, DELETE ON "pricing_waitlist" FROM luaflow_app;
    GRANT INSERT ON "pricing_waitlist" TO luaflow_app;
  END IF;
END
$$;
