-- CreateEnum
CREATE TYPE "ProjectDiscoverySource" AS ENUM ('STUDIO', 'MCP', 'CONNECTION');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "discovered_at" TIMESTAMPTZ(3),
ADD COLUMN     "discovered_label" VARCHAR(100),
ADD COLUMN     "discovered_via" "ProjectDiscoverySource";

-- Hand-written: a label only makes sense with a source, and both come with a time.
ALTER TABLE "projects" ADD CONSTRAINT "projects_discovery_chk"
  CHECK ((discovered_via IS NULL AND discovered_label IS NULL AND discovered_at IS NULL)
      OR (discovered_via IS NOT NULL AND discovered_at IS NOT NULL));

-- Platform admins count Roblox-authorized OAuth users (the private app's 10-user cap) across
-- studios. Read-only, and only inside withPlatformAdmin (see 20261027070000_billing_credits).
CREATE POLICY platform_admin_read ON "connections" FOR SELECT USING (app_platform_admin());
