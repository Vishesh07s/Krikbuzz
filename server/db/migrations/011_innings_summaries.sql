CREATE TABLE innings_summaries (
  match_id TEXT NOT NULL,
  round_id INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  final_seq INTEGER NOT NULL,
  target_runs INTEGER,
  due_at TIMESTAMPTZ DEFAULT now(),
  attempts INTEGER NOT NULL DEFAULT 0,
  recap JSONB,
  PRIMARY KEY (match_id, round_id, innings),
  FOREIGN KEY (match_id, final_seq) REFERENCES balls(match_id, seq)
);

CREATE INDEX innings_summaries_due_idx ON innings_summaries (due_at) WHERE due_at IS NOT NULL;
