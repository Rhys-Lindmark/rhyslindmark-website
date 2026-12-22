-- Finding "the same scanner" (same day + UA) is what logHit's relabel does, and
-- what backfills do. Without this, a self-joining backfill on 2026-12-20 read
-- 19.9M rows in one run and used up D1's 5M rows/day free limit.
CREATE INDEX IF NOT EXISTS hits_day_ua ON hits(day, ua);
