CREATE TABLE chat_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500 AND btrim(text) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX chat_messages_match_id_idx ON chat_messages (match_id, id DESC);
