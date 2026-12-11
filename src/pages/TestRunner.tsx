import { PageHeader } from "@/components/ui/page-header";
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { GraduationCap, Zap, ArrowLeft, Clock, ListChecks, Award, PlayCircle, AlertTriangle } from "lucide-react";
import { TestEngine, type EngineQuestion, type EngineTest } from "@/components/TestEngine";
import { loadTestWithQuestions } from "@/lib/testLoader";
import { PreTestDashboard } from "@/components/PreTestDashboard";
import { TestAttemptHistory } from "@/components/TestAttemptHistory";
import { type NumberedAttempt, type TestAttemptRecord } from "@/lib/attemptHistory";
import { ShuffleModeSetting } from "@/components/test-ui/ShuffleModeSetting";


type Mode = "practice" | "exam";

export default function TestRunner() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [test, setTest] = useState<any>(null);
  const [questions, setQuestions] = useState<EngineQuestion[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode | null>(null);
  const [started, setStarted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [resume, setResume] = useState<any>(null);
  const [activeResume, setActiveResume] = useState<any>(null);
  const [attempts, setAttempts] = useState<TestAttemptRecord[]>([]);
  const [reviewAttempt, setReviewAttempt] = useState<NumberedAttempt | null>(null);

  useEffect(() => {
    (async () => {
      // Single shared loader — identical to Admin validation & debug panel
      if (!id) return;
      const loaded = await loadTestWithQuestions(id, user?.id ?? null, { isAdmin });
      setTest(loaded.test);
      setQuestions(loaded.questions);
      setLoadError(loaded.testError || loaded.questionsError);
      if (user) {
        const { data: atts } = await supabase
          .from("test_attempts")
          .select("*")
          .eq("user_id", user.id).eq("test_id", id)
          .order("created_at", { ascending: true });
        const allAttempts = (atts ?? []) as unknown as TestAttemptRecord[];
        setAttempts(allAttempts);
        // Incomplete attempts stay separate from permanent completed history.
        const practiceAttempts = allAttempts
          .filter((a) => a.mode === "practice" && a.status === "in_progress")
          .sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at));
        const hasProgress = (a: TestAttemptRecord) =>
          Object.keys(a.answers ?? {}).length > 0 || a.current_index > 0 || a.time_taken_seconds > 0;
        setResume(practiceAttempts.find(hasProgress) ?? practiceAttempts[0] ?? null);
      }
      setLoading(false);
    })();
  }, [id, user, isAdmin]);

  if (loading) return <div className="space-y-3"><Skeleton className="h-48 rounded-lg" /><Skeleton className="h-32 rounded-lg" /></div>;

  if (loadError)
    return (
      <div className="rounded-lg border border-destructive/40 bg-card p-10 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
        <p className="mt-3 font-semibold">Could not load this test</p>
        <p className="mx-auto mt-2 max-w-md break-words rounded-lg bg-muted p-3 text-left font-mono text-xs text-muted-foreground">{loadError}</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    );

  if (!test || questions.length === 0)
    return (
      <div className="rounded-lg border bg-card p-10 text-center text-muted-foreground">
        <ListChecks className="mx-auto h-10 w-10" />
        <p className="mt-3">{!test ? "This test was not found." : "This test has no questions saved in the database yet."}</p>
        <p className="mt-1 text-xs">If you just published it, re-publish from the Admin AI Test Generator — earlier publishes may have failed to save questions.</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    );

  const engineTest: EngineTest = {
    id: test.id, title: test.title, test_part: test.test_part,
    subject_id: test.subject_id, chapter_id: test.chapter_id,
    duration_minutes: test.duration_minutes, total_marks: test.total_marks,
    subjectName: test.subjects?.name,
  };

  if (started && mode) {
    return (
      <TestEngine
        test={engineTest}
        questions={questions}
        mode={mode}
        userId={user?.id}
        shuffle={shuffle}
        key={reviewAttempt?.id ?? activeResume?.id ?? `new-${mode}`}
        reviewAttempt={reviewAttempt ?? undefined}
        saveAttempt={!reviewAttempt}
        autoRecord={!reviewAttempt}
        onExit={() => {
          if (reviewAttempt) {
            setStarted(false);
            setReviewAttempt(null);
            setMode(null);
          } else navigate(-1);
        }}
        resume={activeResume ? {
          attemptId: activeResume.id,
          answers: activeResume.answers ?? {},
          current_index: activeResume.current_index ?? 0,
          marked: activeResume.marked ?? {},
          elapsed_seconds: activeResume.time_taken_seconds ?? 0,
          question_timings: activeResume.question_timings,
        } : undefined}
      />
    );
  }


  // Mode selection / intro
  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-fade-in">
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Button>

      <div className="border-b border-border py-6 text-foreground">
        <h1 className="text-3xl font-semibold">{test.title}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          {test.subjects?.name && <Badge className="border-border bg-muted text-muted-foreground">{test.subjects.name}</Badge>}
          {test.test_part && <Badge className="border-border bg-muted text-muted-foreground">{test.test_part}</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="border-t border-border py-4"><ListChecks className="mx-auto mb-1 h-4 w-4" /><b>{questions.length}</b><p className="text-xs text-muted-foreground">Questions</p></div>
          <div className="border-t border-border py-4"><Award className="mx-auto mb-1 h-4 w-4" /><b>{test.total_marks ?? questions.length}</b><p className="text-xs text-muted-foreground">Marks</p></div>
          <div className="border-t border-border py-4"><Clock className="mx-auto mb-1 h-4 w-4" /><b>{test.duration_minutes ?? 30}</b><p className="text-xs text-muted-foreground">Minutes</p></div>
        </div>
      </div>

      <Button
        className="min-h-12 w-full"
        onClick={() => {
          setReviewAttempt(null);
          setActiveResume(null);
          setMode("practice");
          setStarted(true);
        }}
      >
        <PlayCircle className="h-4 w-4" />{attempts.some((attempt) => attempt.status === "completed") ? "Reattempt Test" : "Start Test"}
      </Button>

      <PreTestDashboard
        testId={test.id}
        userId={user?.id}
        totalMarks={test.total_marks ?? questions.length}
        totalQuestions={questions.length}
        userName={user?.user_metadata?.display_name || user?.email}
      />

      <TestAttemptHistory
        attempts={attempts}
        totalMarks={test.total_marks ?? questions.length}
        onViewSolution={(attempt) => {
          setReviewAttempt(attempt);
          setActiveResume(null);
          setShuffle(attempt.shuffle_mode);
          setMode(attempt.mode);
          setStarted(true);
          window.scrollTo(0, 0);
        }}
      />

      {resume && (
        <Button
          variant="outline"
          onClick={() => { setReviewAttempt(null); setActiveResume(resume); setShuffle(!!resume.shuffle_mode); setMode(resume.mode); setStarted(true); }}
          className="btn-ripple h-auto min-h-16 w-full justify-start gap-3 border-2 border-primary bg-primary/5 p-4 text-left"
        >
          <PlayCircle className="h-6 w-6 text-primary" />
          <div>
            <p className="font-semibold">Resume previous attempt</p>
            <p className="text-xs text-muted-foreground">Continue from question {(resume.current_index ?? 0) + 1} · {resume.mode} mode</p>
          </div>
        </Button>
      )}

      <ShuffleModeSetting value={shuffle} onChange={setShuffle} />

      <div>
        <p className="mb-3 text-center font-semibold">Choose Test Mode</p>

        <div className="grid gap-4 md:grid-cols-2">
          <Button
            onClick={() => { setReviewAttempt(null); setActiveResume(resume?.mode === "practice" ? resume : null); setShuffle(resume?.mode === "practice" ? !!resume.shuffle_mode : shuffle); setMode("practice"); setStarted(true); }}
            variant="default"
            className="flex h-auto min-h-28 items-center justify-start gap-4 whitespace-normal rounded-lg border border-success/25 bg-success/5 p-5 text-left text-foreground shadow-sm hover:bg-success/10"
          >
            <Zap className="h-8 w-8 shrink-0" />
            <div>
              <p className="text-lg font-bold">{resume?.mode === "practice" ? "Continue Practice Mode" : "Practice Mode"}</p>
              <p className="mt-1 text-xs font-normal leading-relaxed text-muted-foreground">{resume?.mode === "practice" ? `Continue from question ${(resume.current_index ?? 0) + 1}.` : "Instant feedback after each question, explanations & auto-saved mistakes."}</p>
            </div>
          </Button>
          <Button
            onClick={() => { setReviewAttempt(null); setActiveResume(null); setMode("exam"); setStarted(true); }}
            variant="default"
            className="flex h-auto min-h-28 items-center justify-start gap-4 whitespace-normal rounded-lg border border-info/25 bg-info/5 p-5 text-left text-foreground shadow-sm hover:bg-info/10"
          >
            <GraduationCap className="h-8 w-8 shrink-0" />
            <div>
              <p className="text-lg font-bold">Exam Mode</p>
              <p className="mt-1 text-xs font-normal leading-relaxed text-muted-foreground">Real exam feel. Results revealed only after you submit.</p>
            </div>
          </Button>
        </div>
      </div>
      {!user && <p className="text-center text-xs text-muted-foreground">Sign in to save your progress, scores and wrong questions across devices.</p>}
    </div>
  );
}
