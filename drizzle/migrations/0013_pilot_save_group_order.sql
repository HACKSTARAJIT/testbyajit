CREATE OR REPLACE FUNCTION public.save_universal_pilot(_test_id uuid, _test jsonb, _questions jsonb, _groups jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE g jsonb; q jsonb; gid uuid; group_ids jsonb := '{}'::jsonb; n integer;
BEGIN
  IF NOT coalesce((select public.has_role((select auth.uid()), 'admin'::public.app_role)),false) THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF jsonb_typeof(_questions) IS DISTINCT FROM 'array' OR jsonb_typeof(_groups) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid batch'; END IF;
  n := jsonb_array_length(_questions);
  IF n < 1 OR n > 10000 THEN RAISE EXCEPTION 'Pilot requires 1 to 10000 questions'; END IF;
  IF nullif(trim(_test->>'title'),'') IS NULL THEN RAISE EXCEPTION 'Test title required'; END IF;
  INSERT INTO public.tests (id,title,subject_id,chapter_id,test_part,duration_minutes,total_marks,total_questions,is_published) VALUES (_test_id,_test->>'title',(_test->>'subject_id')::uuid,nullif(_test->>'chapter_id','')::uuid,nullif(_test->>'test_part',''),greatest(1,(_test->>'duration_minutes')::integer),greatest(1,(_test->>'total_marks')::integer),n,false);
  n := 0;
  FOR g IN SELECT value FROM jsonb_array_elements(_groups) LOOP
    IF nullif(g->>'key','') IS NULL OR group_ids ? (g->>'key') OR jsonb_typeof(g->'content') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid or duplicate shared material'; END IF;
    INSERT INTO public.question_groups(test_id,title,content,sort_order) VALUES(_test_id,g->>'title',g->'content',n) RETURNING id INTO gid;
    group_ids := group_ids || jsonb_build_object(g->>'key',gid); n := n+1;
  END LOOP;
  n := 0;
  FOR q IN SELECT value FROM jsonb_array_elements(_questions) LOOP
    IF coalesce(q->>'correct_option','') NOT IN ('A','B','C','D') OR nullif(trim(q->>'question'),'') IS NULL OR nullif(trim(q->>'option_a'),'') IS NULL OR nullif(trim(q->>'option_b'),'') IS NULL OR nullif(trim(q->>'option_c'),'') IS NULL OR nullif(trim(q->>'option_d'),'') IS NULL OR jsonb_typeof(q->'content') IS DISTINCT FROM 'object' OR q->'content'->>'v' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Invalid question or answer in batch'; END IF;
    gid := null;
    IF nullif(q->>'group_key','') IS NOT NULL THEN
      IF NOT group_ids ? (q->>'group_key') THEN RAISE EXCEPTION 'Unknown shared material'; END IF;
      gid := (group_ids->>(q->>'group_key'))::uuid;
    END IF;
    INSERT INTO public.questions(test_id,question_text,option_a,option_b,option_c,option_d,correct_option,explanation,marks,sort_order,content,group_id) VALUES(_test_id,q->>'question',q->>'option_a',q->>'option_b',q->>'option_c',q->>'option_d',q->>'correct_option',nullif(q->>'explanation',''),greatest(1,(_test->>'per_question_marks')::integer),n,q->'content',gid);
    n := n+1;
  END LOOP;
  RETURN _test_id;
END; $$;
REVOKE ALL ON FUNCTION public.save_universal_pilot(uuid,jsonb,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_universal_pilot(uuid,jsonb,jsonb,jsonb) TO authenticated,service_role;