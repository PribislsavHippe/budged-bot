-- Keep the time a specific day was requested, not the last edit to the reply.
BEGIN;

ALTER TABLE day_off_requests
  ADD COLUMN requested_at_by_day jsonb NOT NULL DEFAULT '{}'
  CHECK (jsonb_typeof(requested_at_by_day) = 'object');

CREATE FUNCTION remember_day_off_request_times() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  old_days jsonb := '[]';
  old_times jsonb := '{}';
  recorded_at timestamptz := statement_timestamp();
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_days := OLD.days || OLD.desired_days;
    old_times := OLD.requested_at_by_day;
  END IF;

  -- Unchanged legacy dates have no known time. Changing the type of the
  -- same request is not a new request; removing it drops its timestamp.
  NEW.requested_at_by_day := (
    SELECT COALESCE(jsonb_object_agg(day,
      CASE WHEN old_days ? day THEN old_times->day ELSE to_jsonb(recorded_at) END
    ) FILTER (WHERE NOT (old_days ? day) OR old_times ? day), '{}')
    FROM jsonb_array_elements_text(NEW.days || NEW.desired_days) AS active(day)
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION remember_day_off_request_times() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER remember_day_off_request_times
BEFORE INSERT OR UPDATE OF days, desired_days ON day_off_requests
FOR EACH ROW EXECUTE FUNCTION remember_day_off_request_times();

NOTIFY pgrst, 'reload schema';
COMMIT;
