-- CreateTable
CREATE TABLE "job_runs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID,
    "type" VARCHAR(64) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "requested_by_id" UUID,
    "error_code" VARCHAR(64),
    "error_message" VARCHAR(1000),
    "queued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_runs_org_id_status_queued_at_idx" ON "job_runs"("org_id", "status", "queued_at");

-- CreateIndex
CREATE UNIQUE INDEX "job_runs_org_id_id_key" ON "job_runs"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "job_runs_org_id_type_idempotency_key_key" ON "job_runs"("org_id", "type", "idempotency_key");

-- AddForeignKey
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation for job history, as for the other tenant tables.
ALTER TABLE "job_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "job_runs"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "job_runs" TO luaflow_app;
  END IF;
END
$$;
