-- AlterTable
ALTER TABLE "experiments" ADD COLUMN     "playbook_ref" VARCHAR(80),
ADD COLUMN     "proposal_pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "proposed_by" VARCHAR(100);

-- Hand-written: a pending AI draft always says who proposed it.
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_proposal_chk"
  CHECK (NOT "proposal_pending" OR "proposed_by" IS NOT NULL);
