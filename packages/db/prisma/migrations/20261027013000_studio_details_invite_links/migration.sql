-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "description" VARCHAR(500),
ADD COLUMN     "icon_updated_at" TIMESTAMPTZ(3),
ADD COLUMN     "roblox_group_id" BIGINT;

-- CreateTable
CREATE TABLE "org_icons" (
    "org_id" UUID NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "bytes" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "org_icons_pkey" PRIMARY KEY ("org_id")
);

-- CreateTable
CREATE TABLE "invite_links" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "role" "OrgRole" NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "created_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "max_uses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invite_links_org_id_created_at_idx" ON "invite_links"("org_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "invite_links_token_hash_key" ON "invite_links"("token_hash");

-- AddForeignKey
ALTER TABLE "org_icons" ADD CONSTRAINT "org_icons_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: checks and grants. Icons are read with the org already resolved; invite links are
-- looked up by token hash before the workspace is known, so neither table uses row-level security
-- (like invitations and agent_tokens). Every read re-checks membership in the service.
ALTER TABLE "org_icons" ADD CONSTRAINT "org_icons_size_chk" CHECK (octet_length("bytes") BETWEEN 1 AND 524288);
ALTER TABLE "org_icons" ADD CONSTRAINT "org_icons_type_chk" CHECK ("content_type" IN ('image/png', 'image/jpeg', 'image/webp'));
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_roblox_group_chk" CHECK ("roblox_group_id" IS NULL OR "roblox_group_id" > 0);
ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_expiry_chk" CHECK ("expires_at" > "created_at");
ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_uses_chk" CHECK ("uses" >= 0 AND ("max_uses" IS NULL OR "max_uses" >= 1));
-- Owners are added only by ownership transfer, never by a link anyone can forward.
ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_role_chk" CHECK ("role" <> 'OWNER');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "org_icons", "invite_links" TO luaflow_app;
  END IF;
END
$$;
