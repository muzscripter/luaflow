-- CreateTable
CREATE TABLE "health_reports" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "connection_id" UUID,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "alerts" JSONB,
    "charts" JSONB,
    "gaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "error_message" VARCHAR(500),
    "requested_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "health_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_reports_project_id_created_at_idx" ON "health_reports"("project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "health_reports_org_id_id_key" ON "health_reports"("org_id", "id");

-- AddForeignKey
ALTER TABLE "health_reports" ADD CONSTRAINT "health_reports_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── hand-written ─────────────

ALTER TABLE "health_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "health_reports" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "health_reports"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "health_reports" TO luaflow_app;
  END IF;
END
$$;
