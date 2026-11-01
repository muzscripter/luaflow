
-- CreateTable
CREATE TABLE "member_layouts" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "home_pins" JSONB NOT NULL DEFAULT '[]',
    "familiarity" VARCHAR(8),
    "familiarity_asked" BOOLEAN NOT NULL DEFAULT false,
    "density" VARCHAR(8) NOT NULL DEFAULT 'roomy',
    "range" VARCHAR(4),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_layouts_pkey" PRIMARY KEY ("org_id","user_id")
);

-- AddForeignKey
ALTER TABLE "member_layouts" ADD CONSTRAINT "member_layouts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_layouts" ADD CONSTRAINT "member_layouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: tenant isolation and grants.
ALTER TABLE "member_layouts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_layouts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "member_layouts"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_layouts" TO luaflow_app;
  END IF;
END
$$;
