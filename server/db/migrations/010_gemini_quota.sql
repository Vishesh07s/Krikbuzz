CREATE TABLE gemini_requests (
  feature TEXT NOT NULL CHECK (feature IN ('ask', 'chat', 'commentary')),
  reserved_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX gemini_requests_time ON gemini_requests (reserved_at);

-- The previous counter recorded only a date. Carry over today's usage conservatively.
INSERT INTO gemini_requests (feature, reserved_at)
SELECT 'commentary', now() FROM commentary_usage, generate_series(1, attempts)
WHERE usage_day = (now() AT TIME ZONE 'America/Los_Angeles')::date;

CREATE FUNCTION reserve_gemini(request_feature TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
DECLARE
  daily_limit INTEGER := CASE request_feature WHEN 'ask' THEN 150 WHEN 'chat' THEN 250 WHEN 'commentary' THEN 50 END;
  current_time_utc TIMESTAMPTZ;
  minute_start TIMESTAMPTZ;
  day_start TIMESTAMPTZ;
  allowed BOOLEAN;
BEGIN
  IF daily_limit IS NULL THEN RETURN false; END IF;
  -- Serialize the check and reservation, releasing the lock before the HTTP call.
  PERFORM pg_advisory_xact_lock(739228, 3);
  current_time_utc := clock_timestamp();
  minute_start := current_time_utc - interval '60 seconds';
  day_start := date_trunc('day', current_time_utc, 'America/Los_Angeles');

  SELECT count(*) FILTER (WHERE reserved_at > minute_start) < 15
    AND count(*) FILTER (WHERE feature = request_feature AND reserved_at >= day_start) < daily_limit
    AND (request_feature <> 'commentary' OR
      count(*) FILTER (WHERE feature = 'commentary' AND reserved_at > minute_start) < 8)
  INTO allowed
  FROM gemini_requests WHERE reserved_at >= least(day_start, minute_start);

  IF allowed THEN
    INSERT INTO gemini_requests VALUES (request_feature, current_time_utc);
  END IF;
  RETURN allowed;
END;
$$;
