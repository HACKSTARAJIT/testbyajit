ALTER TABLE public.test_attempts ADD COLUMN question_timings jsonb;
COMMENT ON COLUMN public.test_attempts.question_timings IS 'Per stable question ID: active accumulated milliseconds and visits; NULL means timing was not recorded.';
CREATE OR REPLACE FUNCTION public.merge_attempt_question_timings() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE merged jsonb := coalesce(OLD.question_timings, '{}'::jsonb); item record; prior jsonb;
BEGIN
  IF NEW.question_timings IS NULL THEN NEW.question_timings := OLD.question_timings; RETURN NEW; END IF;
  IF jsonb_typeof(NEW.question_timings) <> 'object' THEN RAISE EXCEPTION 'Question timings must be an object'; END IF;
  FOR item IN SELECT key, value FROM jsonb_each(NEW.question_timings) LOOP
    IF jsonb_typeof(item.value) <> 'object' OR jsonb_typeof(item.value->'milliseconds') IS DISTINCT FROM 'number' OR jsonb_typeof(item.value->'visits') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid question timing record'; END IF;
    IF (item.value->>'milliseconds')::numeric < 0 OR (item.value->>'visits')::numeric < 0 THEN RAISE EXCEPTION 'Question timings cannot be negative'; END IF;
    prior := merged->item.key;
    merged := jsonb_set(merged, ARRAY[item.key], jsonb_build_object('milliseconds', greatest(coalesce((prior->>'milliseconds')::numeric, 0), (item.value->>'milliseconds')::numeric), 'visits', greatest(coalesce((prior->>'visits')::numeric, 0), (item.value->>'visits')::numeric)));
  END LOOP;
  NEW.question_timings := merged;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merge_attempt_question_timings BEFORE UPDATE ON public.test_attempts FOR EACH ROW EXECUTE FUNCTION public.merge_attempt_question_timings();