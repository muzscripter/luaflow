-- CreateTable
CREATE TABLE "studio_preferences" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "auto_switch" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "studio_preferences_pkey" PRIMARY KEY ("org_id","user_id")
);

-- AddForeignKey
ALTER TABLE "studio_preferences" ADD CONSTRAINT "studio_preferences_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_preferences" ADD CONSTRAINT "studio_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation and grants.
ALTER TABLE "studio_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "studio_preferences"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "studio_preferences" TO luaflow_app;
  END IF;
END
$$;
