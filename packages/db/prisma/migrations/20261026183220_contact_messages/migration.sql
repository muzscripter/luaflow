-- CreateTable
CREATE TABLE "contact_messages" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(150) NOT NULL,
    "message" TEXT NOT NULL,
    "ip_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_messages_created_at_idx" ON "contact_messages"("created_at");


-- ───────────── hand-written ─────────────
-- Write-only for the application: it can add a message but never read, change or delete one.
ALTER TABLE "contact_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_messages" FORCE ROW LEVEL SECURITY;
CREATE POLICY contact_insert_only ON "contact_messages" FOR INSERT WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    -- Default privileges grant every table to the app role; take back all but INSERT.
    REVOKE SELECT, UPDATE, DELETE ON "contact_messages" FROM luaflow_app;
    GRANT INSERT ON "contact_messages" TO luaflow_app;
  END IF;
END
$$;
