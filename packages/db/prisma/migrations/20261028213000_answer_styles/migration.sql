-- Answer styles replace Short / Balanced / Thorough with Understanding / Professional / Scientist / Learning.
CREATE TYPE "AgentTone_new" AS ENUM ('UNDERSTANDING', 'PROFESSIONAL', 'SCIENTIST', 'LEARNING');

ALTER TABLE "member_preferences"
  ALTER COLUMN "agent_tone" DROP DEFAULT;

ALTER TABLE "member_preferences"
  ALTER COLUMN "agent_tone" TYPE "AgentTone_new"
  USING (
    CASE "agent_tone"::text
      WHEN 'CONCISE' THEN 'PROFESSIONAL'::"AgentTone_new"
      WHEN 'BALANCED' THEN 'PROFESSIONAL'::"AgentTone_new"
      WHEN 'DETAILED' THEN 'LEARNING'::"AgentTone_new"
      WHEN 'UNDERSTANDING' THEN 'UNDERSTANDING'::"AgentTone_new"
      WHEN 'PROFESSIONAL' THEN 'PROFESSIONAL'::"AgentTone_new"
      WHEN 'SCIENTIST' THEN 'SCIENTIST'::"AgentTone_new"
      WHEN 'LEARNING' THEN 'LEARNING'::"AgentTone_new"
      ELSE 'PROFESSIONAL'::"AgentTone_new"
    END
  );

DROP TYPE "AgentTone";
ALTER TYPE "AgentTone_new" RENAME TO "AgentTone";

ALTER TABLE "member_preferences"
  ALTER COLUMN "agent_tone" SET DEFAULT 'PROFESSIONAL'::"AgentTone";
