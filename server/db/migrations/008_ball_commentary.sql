ALTER TABLE balls
  ADD COLUMN commentary_due TIMESTAMPTZ,
  ADD COLUMN commentary_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN commentary TEXT,
  ADD COLUMN commentary_source TEXT CHECK (commentary_source IN ('ai', 'fallback'));

-- Only new deliveries enter the queue. Existing rows keep a NULL due time.
ALTER TABLE balls ALTER COLUMN commentary_due SET DEFAULT now();
CREATE INDEX balls_commentary_pending ON balls (commentary_due)
  WHERE commentary_due IS NOT NULL;
