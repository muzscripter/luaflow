ALTER TABLE access_invites ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE access_invite_uses ADD COLUMN credits INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN credits_org_id UUID;
ALTER TABLE access_invites ADD CONSTRAINT access_invites_credits_check CHECK (credits BETWEEN 0 AND 1000000);
ALTER TABLE access_invite_uses ADD CONSTRAINT access_invite_uses_credits_check CHECK (credits BETWEEN 0 AND 1000000);
ALTER TABLE access_invites ADD COLUMN org_id UUID,
  ADD COLUMN role "OrgRole" NOT NULL DEFAULT 'DEVELOPER';
ALTER TABLE access_invite_uses ADD COLUMN target_org_id UUID;
ALTER TABLE access_invites ADD CONSTRAINT access_invites_non_owner_role CHECK (role <> 'OWNER');
