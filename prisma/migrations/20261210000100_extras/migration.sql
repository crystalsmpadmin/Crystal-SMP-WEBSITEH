-- Optional extras: daily reward and player-to-player payments get their own ledger types.
ALTER TYPE "tx_type" ADD VALUE 'DAILY';
ALTER TYPE "tx_type" ADD VALUE 'TRANSFER';

-- One row per player: when they last claimed the daily reward and how long the streak is.
CREATE TABLE "daily_claims" (
  "mc_account_id" UUID NOT NULL,
  "last_day" VARCHAR(10) NOT NULL,
  "streak" INTEGER NOT NULL DEFAULT 1,
  "total_claims" INTEGER NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "daily_claims_pkey" PRIMARY KEY ("mc_account_id"),
  CONSTRAINT "daily_claims_account_fkey" FOREIGN KEY ("mc_account_id") REFERENCES "minecraft_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
