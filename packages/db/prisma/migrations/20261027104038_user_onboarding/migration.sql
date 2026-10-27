-- AlterTable
ALTER TABLE "users" ADD COLUMN     "job_role" VARCHAR(32),
ADD COLUMN     "onboarded_at" TIMESTAMPTZ(3),
ADD COLUMN     "product_news" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "start_with" VARCHAR(32);

-- Hand-written: people who signed up before this screen existed have already found their way
-- around, so they are not sent back through "Let's get to know you".
UPDATE "users" SET "onboarded_at" = "created_at" WHERE "onboarded_at" IS NULL;

ALTER TABLE "users" ADD CONSTRAINT "users_job_role_check" CHECK (
  "job_role" IS NULL OR "job_role" IN ('developer', 'designer', 'analyst', 'marketing', 'publishing', 'founder', 'other')
);
ALTER TABLE "users" ADD CONSTRAINT "users_start_with_check" CHECK (
  "start_with" IS NULL OR "start_with" IN ('analytics', 'code', 'liveops', 'agent')
);
