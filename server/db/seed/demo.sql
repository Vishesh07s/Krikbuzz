INSERT INTO matches (id)
VALUES ('demo')
ON CONFLICT (id) DO NOTHING;
