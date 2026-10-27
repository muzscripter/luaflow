-- When a revoked or expired token is still being sent, remember it so the AI tools page can tell the
-- person which client to remove it from.
ALTER TABLE "agent_tokens" ADD COLUMN "last_rejected_at" TIMESTAMPTZ(3);
