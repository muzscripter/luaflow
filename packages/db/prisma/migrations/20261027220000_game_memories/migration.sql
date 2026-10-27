-- CreateEnum
CREATE TYPE "GameMemoryKind" AS ENUM ('DECISION', 'TRIED', 'AVOID', 'FACT');

-- CreateEnum
CREATE TYPE "GameMemoryStatus" AS ENUM ('SUGGESTED', 'KEPT');

-- CreateTable
CREATE TABLE "game_memories" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "kind" "GameMemoryKind" NOT NULL,
    "text" VARCHAR(300) NOT NULL,
    "status" "GameMemoryStatus" NOT NULL DEFAULT 'SUGGESTED',
    "created_by_id" UUID NOT NULL,
    "agent_run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "game_memories_org_id_project_id_created_at_idx" ON "game_memories"("org_id", "project_id", "created_at");

-- AddForeignKey
ALTER TABLE "game_memories" ADD CONSTRAINT "game_memories_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation and grants.
ALTER TABLE "game_memories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_memories" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "game_memories"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "game_memories" TO luaflow_app;
  END IF;
END
$$;
