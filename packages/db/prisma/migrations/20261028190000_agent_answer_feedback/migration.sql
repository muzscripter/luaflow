-- Thumbs on conversation answers, with a snapshot of the turn for admin review.
CREATE TABLE "agent_answer_feedback" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "conversation_id" UUID,
    "message_id" UUID,
    "user_id" UUID NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" VARCHAR(2000),
    "transcript" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_answer_feedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_answer_feedback_rating_check" CHECK ("rating" IN (1, -1))
);

CREATE UNIQUE INDEX "agent_answer_feedback_org_id_run_id_user_id_key" ON "agent_answer_feedback"("org_id", "run_id", "user_id");
CREATE INDEX "agent_answer_feedback_org_id_created_at_idx" ON "agent_answer_feedback"("org_id", "created_at" DESC);
CREATE INDEX "agent_answer_feedback_rating_created_at_idx" ON "agent_answer_feedback"("rating", "created_at" DESC);

ALTER TABLE "agent_answer_feedback" ADD CONSTRAINT "agent_answer_feedback_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_answer_feedback" ADD CONSTRAINT "agent_answer_feedback_org_id_run_id_fkey" FOREIGN KEY ("org_id", "run_id") REFERENCES "agent_runs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_answer_feedback" ADD CONSTRAINT "agent_answer_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
