-- CreateEnum
CREATE TYPE "ExperienceCandidateSource" AS ENUM ('STUDIO', 'MCP');

-- CreateEnum
CREATE TYPE "ExperienceCandidateStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DISMISSED');

-- AlterTable
ALTER TABLE "studio_pairings" ADD COLUMN     "universe_id" BIGINT;

-- CreateTable
CREATE TABLE "experience_candidates" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "source" "ExperienceCandidateSource" NOT NULL,
    "source_label" VARCHAR(100) NOT NULL,
    "place_id" BIGINT,
    "universe_id" BIGINT,
    "name" VARCHAR(100) NOT NULL,
    "icon_url" VARCHAR(500),
    "steps" JSONB NOT NULL DEFAULT '[]',
    "status" "ExperienceCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "proposed_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "project_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "experience_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "experience_candidates_org_id_status_updated_at_idx" ON "experience_candidates"("org_id", "status", "updated_at");

-- CreateIndex
CREATE INDEX "experience_candidates_org_id_universe_id_idx" ON "experience_candidates"("org_id", "universe_id");

-- CreateIndex
CREATE UNIQUE INDEX "experience_candidates_org_id_id_key" ON "experience_candidates"("org_id", "id");

-- AddForeignKey
ALTER TABLE "experience_candidates" ADD CONSTRAINT "experience_candidates_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "experience_candidates" ADD CONSTRAINT "experience_candidates_decided_chk" CHECK (
  ("status" = 'PENDING' AND "decided_at" IS NULL AND "decided_by_id" IS NULL)
  OR ("status" <> 'PENDING' AND "decided_at" IS NOT NULL AND "decided_by_id" IS NOT NULL)
);
ALTER TABLE "experience_candidates" ADD CONSTRAINT "experience_candidates_accepted_chk" CHECK (
  "status" <> 'ACCEPTED' OR "project_id" IS NOT NULL
);

ALTER TABLE "experience_candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "experience_candidates" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "experience_candidates"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "experience_candidates" TO luaflow_app;
  END IF;
END
$$;
