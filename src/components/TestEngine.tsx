import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { adjacentSolutionIndex, solutionIndices, solutionStatus, type SolutionFilter } from "@/lib/solutionFilters";
import { CELEBRATION_DURATION, useAnswerCelebration } from "@/hooks/useAnswerCelebration";
import { SubmitTestDialog } from "@/components/test-ui/SubmitTestDialog";
import { AITeacherDrawer } from "@/components/test-ui/AITeacherDrawer";
import "@/components/test-ui/ai-teacher.css";
import { useQuestionTiming } from "@/hooks/useQuestionTiming";
import { LiveQuestionTimer, QuestionTimeAnalysis } from "@/components/test-ui/QuestionTimeIntelligence";
import { FireworksSoundControl } from "@/components/test-ui/AnswerCelebration";
import { ExitTestDialog } from "@/components/test-ui/ExitTestDialog";
import {
  Clock, CheckCircle2, XCircle, ArrowLeft, ArrowRight, Trophy, Flag,
  Target, RotateCcw, ListChecks, Sparkles, Info, Dice5, Brain, Star, Pause, BookOpen, Lightbulb,
} from "lucide-react";
import { recordAttempt } from "@/lib/revisionEngine";
import { TopAccuracyRanking } from "@/components/test-ui/TopAccuracyRanking";
import { RepeatMistakePanel } from "@/components/test-ui/RepeatMistakePanel";
import { formatAttemptTime, type NumberedAttempt } from "@/lib/attemptHistory";
import {
  shuffleArray, shuffleForAttempt, buildOptionOrder, displayLetter, OPTION_LETTERS, type OptionLetter,
} from "@/lib/shuffleMode";

import {
  useTestTheme, TestHeader, CircularTimer, Stopwatch, LivePerformancePanel, ExamProgressPanel, QuestionCard, OptionCard,
  AnswerFeedback, TestBottomNav, AIAnalyzingLoader,
  ResultHero, ResultStatGrid, gradeFor, xpFor, buildInsight,
  QuestionNavigator, NavigatorPanel, TestWorkspace, FocusModeButton, useFocusMode,
  TestTextSizeControl, useTestTextSize, type NavItemStatus,
} from "@/components/test-ui/PremiumTestUI";


export type EngineQuestion = {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation?: string | null;
  marks?: number | null;
};

export type EngineTest = {
  id: string;
  title: string;
  test_part?: string | null;
  subject_id?: string | null;
  chapter_id?: string | null;
  duration_minutes?: number | null;
  total_marks?: number | null;
  subjectName?: string | null;
};

const LETTERS = ["A", "B", "C", "D"] as const;

type Mode = "practice" | "exam";
type MarkState = "review" | "doubt";

export function TestEngine({
  test,
  questions,
  mode,
  userId,
  isPreview = false,
  saveAttempt = true,
  autoRecord = true,
  shuffle = false,
  onSubmit,
  onExit,
  resume,
  reviewAttempt,
}: {
  test: EngineTest;
  questions: EngineQuestion[];
  mode: Mode;
  userId?: string;
  isPreview?: boolean;
  saveAttempt?: boolean;
  autoRecord?: boolean;
  /** Presentation-only: randomise question + option order for this attempt. */
  shuffle?: boolean;
  onSubmit?: (answers: Record<string, string>, questions: EngineQuestion[]) => void | Promise<void>;
  onExit: () => void;
  resume?: {
    attemptId: string;
    answers: Record<string, string>;
    current_index: number;
    marked: Record<string, MarkState>;
    elapsed_seconds?: number;
    question_timings?: unknown;
  };
  /** A completed attempt opened from history. Always read-only. */
  reviewAttempt?: NumberedAttempt;
}) {
  const isReview = !!reviewAttempt;
  const initialAnswers = reviewAttempt?.answers ?? resume?.answers ?? {};
  // A saved attempt must present the same shuffled question and option sequence.
  const [shuffleSeed] = useState(() => reviewAttempt?.id ?? resume?.attemptId ?? crypto.randomUUID());
  const shuffleSeedRef = useRef(shuffleSeed);
  // Shuffle is applied only to the display order of this session; question IDs,
  // option texts and correct answers are never modified.
  const [sessionQs, setSessionQs] = useState<EngineQuestion[]>(() =>
    shuffle ? shuffleForAttempt(questions, shuffleSeedRef.current) : questions
  );
  const [optionOrder, setOptionOrder] = useState<Record<string, OptionLetter[]>>(() =>
    buildOptionOrder(questions.map((x) => x.id), shuffle, shuffleSeedRef.current)
  );
  const [current, setCurrent] = useState(isReview ? 0 : (resume?.current_index ?? 0));
  const [answers, setAnswers] = useState<Record<string, string>>(initialAnswers);
  const [marked, setMarked] = useState<Record<string, MarkState>>(reviewAttempt?.marked ?? resume?.marked ?? {});
  // Guess Intelligence — per-question guess flag, does not affect scoring.
  // `guessArmed` = toggle state before answering; `guesses` = frozen at answer time.
  const [guessArmed, setGuessArmed] = useState<Record<string, boolean>>({});
  const [guesses, setGuesses] = useState<Record<string, { guess: true; selected: string; timeMs: number }>>(reviewAttempt?.guesses ?? {});
  const [revealed, setRevealed] = useState<Record<string, boolean>>(
    mode === "practice" ? Object.fromEntries(Object.keys(initialAnswers).map((k) => [k, true])) : {}
  );
  const [submitted, setSubmitted] = useState(isReview);
  const [result, setResult] = useState<any>(() => reviewAttempt ? {
    correct: reviewAttempt.correct_count,
    incorrect: reviewAttempt.incorrect_count,
    score: Number(reviewAttempt.marks_obtained),
    totalMarks: sessionQs.reduce((sum, item) => sum + (item.marks ?? 1), 0),
    skipped: reviewAttempt.skipped_count ?? reviewAttempt.unattempted_count,
    accuracy: Number(reviewAttempt.accuracy),
    attempted: reviewAttempt.correct_count + reviewAttempt.incorrect_count,
    timeTaken: reviewAttempt.time_taken_seconds,
  } : null);
  const [secondsLeft, setSecondsLeft] = useState((test.duration_minutes ?? 30) * 60);
  const isPractice = mode === "practice";
  // Practice Mode stopwatch: counts only active (visible, unsubmitted) time.
  const [elapsed, setElapsed] = useState<number>(isPractice ? (reviewAttempt?.time_taken_seconds ?? resume?.elapsed_seconds ?? 0) : 0);
  const elapsedRef = useRef(elapsed);
  elapsedRef.current = elapsed;
  const startTime = useRef<number>(Date.now());
  const qStartTime = useRef<number>(Date.now());
  const [timingSessionId, setTimingSessionId] = useState(() => reviewAttempt?.id ?? resume?.attemptId ?? crypto.randomUUID());
  const attemptId = useRef<string | null>(timingSessionId);
  const attemptCreated = useRef(!!reviewAttempt || !!resume);
  const pendingInsert = useRef<Promise<string> | null>(null);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  const saveGeneration = useRef(0);
  const [pausing, setPausing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [aiHelpOpen, setAIHelpOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  useTestTheme();
  const submittingRef = useRef(false);
  const savedWrong = useRef<Set<string>>(new Set());
  // Completed attempts of this test (oldest first) — each row is one attempt's history.
  const [history, setHistory] = useState<Array<{ id: string; answers: Record<string, string> | null; created_at: string }>>([]);
  // Read-only Solution Mode for a completed attempt (reuses the test screen).
  const [solutionView, setSolutionView] = useState(isReview);
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, string>>(initialAnswers);
  const [solutionFilter, setSolutionFilter] = useState<SolutionFilter>("all");
  const solution = solutionView && submitted;
  const filteredIndices = useMemo(() => solutionIndices(sessionQs, submittedAnswers, solutionFilter), [sessionQs, submittedAnswers, solutionFilter]);
  const changeSolutionFilter = (filter: SolutionFilter) => {
    setSolutionFilter(filter);
    const first = solutionIndices(sessionQs, submittedAnswers, filter)[0];
    if (first !== undefined) setCurrent(first);
  };
  const solutionNavigation = solution ? { filter: solutionFilter, onFilterChange: changeSolutionFilter } : undefined;
  const previousIndex = solution ? adjacentSolutionIndex(filteredIndices, current, -1) : current > 0 ? current - 1 : undefined;
  const nextIndex = solution ? adjacentSolutionIndex(filteredIndices, current, 1) : current < sessionQs.length - 1 ? current + 1 : undefined;
  const openSolution = () => { setSolutionFilter("all"); setCurrent(0); setSolutionView(true); window.scrollTo(0, 0); };
  const closeSolution = () => {
    if (isReview) onExit();
    else setSolutionView(false);
    window.scrollTo(0, 0);
  };
  const { focus, toggle: toggleFocus } = useFocusMode();
  const textSize = useTestTextSize();



  const q = sessionQs[current];
  const checkpointSave = useRef<() => void>(() => undefined);
  const timing = useQuestionTiming({ sessionId: timingSessionId, userId, questionId: q?.id,
    enabled: !submitted && !submitting && !pausing && !aiHelpOpen,
    initial: reviewAttempt?.question_timings ?? resume?.question_timings,
    onCheckpoint: () => checkpointSave.current() });
  const celebration = useAnswerCelebration(q?.id, isPractice && !submitted);
  const autoAdvance = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(autoAdvance.current), [current, submitted]);
  const orderFor = (id: string) => optionOrder[id] ?? [...OPTION_LETTERS];
  const perQMarks = (item: EngineQuestion) => item.marks ?? 1;


  const stats = useMemo(() => {
    let correct = 0, incorrect = 0, score = 0, totalMarks = 0;
    for (const item of sessionQs) {
      totalMarks += perQMarks(item);
      const a = answers[item.id];
      if (!a) continue;
      if (a === item.correct_option) { correct += 1; score += perQMarks(item); }
      else incorrect += 1;
    }
    const attempted = correct + incorrect;
    const skipped = sessionQs.length - attempted;
    const accuracy = attempted ? Math.round((correct / attempted) * 100) : 0;
    return { correct, incorrect, score, totalMarks, skipped, accuracy, attempted };
  }, [answers, sessionQs]);

  // ---- attempt persistence ----
  const canSave = !!userId && !isPreview && saveAttempt && !isReview && timing.hasLock;

  const persist = useCallback(async (status: "in_progress" | "completed", finalStats?: typeof stats, timeTaken?: number) => {
    if (!canSave) return true;
    const s = finalStats ?? stats;
    const payload: any = {
      user_id: userId,
      test_id: test.id,
      correct_count: s.correct,
      incorrect_count: s.incorrect,
      unattempted_count: s.skipped,
      skipped_count: s.skipped,
      marks_obtained: s.score,
      total_questions: sessionQs.length,
      accuracy: s.accuracy,
      status,
      mode,
      shuffle_mode: shuffle,
      current_index: current,
      answers,
      marked,
      guesses,
      time_taken_seconds: timeTaken ?? (isPractice ? elapsedRef.current : Math.round((Date.now() - startTime.current) / 1000)),
    };
    const generation = saveGeneration.current;
    const save = async () => {
      if (generation !== saveGeneration.current) return;
      if (!attemptCreated.current) {
        pendingInsert.current ??= (async () => {
          const { data, error } = await supabase.from("test_attempts").insert({ ...payload, id: attemptId.current, status: "in_progress", answers: {}, marked: {}, current_index: 0, time_taken_seconds: 0 }).select("id").single();
          if (error) throw error;
          if (!data) throw new Error("Could not create the test attempt.");
          attemptId.current = data.id;
          attemptCreated.current = true;
          return data.id;
        })();
        try { await pendingInsert.current; } finally { pendingInsert.current = null; }
      }
      if (generation !== saveGeneration.current) return;
      const { error } = await supabase.from("test_attempts").update({ ...payload, question_timings: timing.snapshot() }).eq("id", attemptId.current);
      if (error) throw error;
    };
    const task = pendingSave.current.catch(() => undefined).then(save);
    pendingSave.current = task;
    try { await task; return true; }
    catch (error) {
      console.error("Could not save test progress", error);
      toast.error(status === "completed"
        ? "Could not save your completed attempt. Please submit again."
        : "Could not save your progress. Please try Pause again.");
      return false;
    }
  }, [canSave, userId, test.id, stats, sessionQs.length, mode, shuffle, current, answers, marked, guesses, timing.clock]);
  checkpointSave.current = () => { if (!submitted && !submitting && !pausing) void persist("in_progress"); };

  // Create a durable attempt on first start and immediately after every reattempt.
  useEffect(() => {
    if (canSave && !submitted && !attemptCreated.current) void persist("in_progress");
    // The latest state is used when a reattempt changes submitted back to false.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSave, submitted]);

  // Reset per-question timer on navigation
  useEffect(() => { qStartTime.current = Date.now(); }, [current]);

  // The question clock checkpoints the existing serialized autosave every 8s.

  // Practice-mode immediate UI cue only; the durable bank update happens on submit
  const saveWrongQuestion = useCallback((item: EngineQuestion) => {
    if (!canSave) return;
    savedWrong.current.add(item.id);
  }, [canSave]);

  const submit = useCallback(async () => {
    if (submitted || submittingRef.current || isReview || !timing.hasLock) return;
    timing.stop();
    setAIHelpOpen(false);
    submittingRef.current = true;
    setSubmitting(true);
    const timeTaken = isPractice ? elapsedRef.current : Math.round((Date.now() - startTime.current) / 1000);
    const final = { ...stats };
    try {
      // Never show a result or feed the mistake pipeline until its durable save succeeds.
      const saved = await persist("completed", final, timeTaken);
      if (!saved) return;
      setConfirmSubmit(false);
      setSubmittedAnswers({ ...answers });
      setResult({ ...final, timeTaken });
      setSubmitted(true);
      timing.clearCache();
      if (canSave && userId) {
        const { data: past } = await supabase
          .from("test_attempts")
          .select("id, answers, created_at")
          .eq("user_id", userId).eq("test_id", test.id).eq("mode", "practice").eq("status", "completed")
          .order("created_at", { ascending: true });
        setHistory((past as any) ?? []);
        const savedAttempt = past?.find((attempt) => attempt.id === attemptId.current);
        if (savedAttempt?.answers) setSubmittedAnswers(savedAttempt.answers as Record<string, string>);
      }
      // A real submission updates App Test Mistakes once; solution reviews never reach this path.
      if (userId && !isPreview && !isReview) {
        try {
          if (onSubmit) await onSubmit(answers, sessionQs);
          else if (autoRecord) await recordAttempt(userId, test, sessionQs, answers, { marked, guesses });
        } catch (e) { console.error(e); }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [submitted, isReview, isPractice, stats, persist, canSave, userId, test, sessionQs, answers, isPreview, onSubmit, autoRecord, marked, guesses, timing.hasLock, timing.clock]);

  // Practice stopwatch — no limit, no auto-submit; pauses while the tab is hidden.
  useEffect(() => {
    if (!isPractice || submitted) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") setElapsed((e) => e + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [isPractice, submitted]);

  // Exam countdown timer (unchanged behaviour)
  useEffect(() => {
    if (isPractice || submitted) return;
    if (secondsLeft <= 0) { submit(); return; }
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [submitted, secondsLeft, submit]);

  const choose = (letter: string) => {
    if (solution) return; // read-only review
    if (mode === "practice" && revealed[q.id]) return; // locked after reveal
    const timeMs = Date.now() - qStartTime.current;
    setAnswers((a) => ({ ...a, [q.id]: letter }));
    if (guessArmed[q.id]) {
      setGuesses((g) => ({ ...g, [q.id]: { guess: true, selected: letter, timeMs } }));
    }
    if (mode === "practice") {
      setRevealed((r) => ({ ...r, [q.id]: true }));
      celebration.trigger(q.id, letter === q.correct_option);
      if (letter === q.correct_option) {
        autoAdvance.current = setTimeout(() => setCurrent((c) => Math.min(c + 1, sessionQs.length - 1)), CELEBRATION_DURATION);
      } else {
        saveWrongQuestion(q);
      }
    }
  };

  useEffect(() => {
    if (submitted && !solution) return;
    if (solution && filteredIndices.length === 0) return;
    const handleKey = (event: KeyboardEvent) => {
      if (aiHelpOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']") || target?.closest("[role=dialog]")) return;
      if (event.key === "ArrowLeft" && previousIndex !== undefined) { event.preventDefault(); setCurrent(previousIndex); }
      if (event.key === "ArrowRight" && nextIndex !== undefined) { event.preventDefault(); setCurrent(nextIndex); }
      const optionIndex = Number(event.key) - 1;
      if (optionIndex >= 0 && optionIndex < 4) {
        const letter = orderFor(q.id)[optionIndex];
        if (letter) { event.preventDefault(); choose(letter); }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [submitted, solution, current, sessionQs.length, q.id, mode, revealed, optionOrder, guessArmed, previousIndex, nextIndex, filteredIndices.length, aiHelpOpen]);

  const toggleGuess = () =>
    setGuessArmed((g) => {
      const next = { ...g, [q.id]: !g[q.id] };
      // If already answered and user un-arms guess, drop the record.
      if (!next[q.id]) setGuesses((gg) => { const { [q.id]: _drop, ...rest } = gg; return rest; });
      // If already answered and user arms it, retro-tag as guess.
      if (next[q.id] && answers[q.id]) {
        setGuesses((gg) => ({ ...gg, [q.id]: { guess: true, selected: answers[q.id], timeMs: Date.now() - qStartTime.current } }));
      }
      return next;
    });

  const toggleMark = (state: MarkState) =>
    setMarked((m) => ({ ...m, [q.id]: m[q.id] === state ? (undefined as any) : state }));

  const goto = (i: number) => { if (!solution || filteredIndices.includes(i)) setCurrent(i); };

  const retry = (onlyIncorrect: boolean) => {
    setAIHelpOpen(false);
    const base = onlyIncorrect
      ? questions.filter((item) => answers[item.id] !== item.correct_option)
      : questions;
    // Full reattempts always restore the full paper; incorrect-only gets a fresh order.
    const nextSeed = onlyIncorrect ? crypto.randomUUID() : shuffleSeedRef.current;
    shuffleSeedRef.current = nextSeed;
    setSessionQs(shuffle ? shuffleForAttempt(base, nextSeed) : base);
    setOptionOrder(buildOptionOrder(base.map((x) => x.id), shuffle, nextSeed));
    setHistory([]);
    celebration.reset();
    setSolutionView(false);
    setSolutionFilter("all");
    setSubmittedAnswers({});

    setAnswers({});
    setMarked({});
    setRevealed({});
    setGuessArmed({});
    setGuesses({});
    setCurrent(0);
    setSubmitted(false);
    setSubmitting(false);
    submittingRef.current = false;
    setResult(null);
    setSecondsLeft((test.duration_minutes ?? 30) * 60);
    setElapsed(0);
    startTime.current = Date.now();
    qStartTime.current = Date.now();
    const nextTimingId = crypto.randomUUID();
    attemptId.current = nextTimingId;
    attemptCreated.current = false;
    setTimingSessionId(nextTimingId);
    saveGeneration.current += 1;
    savedWrong.current = new Set();
  };

  const pause = async () => {
    if (pausing) return;
    timing.stop();
    setPausing(true);
    const saved = await persist("in_progress");
    if (saved) onExit();
    else setPausing(false);
  };

  // ---------- GUESS INTELLIGENCE ----------
  const guessStats = useMemo(() => {
    const gIds = Object.keys(guesses);
    const total = gIds.length;
    let gCorrect = 0, gWrong = 0, kCorrect = 0, kWrong = 0, kAttempted = 0;
    for (const item of sessionQs) {
      const ans = answers[item.id];
      if (!ans) continue;
      const isCorrect = ans === item.correct_option;
      if (guesses[item.id]) {
        if (isCorrect) gCorrect += 1; else gWrong += 1;
      } else {
        kAttempted += 1;
        if (isCorrect) kCorrect += 1; else kWrong += 1;
      }
    }
    const guessAccuracy = total ? Math.round((gCorrect / total) * 100) : 0;
    const knowledgeAccuracy = kAttempted ? Math.round((kCorrect / kAttempted) * 100) : 0;
    const guessPct = sessionQs.length ? Math.round((total / sessionQs.length) * 100) : 0;
    return { total, gCorrect, gWrong, kCorrect, kWrong, kAttempted, guessAccuracy, knowledgeAccuracy, guessPct };
  }, [guesses, answers, sessionQs]);


  // ---------- RESULT SCREEN ----------
  if (submitted && result && !solution) {
    const totalMarks = result.totalMarks || sessionQs.length;
    const pct = totalMarks ? Math.round((result.score / totalMarks) * 100) : 0;
    const tm = String(Math.floor(result.timeTaken / 60)).padStart(2, "0");
    const ts = String(result.timeTaken % 60).padStart(2, "0");
    const bestStreak = (() => {
      let cur = 0, best = 0;
      for (const item of sessionQs) {
        const a = answers[item.id];
        if (!a) continue;
        if (a === item.correct_option) { cur += 1; best = Math.max(best, cur); } else cur = 0;
      }
      return best;
    })();
    return (
      <div className="test-shell pb-10">
        <div className="test-shell-body animate-fade-in space-y-4">

        <ResultHero
          title={test.title}
          score={String(result.score)}
          total={String(totalMarks)}
          grade={gradeFor(result.accuracy)}
          xp={xpFor(result.correct, result.accuracy)}
        />



        <ResultStatGrid
          items={[
            { label: "Total Questions", value: sessionQs.length },
            { label: "Attempted", value: result.correct + result.incorrect },
            { label: "Score", value: result.score },
            { label: "Correct", value: result.correct },
            { label: "Wrong", value: result.incorrect },
            { label: "Skipped", value: result.skipped },
            { label: "Accuracy", value: `${result.accuracy}%` },
            { label: "Best Streak", value: bestStreak },
            { label: "Time Taken", value: `${tm}:${ts}` },
            { label: "XP Earned", value: xpFor(result.correct, result.accuracy) },
            { label: "Grade", value: gradeFor(result.accuracy) },
          ]}
        />

        <QuestionTimeAnalysis questions={sessionQs} answers={submittedAnswers} records={timing.clock.snapshot()} section={[test.subjectName, test.test_part].filter(Boolean).join(" · ")} />

        {userId && <TopAccuracyRanking testId={test.id} />}

        {userId && (
          <RepeatMistakePanel userId={userId} questionIds={sessionQs.map((x) => x.id)} />
        )}



        {guessStats.total > 0 && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-5 shadow-md">
            <div className="mb-3 flex items-center gap-2">
              <Dice5 className="h-5 w-5 text-primary" />
              <h3 className="font-semibold">Guess Intelligence</h3>
              <Badge variant="secondary" className="ml-auto text-[11px]">AI Analysis</Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label="Guessed" value={guessStats.total} />
              <MiniStat label="Guess ✓" value={guessStats.gCorrect} tone="success" />
              <MiniStat label="Guess ✗" value={guessStats.gWrong} tone="danger" />
              <MiniStat label="Guess Acc." value={`${guessStats.guessAccuracy}%`} />
              <MiniStat label="Knowledge ✓" value={guessStats.kCorrect} tone="success" />
              <MiniStat label="Knowledge ✗" value={guessStats.kWrong} tone="danger" />
              <MiniStat label="Knowledge Acc." value={`${guessStats.knowledgeAccuracy}%`} />
              <MiniStat label="Guess %" value={`${guessStats.guessPct}%`} />
            </div>
            <p className="mt-3 rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
              <Brain className="mr-1 inline h-3.5 w-3.5 text-ai" />
              {guessInsight(guessStats)}
            </p>
          </div>
        )}

        {userId && attemptId.current && (
          <Link to={`/analysis/${attemptId.current}`} className="block">
            <Button variant="outline" className="btn-ripple w-full border-ai/50 bg-ai/10 text-ai-soft hover:bg-ai/20 hover:text-ai-soft">
              <Sparkles className="mr-1 h-4 w-4" /> AJIT AI Mistake Analysis
            </Button>
          </Link>
        )}

        <Button className="btn-ripple h-12 w-full text-base" onClick={openSolution}><BookOpen />View Solution</Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="btn-ripple flex-1" onClick={() => retry(false)}>
            <RotateCcw className="h-4 w-4" /> Reattempt Test
          </Button>
          {result.incorrect + result.skipped > 0 && (
            <Button variant="outline" className="btn-ripple flex-1" onClick={() => retry(true)}>
              <Flag className="mr-1 h-4 w-4" /> Retry Incorrect Only
            </Button>
          )}
        </div>
        {!userId && !isPreview && (
          <p className="text-center text-xs text-muted-foreground">Sign in to save your result history and wrong questions.</p>
        )}

        <Button variant="outline" className="w-full" onClick={onExit}>Back</Button>
        </div>
      </div>
    );

  }

  // ---------- QUESTION SCREEN ----------
  const revealedNow = mode === "practice" && revealed[q.id];
  const answeredCount = Object.keys(answers).length;

  const navStatus = (i: number): NavItemStatus => {
    const item = sessionQs[i];
    if (!item) return "unvisited";
    const a = answers[item.id];
    const mk = marked[item.id];
    if (solution) return solutionStatus(item, submittedAnswers);
    if (mode === "practice" && revealed[item.id]) {
      return a === item.correct_option ? "correct" : "wrong";
    }
    if ((mk === "review" || mk === "doubt") && a) return "answered-marked";
    if (mk === "review" || mk === "doubt") return "marked";
    if (a) return "answered";
    return i < current ? "skipped" : "unvisited";
  };


  // Presentational streak metrics (practice only — never computed for exams)
  const streaks = (() => {
    let cur = 0, best = 0;
    if (mode !== "practice") return { cur, best };
    for (const item of sessionQs) {
      const a = answers[item.id];
      if (!a) continue;
      if (a === item.correct_option) { cur += 1; best = Math.max(best, cur); }
      else cur = 0;
    }
    return { cur, best };
  })();

  const currentAttemptNumber = reviewAttempt?.attemptNumber ??
    (attemptId.current ? history.findIndex((attempt) => attempt.id === attemptId.current) + 1 : 0);

  return (
    <div className={cn("test-shell", !solution && "cbt-live")} data-test-text-size={textSize.size}>
      {!submitted && !timing.hasLock && <div role="dialog" aria-modal="true" aria-label="Waiting for test session" className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-6">
        <div className="max-w-sm space-y-4 text-center"><p>This attempt is waiting for the active test session. Close the other tab to continue.</p><Button variant="outline" onClick={onExit}>Exit test</Button></div>
      </div>}
      <TestHeader
        royal={!solution}
        navigator={!solution ? <QuestionNavigator royal total={sessionQs.length} current={current} statusFor={navStatus} hideCorrectness={mode === "exam"} onJump={goto} triggerClassName="gap-1 px-2 text-xs" /> : undefined}
        questionTimer={!solution ? <LiveQuestionTimer clock={timing.clock} questionId={q.id} /> : undefined}
        title={test.title}
        onExit={solution ? closeSolution : () => setConfirmExit(true)}
        current={current + 1}
        total={sessionQs.length}
        progress={((current + 1) / sessionQs.length) * 100}
        subtitle={`${solution ? `${currentAttemptNumber > 0 ? `Attempt ${currentAttemptNumber} · ` : ""}Solution Mode` : mode === "practice" ? "Practice Mode" : "Exam Mode"}${shuffle ? " · Shuffled" : ""}`}
        section={test.test_part || test.subjectName}
        timer={solution
          ? <Stopwatch seconds={result?.timeTaken ?? 0} />
          : isPractice
            ? <Stopwatch seconds={elapsed} />
            : <CircularTimer secondsLeft={secondsLeft} totalSeconds={(test.duration_minutes ?? 30) * 60} />}
        timerLabel={solution || isPractice ? "Time Taken" : "Time Left"}
        textSizeControl={<TestTextSizeControl {...textSize} />}
        mobileTools={
          <>
            {solution && <QuestionNavigator
              total={sessionQs.length}
              current={current}
              statusFor={navStatus}
              hideCorrectness={mode === "exam" && !solution}
              solutionNavigation={solutionNavigation}
              onJump={goto}
              triggerClassName="h-10"
            />}
            <TestTextSizeControl {...textSize} compact />
            {!solution && <FocusModeButton focus={focus} onToggle={toggleFocus} />}
            {isPractice && !solution && <FireworksSoundControl enabled={celebration.soundEnabled} onToggle={celebration.toggleSound} />}
            {isPractice && canSave && !solution && (
              <Button
                variant="outline"
                size="sm"
                className="h-10 px-3"
                onClick={pause}
                disabled={pausing}
              >
                <Pause className="mr-1 h-4 w-4" /> Pause
              </Button>
            )}
          </>
        }
        // EXAM MODE: never pass correctness/score data to the header.
        stats={
          mode === "practice" && !solution
            ? {
                correct: stats.correct,
                wrong: stats.incorrect,
                skipped: stats.skipped,
                accuracy: stats.accuracy,
                score: stats.score,
              }
            : undefined
        }
        right={
          <div className="flex items-center gap-2">
            {isPractice && !solution && <FireworksSoundControl enabled={celebration.soundEnabled} onToggle={celebration.toggleSound} />}
            {isPractice && canSave && !solution && (
              <Button
                variant="outline"
                size="sm"
                className="h-11"
                onClick={pause}
                disabled={pausing}
              >
                <Pause className="mr-1 h-4 w-4" /> Pause
              </Button>
            )}
            <FocusModeButton focus={focus} onToggle={toggleFocus} />
          </div>
        }
      />

      <div className={!solution ? "cbt-workspace" : undefined}>
      <TestWorkspace
        showSidebar={solution && !focus}
        sidebar={
          <NavigatorPanel
            total={sessionQs.length}
            current={current}
            statusFor={navStatus}
            hideCorrectness={mode === "exam" && !solution}
            solutionNavigation={solutionNavigation}
            onJump={goto}
          />
        }
      >
        {solution && result && (
          <section className="border-b border-border py-4" data-testid="solution-attempt-summary">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  {currentAttemptNumber > 0 ? `Attempt ${currentAttemptNumber}` : "Completed Attempt"}
                </p>
                <h2 className="text-lg font-bold">Solution Summary</h2>
              </div>
              <Badge variant="secondary">Read only</Badge>
            </div>
            <ResultStatGrid flat items={[
              { label: "Score", value: `${result.score}/${result.totalMarks || sessionQs.length}` },
              { label: "Correct", value: result.correct },
              { label: "Wrong", value: result.incorrect },
              { label: "Skipped", value: result.skipped },
              { label: "Accuracy", value: `${result.accuracy}%` },
              { label: "Time Taken", value: formatAttemptTime(result.timeTaken) },
            ]} />
          </section>
        )}
        {solution && <QuestionTimeAnalysis questions={sessionQs} answers={submittedAnswers} records={timing.clock.snapshot()} section={[test.subjectName, test.test_part].filter(Boolean).join(" · ")} />}
        {!solution && (mode === "practice" ? (
          <LivePerformancePanel
            className="md:hidden"
            stats={{
              correct: stats.correct,
              wrong: stats.incorrect,
              skipped: stats.skipped,
              accuracy: stats.accuracy,
              score: stats.score,
              streak: streaks.cur,
              bestStreak: streaks.best,
              remaining: sessionQs.length - stats.attempted,
            }}
          />
        ) : (
          <ExamProgressPanel
            current={current + 1}
            total={sessionQs.length}
            attempted={answeredCount}
            skipped={sessionQs.length - answeredCount}
            marked={Object.values(marked).filter(Boolean).length}
          />
        ))}
        {solution && (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {filteredIndices.length === 0 ? "No questions found in this category." :
              `${filteredIndices.indexOf(current) + 1} of ${filteredIndices.length} ${solutionFilter === "all" ? "All" : solutionFilter === "correct" ? "Correct" : solutionFilter === "wrong" ? "Wrong" : "Skipped"} Questions · Original Question: ${current + 1}`}
          </p>
        )}
        {(!solution || filteredIndices.length > 0) && <>
        <QuestionCard
          key={q.id}
          index={current + 1}
          meta={[test.subjectName, test.test_part]}
          question={q.question_text}
          actions={solution ? (
            <Badge variant="secondary" className="gap-1 text-[11px]"><BookOpen className="h-3 w-3" /> Solution Mode</Badge>
          ) :
            <div className="flex flex-wrap items-center justify-end gap-1">
              {isPractice && <Button variant="outline" className="min-h-11 gap-1.5 border-ai/50 bg-ai/10 px-2.5 text-xs font-semibold text-ai-soft hover:bg-ai/20 hover:text-ai-soft" aria-label="AI Help" title="AI Help"
                disabled={pausing || submitting || !timing.hasLock}
                onClick={() => { clearTimeout(autoAdvance.current); timing.stop(); setAIHelpOpen(true); }}>
                <Brain className="h-4 w-4" /> AI HELP
              </Button>}
              <Button variant="ghost"
                type="button"
                onClick={toggleGuess}
                aria-pressed={!!guessArmed[q.id]}
                aria-label="Toggle guess mode for this question"
                title="Mark this answer as a guess (does not affect scoring)"
                className={cn(
                  "inline-flex min-h-11 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors",
                  guessArmed[q.id]
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/30 text-muted-foreground hover:border-primary/50",
                )}
              >
                <Dice5 className="h-3.5 w-3.5" /> Guess {guessArmed[q.id] ? "ON" : "OFF"}
              </Button>
              <Button variant="ghost"
                type="button"
                onClick={() => toggleMark("review")}
                aria-pressed={marked[q.id] === "review"}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
                  marked[q.id] === "review"
                    ? "text-warning"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Star className={cn("h-4 w-4", marked[q.id] === "review" && "fill-warning")} />
                Mark for Review
              </Button>
            </div>
          }

        >
          {marked[q.id] && (
            <p className="text-[11px] font-semibold text-warning">
              {marked[q.id] === "review" ? "🚩 Marked for Review" : "❓ Marked as Doubt"}
            </p>
          )}
          {solution && !submittedAnswers[q.id] && (
            <p className="text-[11px] font-semibold text-muted-foreground">⚪ Skipped</p>
          )}
          {orderFor(q.id).map((L, oi) => {
            const val = q[`option_${L.toLowerCase()}` as keyof EngineQuestion] as string;
            if (!val || val === "-") return null;
            const selected = (solution ? submittedAnswers : answers)[q.id] === L;
            const isCorrect = q.correct_option === L;
            const state = solution
              ? isCorrect ? selected ? "correct" : "answer" : selected ? "wrong" : "idle"
              : revealedNow
                ? isCorrect ? "correct" : selected ? "wrong" : "dim"
                : selected ? "selected" : "idle";
            return (
              <OptionCard
                key={L}
                letter={LETTERS[oi]}
                text={val}
                state={state}
                answerLabel={solution ? isCorrect ? selected ? "Your answer · Correct" : "Correct answer" : selected ? "Your answer · Incorrect" : undefined : undefined}
                reaction={!solution && selected && celebration.reaction ? (celebration.reaction.correct ? "correct" : "wrong") : undefined}
                disabled={solution || !!revealedNow}
                onClick={() => choose(L)}
              />
            );
          })}
        </QuestionCard>

        {solution ? (
          <div className="space-y-3">
            <div className="rounded-md border bg-card p-3 text-sm test-supporting-content">
              <p>
                <b>Your answer:</b>{" "}
                {submittedAnswers[q.id]
                  ? `${submittedAnswers[q.id] === q.correct_option ? "✅" : "❌"} ${displayLetter(orderFor(q.id), submittedAnswers[q.id])}`
                  : "⚪ Skipped"}
              </p>
              <p><b>Correct answer:</b> ✅ {displayLetter(orderFor(q.id), q.correct_option)}</p>
            </div>
            {q.explanation && (
              <div className="rounded-md border bg-muted/50 p-3 test-supporting-content">
                <p className="mb-1 font-semibold">💡 Explanation</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{q.explanation}</p>
              </div>
            )}
            {history.length > 1 && (
              <div className="rounded-md border p-3 text-xs">
                <p className="mb-2 font-semibold">Attempt History</p>
                <ul className="space-y-1">
                  {history.map((h, n) => {
                    const sel = h.answers?.[q.id];
                    const latest = h.id === attemptId.current;
                    return (
                      <li key={h.id} className={cn("flex flex-wrap gap-2", latest && "font-semibold")}>
                        <span>Attempt {n + 1}{latest ? " (Current)" : ""}</span>
                        <span>{!sel ? "⚪ Skipped" : sel === q.correct_option ? "✅ Correct" : "❌ Wrong"}</span>
                        {sel && <span>Selected: {displayLetter(orderFor(q.id), sel)}</span>}
                        <span className="text-muted-foreground">{new Date(h.created_at).toLocaleDateString()}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        ) : revealedNow && (
          <AnswerFeedback
            correct={answers[q.id] === q.correct_option}
            correctOption={displayLetter(orderFor(q.id), q.correct_option)}
            yourOption={answers[q.id] ? displayLetter(orderFor(q.id), answers[q.id]) : answers[q.id]}

            explanation={q.explanation}
            aiInsight={buildInsight({
              correct: answers[q.id] === q.correct_option,
              subject: test.subjectName,
              chapter: test.test_part,
              wasGuess: !!guesses[q.id],
            })}
            extra={
              answers[q.id] !== q.correct_option && !isPreview && userId ? (
                <p className="px-1 text-xs text-muted-foreground">📓 Saved to your Wrong Questions Notebook.</p>
              ) : undefined
            }
          />
        )}
        </>}

      </TestWorkspace>
      </div>


      <TestBottomNav>
        <Button
          variant="outline"
          className="h-12 min-w-0 rounded-md px-2 md:px-4"
          disabled={previousIndex === undefined}
          onClick={() => { if (previousIndex !== undefined) setCurrent(previousIndex); }}
        >
          <ArrowLeft className="h-4 w-4" /> Previous
        </Button>

        {solution ? (
          <QuestionNavigator
            total={sessionQs.length}
            current={current}
            statusFor={navStatus}
            solutionNavigation={solutionNavigation}
            onJump={goto}
            triggerClassName="h-12 w-full"
          />
        ) : (
          <Button
            variant="outline"
            className={cn("h-12 min-w-0 rounded-md border-warning/45 bg-warning/5 px-1 text-xs text-warning hover:bg-warning/15 hover:text-warning md:px-4 md:text-sm", marked[q.id] === "review" && "border-warning bg-warning/20")}
            onClick={() => toggleMark("review")}
          >
            <Flag className="h-4 w-4" /> Review &amp; Mark
          </Button>
        )}

        {solution ? (
          <Button className="h-12 min-w-0 rounded-md px-2 md:px-4" disabled={nextIndex === undefined} onClick={() => { if (nextIndex !== undefined) setCurrent(nextIndex); }}>
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        ) : current < sessionQs.length - 1 ? (
          <Button className="h-12 min-w-0 rounded-md px-2 md:px-4" onClick={() => setCurrent((c) => c + 1)}>
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            className="h-12 min-w-0 rounded-md px-2 md:px-4"
            disabled={submitting}
            onClick={() => setConfirmSubmit(true)}
          >
            {submitting ? "Saving…" : "Submit Test"}
          </Button>
        )}
      </TestBottomNav>
      <SubmitTestDialog open={confirmSubmit} onOpenChange={setConfirmSubmit}
        attempted={answeredCount} unanswered={sessionQs.length - answeredCount}
        marked={Object.values(marked).filter(Boolean).length}
        time={formatAttemptTime(isPractice ? elapsed : secondsLeft)} timeLabel={isPractice ? "Time Taken" : "Time Left"}
        submitting={submitting} onSubmit={() => { void submit(); }} />
      <ExitTestDialog open={confirmExit && !solution} onOpenChange={setConfirmExit} busy={pausing}
        description={isPractice && canSave
          ? "Your progress will be saved and this test will close. Resume it later from the test page, from the same question."
          : canSave
            ? "This test will not be submitted. Answers saved so far stay with this attempt, which you can resume from the test page."
            : "This test will close without being submitted, and this session is not being saved."}
        onExit={() => { if (isPractice && canSave) void pause(); else onExit(); }} />
      {isPractice && !submitted && aiHelpOpen && <AITeacherDrawer key={`${timingSessionId}:${q.id}`} open={aiHelpOpen} onOpenChange={setAIHelpOpen}
        attemptId={timingSessionId} questionId={q.id} questionNumber={current + 1} subject={test.subjectName || test.test_part}
        userId={userId} active={!submitting && !pausing && timing.hasLock} ready={() => persist("in_progress")} />}
    </div>
  );
}



function MiniStat({ label, value, tone }: { label: string; value: any; tone?: "success" | "danger" }) {
  return (
    <div className={cn(
      "rounded-md border p-2 text-center",
      tone === "success" && "border-success/30 bg-success/10",
      tone === "danger" && "border-destructive/30 bg-destructive/10",
      !tone && "border-border bg-muted/40",
    )}>
      <p className="text-base font-bold leading-none">{value}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function guessInsight(s: {
  total: number; gCorrect: number; guessAccuracy: number;
  knowledgeAccuracy: number; guessPct: number;
}) {
  const parts: string[] = [];
  parts.push(`You guessed ${s.total} question${s.total === 1 ? "" : "s"}.`);
  parts.push(`Your Guess Accuracy is ${s.guessAccuracy}%.`);
  if (s.guessPct >= 40) parts.push("High Guess Dependency — try to strengthen core concepts instead of relying on guesses.");
  else if (s.guessPct >= 20) parts.push("Balanced Guess Strategy — keep improving your first-instinct accuracy.");
  else parts.push("Low Guess Dependency — most answers are knowledge-based, keep it up!");
  if (s.guessAccuracy >= 60 && s.total >= 3) parts.push("Your educated-guessing skill is strong.");
  else if (s.total >= 3 && s.guessAccuracy < 35) parts.push("Try eliminating 1–2 options before guessing to raise your odds.");
  if (s.knowledgeAccuracy && s.knowledgeAccuracy - s.guessAccuracy >= 25) {
    parts.push("Knowledge answers are significantly more accurate than guesses — trust what you know.");
  }
  return parts.join(" ");
}
