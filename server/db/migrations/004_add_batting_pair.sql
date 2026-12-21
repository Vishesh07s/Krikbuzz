ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS striker_index SMALLINT CHECK (striker_index BETWEEN 0 AND 10),
  ADD COLUMN IF NOT EXISTS non_striker_index SMALLINT CHECK (non_striker_index BETWEEN 0 AND 10);
