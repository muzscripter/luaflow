-- CreateTable
CREATE TABLE "studio_modules" (
    "org_id" UUID NOT NULL,
    "module_id" VARCHAR(48) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "studio_modules_pkey" PRIMARY KEY ("org_id","module_id")
);

-- AddForeignKey
ALTER TABLE "studio_modules" ADD CONSTRAINT "studio_modules_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation like every other org-scoped table.
ALTER TABLE "studio_modules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_modules" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "studio_modules"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "studio_modules" TO luaflow_app;
  END IF;
END
$$;
