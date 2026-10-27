-- Who owns each experience on Roblox, read during connection discovery. Tells members who has
-- to approve analytics access: the owning account, or an admin of the owning group.
ALTER TABLE "projects" ADD COLUMN "roblox_owner_kind" VARCHAR(10),
ADD COLUMN "roblox_owner_id" BIGINT;
