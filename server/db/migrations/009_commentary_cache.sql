CREATE TABLE commentary_templates (
  outcome TEXT PRIMARY KEY,
  choice TEXT NOT NULL CHECK (choice IN ('action', 'matchup', 'score'))
);

CREATE TABLE commentary_usage (
  usage_day DATE PRIMARY KEY,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 1 AND 50)
);
