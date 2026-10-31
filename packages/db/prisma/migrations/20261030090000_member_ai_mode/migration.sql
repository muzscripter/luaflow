-- The CLI AI mode toggle (shiplua ai use own|credits, and on the dashboard).
-- CreateEnum
CREATE TYPE "AiMode" AS ENUM ('CREDITS', 'OWN');

-- AlterTable
ALTER TABLE "member_preferences" ADD COLUMN     "ai_mode" "AiMode" NOT NULL DEFAULT 'CREDITS';

