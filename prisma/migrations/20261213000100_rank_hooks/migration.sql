-- Rank automation: an optional tab-list prefix per rank (used by the {prefix} placeholder of the TAB commands).
ALTER TABLE "ranks" ADD COLUMN "tab_prefix" VARCHAR(120);
