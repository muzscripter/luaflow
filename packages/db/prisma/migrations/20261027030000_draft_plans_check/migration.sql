-- Plans create a release or an event, not one task, so only task and task-update drafts point at
-- a task once accepted.
ALTER TABLE "task_drafts" DROP CONSTRAINT "task_drafts_task_chk";
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_task_chk" CHECK (
  CASE
    WHEN "kind" IN ('TASK', 'TASK_UPDATE') THEN ("status" = 'ACCEPTED') = ("task_id" IS NOT NULL)
    ELSE "task_id" IS NULL
  END
);
