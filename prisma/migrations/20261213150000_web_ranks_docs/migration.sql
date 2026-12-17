-- Website ranks (badges shown on profiles, given with /tokens admin webrank give) and documents written by admins.
CREATE TABLE "web_ranks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(32) NOT NULL,
    "display" VARCHAR(120) NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "staff" BOOLEAN NOT NULL DEFAULT false,
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "web_ranks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "web_ranks_name_key" ON "web_ranks"("name");

CREATE TABLE "user_web_ranks" (
    "user_id" UUID NOT NULL,
    "web_rank_id" UUID NOT NULL,
    "given_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "given_by" VARCHAR(64),
    CONSTRAINT "user_web_ranks_pkey" PRIMARY KEY ("user_id", "web_rank_id")
);
ALTER TABLE "user_web_ranks" ADD CONSTRAINT "user_web_ranks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_web_ranks" ADD CONSTRAINT "user_web_ranks_web_rank_id_fkey" FOREIGN KEY ("web_rank_id") REFERENCES "web_ranks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- "admin" is not stored here: it is the website's admin role. "staff" is a normal rank that happens to count as staff.
INSERT INTO "web_ranks" ("name", "display", "priority", "staff", "builtin") VALUES ('staff', '<gold>Staff', 50, true, true);

CREATE TABLE "custom_docs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(40) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "body" TEXT NOT NULL,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "custom_docs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "custom_docs_slug_key" ON "custom_docs"("slug");
