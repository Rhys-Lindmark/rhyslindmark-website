-- Auto DevRel hit log: one row per request to ai.rhyslindmark.com that is
-- not a static asset. No IPs, no query strings. kind is the coarse class
-- (human, agent, search, crawler, script, unknown); family names the client.
CREATE TABLE IF NOT EXISTS hits (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,          -- unix ms
  day TEXT NOT NULL,            -- YYYY-MM-DD (UTC)
  path TEXT NOT NULL,           -- pathname only
  slug TEXT NOT NULL,           -- first path segment, '' for /
  method TEXT NOT NULL,
  status INTEGER,
  kind TEXT NOT NULL,
  family TEXT NOT NULL,
  ref_host TEXT,                -- referrer hostname, if any
  country TEXT,
  wants_md INTEGER NOT NULL DEFAULT 0, -- Accept asked for text/markdown
  ua TEXT                       -- first 200 chars, for reclassifying later
);
CREATE INDEX IF NOT EXISTS hits_day_slug ON hits(day, slug, kind);
CREATE INDEX IF NOT EXISTS hits_ts ON hits(ts);
