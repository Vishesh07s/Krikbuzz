CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  round_id INTEGER NOT NULL DEFAULT 1 CHECK (round_id > 0),
  innings INTEGER NOT NULL DEFAULT 1 CHECK (innings > 0),
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  runs INTEGER NOT NULL DEFAULT 0 CHECK (runs >= 0),
  wickets INTEGER NOT NULL DEFAULT 0 CHECK (wickets BETWEEN 0 AND 10),
  legal_balls INTEGER NOT NULL DEFAULT 0 CHECK (legal_balls >= 0)
);

CREATE TABLE IF NOT EXISTS balls (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seq INTEGER NOT NULL CHECK (seq > 0),
  round_id INTEGER NOT NULL CHECK (round_id > 0),
  innings INTEGER NOT NULL CHECK (innings > 0),
  over INTEGER NOT NULL CHECK (over > 0),
  striker TEXT NOT NULL,
  bowler TEXT NOT NULL,
  batter_runs INTEGER NOT NULL CHECK (batter_runs >= 0),
  extras INTEGER NOT NULL CHECK (extras >= 0),
  is_legal BOOLEAN NOT NULL,
  is_wicket BOOLEAN NOT NULL,
  total_runs INTEGER NOT NULL CHECK (total_runs >= 0),
  total_wickets INTEGER NOT NULL CHECK (total_wickets BETWEEN 0 AND 10),
  total_legal_balls INTEGER NOT NULL CHECK (total_legal_balls >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
