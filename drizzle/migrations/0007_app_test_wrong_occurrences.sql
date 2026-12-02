CREATE TABLE public.app_test_wrong_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  question_id uuid NOT NULL,
  test_id uuid NOT NULL,
  attempt_id uuid NOT NULL REFERENCES public.test_attempts(id) ON DELETE CASCADE,
  selected_option text,
  correct_option text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);
CREATE INDEX app_test_wrong_occ_user_q_idx ON public.app_test_wrong_occurrences(user_id, question_id);
GRANT SELECT ON public.app_test_wrong_occurrences TO authenticated;
GRANT ALL ON public.app_test_wrong_occurrences TO service_role;
ALTER TABLE public.app_test_wrong_occurrences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own wrong occurrences" ON public.app_test_wrong_occurrences
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.record_app_test_wrong_occurrences()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
    INSERT INTO public.app_test_wrong_occurrences(user_id, question_id, test_id, attempt_id, selected_option, correct_option, occurred_at)
    SELECT NEW.user_id, q.id, NEW.test_id, NEW.id, a.value, q.correct_option, COALESCE(NEW.updated_at, now())
    FROM jsonb_each_text(COALESCE(NEW.answers, '{}'::jsonb)) a
    JOIN public.questions q ON q.id::text = a.key
    WHERE a.value IS NOT NULL AND a.value <> '' AND q.correct_option IS NOT NULL
      AND upper(a.value) <> upper(q.correct_option)
    ON CONFLICT (attempt_id, question_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_app_test_wrong_occurrences() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER test_attempts_record_wrong_occurrences
AFTER INSERT OR UPDATE OF status ON public.test_attempts
FOR EACH ROW EXECUTE FUNCTION public.record_app_test_wrong_occurrences();

INSERT INTO public.app_test_wrong_occurrences(user_id, question_id, test_id, attempt_id, selected_option, correct_option, occurred_at)
SELECT t.user_id, q.id, t.test_id, t.id, a.value, q.correct_option, t.updated_at
FROM public.test_attempts t
CROSS JOIN LATERAL jsonb_each_text(COALESCE(t.answers, '{}'::jsonb)) a
JOIN public.questions q ON q.id::text = a.key
WHERE t.status = 'completed' AND a.value IS NOT NULL AND a.value <> ''
  AND q.correct_option IS NOT NULL AND upper(a.value) <> upper(q.correct_option)
ON CONFLICT (attempt_id, question_id) DO NOTHING;