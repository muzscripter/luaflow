-- Hand-written: 20261028190000 created agent_answer_feedback with org_id but
-- omitted tenant RLS. Enable + force the standard isolation policy so the table
-- is covered by rls.int.test.ts like other org-scoped agent tables.
ALTER TABLE "agent_answer_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_answer_feedback" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_answer_feedback"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_answer_feedback" TO luaflow_app;
  END IF;
END
$$;
