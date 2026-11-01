-- CreateTable
CREATE TABLE "cli_chat_continuations" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "history_hash" BYTEA NOT NULL,
    "tool_use_ids" VARCHAR(100)[],
    "steps" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cli_chat_continuations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cli_chat_continuations_org_id_expires_at_idx" ON "cli_chat_continuations"("org_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "cli_chat_continuations_token_hash_key" ON "cli_chat_continuations"("token_hash");

-- AddForeignKey
ALTER TABLE "cli_chat_continuations" ADD CONSTRAINT "cli_chat_continuations_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: tenant isolation, sanity limits and the application role's privileges.
ALTER TABLE "cli_chat_continuations" ADD CONSTRAINT "cli_chat_continuations_steps_check" CHECK ("steps" >= 0);
ALTER TABLE "cli_chat_continuations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cli_chat_continuations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cli_chat_continuations"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "cli_chat_continuations" TO luaflow_app;
  END IF;
END
$$;
