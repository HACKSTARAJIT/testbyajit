ALTER TABLE public.pdfs ADD COLUMN IF NOT EXISTS archived_at timestamptz;
DROP POLICY "Authenticated view pdfs" ON public.pdfs;
CREATE POLICY "Authenticated view pdfs" ON public.pdfs FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR (archived_at IS NULL AND (select public.has_role((select auth.uid()), 'student'))));
CREATE INDEX IF NOT EXISTS pdfs_content_listing_idx ON public.pdfs(subject_id, chapter_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS tests_content_listing_idx ON public.tests(subject_id, chapter_id, created_at DESC, id);
CREATE OR REPLACE FUNCTION public.admin_save_content_test(p_test_id uuid, p_title text, p_description text, p_published boolean, p_questions jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE item jsonb; expected integer; submitted integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
  IF p_title IS NULL OR length(trim(p_title)) = 0 THEN RAISE EXCEPTION 'Test title is required'; END IF;
  PERFORM 1 FROM public.tests WHERE id = p_test_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test not found'; END IF;
  PERFORM 1 FROM public.questions WHERE test_id = p_test_id ORDER BY id FOR UPDATE;
  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' THEN RAISE EXCEPTION 'Questions must be an array'; END IF;
  SELECT count(*) INTO expected FROM public.questions WHERE test_id = p_test_id;
  submitted := jsonb_array_length(p_questions);
  IF submitted <> expected OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_questions) x) <> submitted THEN RAISE EXCEPTION 'Question list changed. Reload before saving'; END IF;
  IF p_published AND expected = 0 AND NOT EXISTS (SELECT 1 FROM public.tests WHERE id=p_test_id AND coalesce(trim(test_link),'') <> '') THEN RAISE EXCEPTION 'Add questions before publishing'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.questions WHERE id=(item->>'id')::uuid AND test_id=p_test_id) THEN RAISE EXCEPTION 'Question does not belong to this test'; END IF;
    IF coalesce(trim(item->>'question_text'),'')='' OR coalesce(trim(item->>'option_a'),'')='' OR coalesce(trim(item->>'option_b'),'')='' OR coalesce(trim(item->>'option_c'),'')='' OR coalesce(trim(item->>'option_d'),'')='' OR upper(coalesce(item->>'correct_option','')) NOT IN ('A','B','C','D') THEN RAISE EXCEPTION 'Complete each question and select answer A, B, C or D'; END IF;
    UPDATE public.questions SET question_text=item->>'question_text',option_a=item->>'option_a',option_b=item->>'option_b',option_c=item->>'option_c',option_d=item->>'option_d',correct_option=upper(item->>'correct_option'),explanation=nullif(item->>'explanation',''),sort_order=(item->>'position')::integer WHERE id=(item->>'id')::uuid AND test_id=p_test_id;
  END LOOP;
  UPDATE public.tests SET title=trim(p_title),description=nullif(p_description,''),is_published=p_published,total_questions=expected WHERE id=p_test_id;
END; $$;
REVOKE ALL ON FUNCTION public.admin_save_content_test(uuid,text,text,boolean,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_content_test(uuid,text,text,boolean,jsonb) TO authenticated;