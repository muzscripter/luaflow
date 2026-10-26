-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SourceKind" AS ENUM ('RBXLX_UPLOAD', 'RBXMX_UPLOAD', 'ROJO_UPLOAD');

-- CreateEnum
CREATE TYPE "AuditTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FindingSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "FindingStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'FALSE_POSITIVE', 'ACCEPTED_RISK');

-- CreateEnum
CREATE TYPE "EvidenceKind" AS ENUM ('CONFIG_FIELD', 'SOURCE_LOCATION', 'METRIC', 'ABSENCE');

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "roblox_universe_id" BIGINT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_snapshots" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "kind" "SourceKind" NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(512),
    "sha256" CHAR(64) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "script_count" INTEGER NOT NULL,
    "instance_count" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_runs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "trigger" "AuditTrigger" NOT NULL,
    "status" "JobStatus" NOT NULL,
    "rule_set_version" VARCHAR(32) NOT NULL,
    "source_snapshot_id" UUID,
    "findings_total" INTEGER NOT NULL DEFAULT 0,
    "findings_opened" INTEGER NOT NULL DEFAULT 0,
    "findings_resolved" INTEGER NOT NULL DEFAULT 0,
    "summary" JSONB,
    "inventory" JSONB,
    "warnings" JSONB,
    "error_code" VARCHAR(64),
    "error_message" VARCHAR(1000),
    "duration_ms" INTEGER,
    "requested_by_id" UUID,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "findings" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "rule_id" VARCHAR(96) NOT NULL,
    "rule_version" INTEGER NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "severity" "FindingSeverity" NOT NULL,
    "confidence" "Confidence" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "impact" TEXT NOT NULL,
    "recommendation" JSONB NOT NULL,
    "script_path" VARCHAR(500),
    "line" INTEGER,
    "status" "FindingStatus" NOT NULL DEFAULT 'OPEN',
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finding_occurrences" (
    "org_id" UUID NOT NULL,
    "finding_id" UUID NOT NULL,
    "audit_run_id" UUID NOT NULL,

    CONSTRAINT "finding_occurrences_pkey" PRIMARY KEY ("finding_id","audit_run_id")
);

-- CreateTable
CREATE TABLE "finding_evidence" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "finding_id" UUID NOT NULL,
    "audit_run_id" UUID NOT NULL,
    "kind" "EvidenceKind" NOT NULL,
    "subject" VARCHAR(500) NOT NULL,
    "line_start" INTEGER,
    "line_end" INTEGER,
    "excerpt" TEXT,
    "observed" VARCHAR(500),
    "expected" VARCHAR(500),

    CONSTRAINT "finding_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finding_status_changes" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "finding_id" UUID NOT NULL,
    "from_status" "FindingStatus" NOT NULL,
    "to_status" "FindingStatus" NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_user_id" UUID,
    "note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finding_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_org_id_status_idx" ON "projects"("org_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "projects_org_id_id_key" ON "projects"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_org_id_roblox_universe_id_key" ON "projects"("org_id", "roblox_universe_id");

-- CreateIndex
CREATE INDEX "source_snapshots_project_id_created_at_idx" ON "source_snapshots"("project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "source_snapshots_org_id_id_key" ON "source_snapshots"("org_id", "id");

-- CreateIndex
CREATE INDEX "audit_runs_project_id_created_at_idx" ON "audit_runs"("project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "audit_runs_org_id_id_key" ON "audit_runs"("org_id", "id");

-- CreateIndex
CREATE INDEX "findings_org_id_project_id_status_severity_idx" ON "findings"("org_id", "project_id", "status", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "findings_org_id_id_key" ON "findings"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "findings_project_id_fingerprint_key" ON "findings"("project_id", "fingerprint");

-- CreateIndex
CREATE INDEX "finding_occurrences_audit_run_id_idx" ON "finding_occurrences"("audit_run_id");

-- CreateIndex
CREATE INDEX "finding_evidence_finding_id_audit_run_id_idx" ON "finding_evidence"("finding_id", "audit_run_id");

-- CreateIndex
CREATE INDEX "finding_evidence_audit_run_id_idx" ON "finding_evidence"("audit_run_id");

-- CreateIndex
CREATE INDEX "finding_status_changes_finding_id_created_at_idx" ON "finding_status_changes"("finding_id", "created_at");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_snapshots" ADD CONSTRAINT "source_snapshots_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_org_id_source_snapshot_id_fkey" FOREIGN KEY ("org_id", "source_snapshot_id") REFERENCES "source_snapshots"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "findings" ADD CONSTRAINT "findings_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finding_occurrences" ADD CONSTRAINT "finding_occurrences_org_id_finding_id_fkey" FOREIGN KEY ("org_id", "finding_id") REFERENCES "findings"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finding_occurrences" ADD CONSTRAINT "finding_occurrences_org_id_audit_run_id_fkey" FOREIGN KEY ("org_id", "audit_run_id") REFERENCES "audit_runs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finding_evidence" ADD CONSTRAINT "finding_evidence_org_id_finding_id_fkey" FOREIGN KEY ("org_id", "finding_id") REFERENCES "findings"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finding_evidence" ADD CONSTRAINT "finding_evidence_org_id_audit_run_id_fkey" FOREIGN KEY ("org_id", "audit_run_id") REFERENCES "audit_runs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finding_status_changes" ADD CONSTRAINT "finding_status_changes_org_id_finding_id_fkey" FOREIGN KEY ("org_id", "finding_id") REFERENCES "findings"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- Hand-written SQL (not expressible in Prisma schema). Keep below generated SQL.
-- ─────────────────────────────────────────────────────────────────────────────

-- Row-level security for tenant tables. Queries must set app.org_id for the current
-- transaction (`SELECT set_config('app.org_id', <uuid>, true)`), which `withTenant` does.
-- Without it, current_setting returns NULL, the comparison is NULL and no rows match.
-- FORCE applies the policies to the table owner too; only superusers and BYPASSRLS roles
-- skip them, and the application refuses to run as either in production.
CREATE FUNCTION "app_current_org_id"() RETURNS uuid
  LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.org_id', true), '')::uuid
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'projects', 'source_snapshots', 'audit_runs', 'findings',
    'finding_occurrences', 'finding_evidence', 'finding_status_changes'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())',
      t
    );
  END LOOP;
END
$$;

-- Default privileges from the previous migration cover these tables; grant explicitly too so
-- databases created before that migration ran are consistent.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "projects", "source_snapshots", "audit_runs", "findings",
      "finding_occurrences", "finding_evidence", "finding_status_changes"
    TO luaflow_app;
    GRANT EXECUTE ON FUNCTION "app_current_org_id"() TO luaflow_app;
    -- Status history is append-only for the application.
    REVOKE UPDATE, DELETE ON "finding_status_changes" FROM luaflow_app;
  END IF;
END
$$;

ALTER TABLE "projects" ADD CONSTRAINT "projects_universe_id_positive_chk"
  CHECK ("roblox_universe_id" IS NULL OR "roblox_universe_id" > 0);
ALTER TABLE "source_snapshots" ADD CONSTRAINT "source_snapshots_sha256_hex_chk"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "findings" ADD CONSTRAINT "findings_seen_order_chk"
  CHECK ("last_seen_at" >= "first_seen_at");
