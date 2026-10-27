-- CreateTable
CREATE TABLE "fix_suggestions" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(64),
    "signal" JSONB NOT NULL,
    "script_count" INTEGER NOT NULL,
    "sealed_source" BYTEA,
    "kms_key_id" VARCHAR(255),
    "source_erased_at" TIMESTAMPTZ(3),
    "summary" TEXT,
    "proposals" JSONB,
    "dropped_count" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "error_message" VARCHAR(500),
    "requested_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "fix_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fix_suggestions_project_id_created_at_idx" ON "fix_suggestions"("project_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "fix_suggestions_org_id_created_at_idx" ON "fix_suggestions"("org_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "fix_suggestions_org_id_id_key" ON "fix_suggestions"("org_id", "id");

-- AddForeignKey
ALTER TABLE "fix_suggestions" ADD CONSTRAINT "fix_suggestions_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── hand-written ─────────────
-- Scripts sent for fix suggestions never outlive the run: a finished run holds no source.
ALTER TABLE "fix_suggestions" ADD CONSTRAINT "fix_suggestions_source_erased_when_done"
  CHECK (status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED') OR sealed_source IS NULL);

ALTER TABLE "fix_suggestions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fix_suggestions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "fix_suggestions"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fix_suggestions" TO luaflow_app;
  END IF;
END
$$;
