-- CreateTable
CREATE TABLE "ai_reviews" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "audit_run_id" UUID NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(64),
    "script_count" INTEGER NOT NULL,
    "scripts_skipped" INTEGER NOT NULL DEFAULT 0,
    "sealed_source" BYTEA,
    "kms_key_id" VARCHAR(255),
    "source_erased_at" TIMESTAMPTZ(3),
    "summary" TEXT,
    "findings" JSONB,
    "dropped_count" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "error_message" VARCHAR(500),
    "requested_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "ai_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_reviews_project_id_created_at_idx" ON "ai_reviews"("project_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_reviews_org_id_created_at_idx" ON "ai_reviews"("org_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_reviews_org_id_id_key" ON "ai_reviews"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_reviews_org_id_audit_run_id_key" ON "ai_reviews"("org_id", "audit_run_id");

-- AddForeignKey
ALTER TABLE "ai_reviews" ADD CONSTRAINT "ai_reviews_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_reviews" ADD CONSTRAINT "ai_reviews_org_id_audit_run_id_fkey" FOREIGN KEY ("org_id", "audit_run_id") REFERENCES "audit_runs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── hand-written ─────────────
-- Scripts sent for review never outlive the review: a finished review holds no source.
ALTER TABLE "ai_reviews" ADD CONSTRAINT "ai_reviews_source_erased_when_done"
  CHECK (status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED') OR sealed_source IS NULL);

ALTER TABLE "ai_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_reviews" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ai_reviews"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_reviews" TO luaflow_app;
  END IF;
END
$$;
