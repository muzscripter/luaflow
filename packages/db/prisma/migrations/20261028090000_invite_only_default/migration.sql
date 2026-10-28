-- Close registration on rollout. Admins can explicitly reopen it from Access settings.
INSERT INTO "feature_flags" ("key", "enabled", "updated_at") VALUES ('invite_only', true, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET "enabled" = true, "updated_at" = CURRENT_TIMESTAMP;
