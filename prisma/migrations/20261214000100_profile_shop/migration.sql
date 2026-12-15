-- Profile shop: cosmetic badges and effects that players buy for their profile with tokens.
ALTER TYPE "tx_type" ADD VALUE 'PROFILE_SHOP';

CREATE TABLE "profile_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(12) NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(48) NOT NULL,
    "description" VARCHAR(160) NOT NULL DEFAULT '',
    "icon" VARCHAR(16),
    "color" VARCHAR(9),
    "style" VARCHAR(24),
    "price" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "profile_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "profile_items_slug_key" ON "profile_items"("slug");

CREATE TABLE "user_profile_items" (
    "user_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "price_paid" INTEGER NOT NULL,
    "equipped" BOOLEAN NOT NULL DEFAULT false,
    "bought_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_profile_items_pkey" PRIMARY KEY ("user_id", "item_id")
);
ALTER TABLE "user_profile_items" ADD CONSTRAINT "user_profile_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_profile_items" ADD CONSTRAINT "user_profile_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "profile_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "profile_items" ("kind", "slug", "name", "description", "icon", "color", "style", "price", "sort_order") VALUES
  ('BADGE', 'badge-star', 'Rising Star', 'A shiny star next to your name.', '⭐', '#facc15', NULL, 25, 0),
  ('BADGE', 'badge-flame', 'On Fire', 'For players who are always up to something.', '🔥', '#f97316', NULL, 40, 10),
  ('BADGE', 'badge-fan', 'Fan Favourite', 'Everybody loves a good profile.', '💖', '#ec4899', NULL, 40, 20),
  ('BADGE', 'badge-warrior', 'Warrior', 'Crossed swords for the fighters.', '⚔️', '#ef4444', NULL, 60, 30),
  ('BADGE', 'badge-miner', 'Miner', 'Pickaxe for the diggers.', '⛏️', '#a8a29e', NULL, 60, 40),
  ('BADGE', 'badge-lucky', 'Lucky', 'A four-leaf clover.', '🍀', '#22c55e', NULL, 70, 50),
  ('BADGE', 'badge-rocket', 'Sky High', 'Aim higher.', '🚀', '#60a5fa', NULL, 80, 60),
  ('BADGE', 'badge-ghost', 'Spooky', 'Boo!', '👻', '#a78bfa', NULL, 50, 70),
  ('BADGE', 'badge-diamond', 'Diamond', 'Only the shiniest.', '💎', '#22d3ee', NULL, 120, 80),
  ('BADGE', 'badge-crown', 'Royalty', 'The big one.', '👑', '#eab308', NULL, 150, 90),
  ('NAME', 'name-glow', 'Soft glow', 'Your name gets a gentle glow.', NULL, NULL, 'glow', 80, 100),
  ('NAME', 'name-ice', 'Frost', 'A cold, crisp shimmer.', NULL, NULL, 'ice', 150, 110),
  ('NAME', 'name-glitch', 'Glitch', 'Flickers like a broken screen.', NULL, NULL, 'glitch', 180, 120),
  ('NAME', 'name-rainbow', 'Rainbow', 'Colours flowing through your name.', NULL, NULL, 'rainbow', 200, 130),
  ('NAME', 'name-neon', 'Neon sign', 'Buzzing neon lights.', NULL, NULL, 'neon', 220, 140),
  ('NAME', 'name-gold', 'Golden shimmer', 'A slow golden shine.', NULL, NULL, 'gold', 250, 150),
  ('NAME', 'name-fire', 'Inferno', 'Flames in your name.', NULL, NULL, 'fire', 250, 160),
  ('BANNER', 'banner-snow', 'Snowfall', 'Snow drifting over your banner.', NULL, NULL, 'snow', 120, 170),
  ('BANNER', 'banner-confetti', 'Party', 'Confetti drifting across the banner.', NULL, NULL, 'confetti', 140, 180),
  ('BANNER', 'banner-sparkles', 'Sparkles', 'Twinkling stars.', NULL, NULL, 'sparkles', 150, 190),
  ('BANNER', 'banner-waves', 'Ocean waves', 'Slow rolling waves.', NULL, NULL, 'waves', 160, 200),
  ('BANNER', 'banner-embers', 'Embers', 'Glowing sparks rise up.', NULL, NULL, 'embers', 180, 210),
  ('BANNER', 'banner-matrix', 'Code rain', 'Falling green code.', NULL, NULL, 'matrix', 200, 220),
  ('BANNER', 'banner-aurora', 'Aurora', 'Northern lights over your banner.', NULL, NULL, 'aurora', 300, 230),
  ('FRAME', 'frame-gold', 'Gold ring', 'A warm golden outline.', NULL, NULL, 'gold', 100, 240),
  ('FRAME', 'frame-pulse', 'Pulse', 'A soft pulsing ring.', NULL, NULL, 'pulse', 120, 250),
  ('FRAME', 'frame-neon', 'Neon ring', 'Cyan and pink glow.', NULL, NULL, 'neon', 160, 260),
  ('FRAME', 'frame-rainbow', 'Rainbow ring', 'A spinning rainbow outline.', NULL, NULL, 'rainbow', 200, 270),
  ('FRAME', 'frame-fire', 'Fire ring', 'Burning edges.', NULL, NULL, 'fire', 220, 280);
