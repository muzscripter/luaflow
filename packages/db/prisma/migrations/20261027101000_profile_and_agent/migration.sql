-- CreateEnum
CREATE TYPE "AgentTone" AS ENUM ('CONCISE', 'BALANCED', 'DETAILED');

-- AlterTable
ALTER TABLE "member_preferences" ADD COLUMN     "agent_instructions" VARCHAR(1000),
ADD COLUMN     "agent_name" VARCHAR(40),
ADD COLUMN     "agent_project_id" UUID,
ADD COLUMN     "agent_tone" "AgentTone" NOT NULL DEFAULT 'BALANCED';

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "title" VARCHAR(60);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "username" VARCHAR(32);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- AddForeignKey
ALTER TABLE "member_preferences" ADD CONSTRAINT "member_preferences_org_id_agent_project_id_fkey" FOREIGN KEY ("org_id", "agent_project_id") REFERENCES "projects"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Hand-written: usernames are lowercase handles, so uniqueness is case-free by construction.
ALTER TABLE "users" ADD CONSTRAINT "users_username_chk" CHECK (
  "username" IS NULL OR "username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
);
