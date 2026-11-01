-- CreateTable
CREATE TABLE "ai_message_counts" (
    "org_id" UUID NOT NULL,
    "surface" VARCHAR(16) NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_message_counts_pkey" PRIMARY KEY ("org_id","surface","period_start")
);

-- AddForeignKey
ALTER TABLE "ai_message_counts" ADD CONSTRAINT "ai_message_counts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: tenant isolation, sanity limits and the application role's privileges.
ALTER TABLE "ai_message_counts" ADD CONSTRAINT "ai_message_counts_count_check" CHECK ("count" >= 0);
ALTER TABLE "ai_message_counts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_message_counts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ai_message_counts"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "ai_message_counts" TO luaflow_app;
  END IF;
END
$$;
