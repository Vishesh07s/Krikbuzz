-- Existing balls remain replayable. Player state is recorded for new deliveries.
ALTER TABLE balls
  ADD COLUMN roster_version SMALLINT,
  ADD COLUMN next_striker_index SMALLINT,
  ADD COLUMN next_non_striker_index SMALLINT;
