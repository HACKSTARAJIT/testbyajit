CREATE TABLE public.ai_teacher_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 attempt_id uuid NOT NULL REFERENCES public.test_attempts(id) ON DELETE CASCADE,
 test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
 question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
 messages jsonb NOT NULL DEFAULT '[]'::jsonb,
 learning_ms bigint NOT NULL DEFAULT 0 CHECK (learning_ms >= 0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (attempt_id,question_id)
);
GRANT SELECT ON public.ai_teacher_sessions TO authenticated;
GRANT ALL ON public.ai_teacher_sessions TO service_role;
ALTER TABLE public.ai_teacher_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read teacher sessions" ON public.ai_teacher_sessions FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE INDEX ai_teacher_sessions_owner_idx ON public.ai_teacher_sessions(user_id,created_at DESC);
CREATE INDEX ai_teacher_sessions_test_idx ON public.ai_teacher_sessions(test_id);
CREATE INDEX ai_teacher_sessions_question_idx ON public.ai_teacher_sessions(question_id);
CREATE TABLE public.ai_teacher_requests (
 id uuid PRIMARY KEY, user_id uuid NOT NULL, session_id uuid NOT NULL REFERENCES public.ai_teacher_sessions(id) ON DELETE CASCADE,
 attempt_id uuid NOT NULL REFERENCES public.test_attempts(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'generating' CHECK(status IN ('generating','completed','stopped','failed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_teacher_requests TO authenticated;
GRANT ALL ON public.ai_teacher_requests TO service_role;
ALTER TABLE public.ai_teacher_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read teacher requests" ON public.ai_teacher_requests FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE INDEX ai_teacher_requests_owner_idx ON public.ai_teacher_requests(user_id,created_at DESC);
CREATE INDEX ai_teacher_requests_session_idx ON public.ai_teacher_requests(session_id);
CREATE INDEX ai_teacher_requests_attempt_idx ON public.ai_teacher_requests(attempt_id,created_at DESC);
CREATE FUNCTION public.claim_teacher_request(p_id uuid,p_user uuid,p_session uuid,p_attempt uuid) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 IF EXISTS(SELECT 1 FROM ai_teacher_requests WHERE id=p_id) THEN RETURN 'duplicate'; END IF;
 IF EXISTS(SELECT 1 FROM ai_teacher_requests WHERE user_id=p_user AND status='generating' AND created_at>now()-interval '10 minutes') THEN RETURN 'busy'; END IF;
 IF (SELECT count(*) FROM ai_teacher_requests WHERE user_id=p_user AND created_at>now()-interval '1 minute')>=12 OR
    (SELECT count(*) FROM ai_teacher_requests WHERE user_id=p_user AND created_at>now()-interval '24 hours')>=120 THEN RETURN 'limited'; END IF;
 INSERT INTO ai_teacher_requests(id,user_id,session_id,attempt_id) VALUES(p_id,p_user,p_session,p_attempt);
 RETURN 'claimed';
END $$;
REVOKE ALL ON FUNCTION public.claim_teacher_request(uuid,uuid,uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_teacher_request(uuid,uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.checkpoint_teacher_learning(p_session uuid,p_user uuid,p_ms bigint) RETURNS bigint
LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$
 UPDATE ai_teacher_sessions SET learning_ms=greatest(learning_ms,least(greatest(p_ms,0),604800000)),updated_at=now()
 WHERE id=p_session AND user_id=p_user RETURNING learning_ms;
$$;
REVOKE ALL ON FUNCTION public.checkpoint_teacher_learning(uuid,uuid,bigint) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.checkpoint_teacher_learning(uuid,uuid,bigint) TO service_role;
