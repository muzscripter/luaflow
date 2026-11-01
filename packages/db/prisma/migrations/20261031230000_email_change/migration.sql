-- Change email while signed in: a single-use link sent to the new address.
-- Additive only: a new enum value and a nullable column on user_tokens.

-- AlterEnum
ALTER TYPE "UserTokenPurpose" ADD VALUE 'EMAIL_CHANGE';

-- AlterTable
ALTER TABLE "user_tokens" ADD COLUMN     "new_email" VARCHAR(320);

-- Only email-change tokens carry an address, and they always do.
ALTER TABLE "user_tokens" ADD CONSTRAINT "user_tokens_new_email_purpose_check"
  CHECK (("purpose"::text = 'EMAIL_CHANGE') = ("new_email" IS NOT NULL));
