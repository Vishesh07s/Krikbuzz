CREATE TABLE predictions (
  match_id TEXT NOT NULL REFERENCES matches(id),
  round_id INTEGER NOT NULL CHECK (round_id > 0),
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over INTEGER NOT NULL CHECK (over > 0),
  user_id INTEGER NOT NULL REFERENCES users(id),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points INTEGER CHECK (points IN (0, 3, 10)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, round_id, innings, over, user_id)
);
