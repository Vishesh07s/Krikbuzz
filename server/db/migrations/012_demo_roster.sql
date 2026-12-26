-- Existing rounds finish with the original roster. New matches start with IPL players.
ALTER TABLE matches
  ADD COLUMN roster_version INTEGER NOT NULL DEFAULT 1 CHECK (roster_version IN (1, 2));

ALTER TABLE matches ALTER COLUMN roster_version SET DEFAULT 2;
