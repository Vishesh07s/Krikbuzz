ALTER TABLE matches ADD COLUMN IF NOT EXISTS target_runs INTEGER CHECK (target_runs > 0);
