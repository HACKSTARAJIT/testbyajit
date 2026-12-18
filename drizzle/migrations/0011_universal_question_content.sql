CREATE TABLE public.question_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  title text,
  content jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX question_groups_test_id_idx ON public.question_groups (test_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.question_groups TO authenticated;
GRANT ALL ON public.question_groups TO service_role;
ALTER TABLE public.question_groups ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.questions
  ADD COLUMN content jsonb,
  ADD COLUMN group_id uuid REFERENCES public.question_groups(id) ON DELETE SET NULL;
CREATE INDEX questions_group_id_idx ON public.questions (group_id) WHERE group_id IS NOT NULL;
COMMENT ON COLUMN public.questions.content IS 'Optional rich content blocks {v, question, options{A..D}, explanation}; NULL = plain text question';

CREATE POLICY "View shared material with attempt or admin" ON public.question_groups
  FOR SELECT TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR test_id IN (SELECT ta.test_id FROM public.test_attempts ta WHERE ta.user_id = (select auth.uid()))
    OR id IN (SELECT q.group_id FROM public.questions q JOIN public.wrong_questions wq ON wq.question_id = q.id WHERE wq.user_id = (select auth.uid()) AND q.group_id IS NOT NULL)
  );
CREATE POLICY "Admins insert shared material" ON public.question_groups
  FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins update shared material" ON public.question_groups
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins delete shared material" ON public.question_groups
  FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE TRIGGER question_groups_updated_at BEFORE UPDATE ON public.question_groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Question media read for admins or attempted tests" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'question-media'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR EXISTS (SELECT 1 FROM public.test_attempts ta WHERE ta.user_id = auth.uid() AND ta.test_id::text = (storage.foldername(name))[1])
    )
  );
CREATE POLICY "Admins upload question media" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'question-media' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins update question media" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'question-media' AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (bucket_id = 'question-media' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins delete question media" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'question-media' AND public.has_role(auth.uid(), 'admin'::public.app_role));