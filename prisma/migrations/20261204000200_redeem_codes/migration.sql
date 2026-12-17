-- Admin-made redeem codes (main currency or an event's currency), reusable by many players up to a limit.
CREATE TABLE "redeem_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(40) NOT NULL,
    "event_id" UUID,
    "amount" INTEGER NOT NULL,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(3),
    "note" VARCHAR(120),
    "created_by" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redeem_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "redeem_codes_code_key" ON "redeem_codes"("code");
CREATE INDEX "redeem_codes_created_at_idx" ON "redeem_codes"("created_at" DESC);

CREATE TABLE "redeem_code_uses" (
    "code_id" UUID NOT NULL,
    "mc_account_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redeem_code_uses_pkey" PRIMARY KEY ("code_id","mc_account_id")
);

ALTER TABLE "redeem_codes" ADD CONSTRAINT "redeem_codes_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "shop_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "redeem_code_uses" ADD CONSTRAINT "redeem_code_uses_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "redeem_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
