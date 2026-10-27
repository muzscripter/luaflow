-- CreateTable
CREATE TABLE "inbox_states" (
    "user_id" UUID NOT NULL,
    "item_key" VARCHAR(120) NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inbox_states_pkey" PRIMARY KEY ("user_id","item_key")
);

-- AddForeignKey
ALTER TABLE "inbox_states" ADD CONSTRAINT "inbox_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
