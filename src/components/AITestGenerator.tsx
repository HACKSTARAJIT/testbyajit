import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sparkles, Loader2, Trash2, Plus, Upload, FileText, CheckCircle2, AlertTriangle, ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";
import { parseMCQs, type ParsedQuestion } from "@/lib/mcqParser";
import { extractTextFromFile } from "@/lib/extractText";
import { loadTestWithQuestions } from "@/lib/testLoader";
import { TestEngine, type EngineQuestion } from "@/components/TestEngine";

import { AdvancedMathsImporter } from "./AdvancedMathsImporter";
import { mathsIssues, type MathsQuestion } from "@/lib/advancedMathsParser";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const LETTERS = ["A", "B", "C", "D"] as const;
const EXAMPLE = `1. What is the capital of India?
A. Mumbai
B. Delhi
C. Chennai
D. Kolkata
Answer: B

2. Which planet is known as the Red Planet?
A. Earth
B. Venus
C. Mars
D. Jupiter
Answer: C`;

export function AITestGenerator(props: any) {
  return <Tabs defaultValue="standard" className="space-y-4">
    <TabsList className="grid h-auto w-full grid-cols-2">
      <TabsTrigger value="standard" className="whitespace-normal">Standard MCQ Format</TabsTrigger>
      <TabsTrigger value="maths" className="whitespace-normal">Advanced Maths Format</TabsTrigger>
    </TabsList>
    <TabsContent value="standard" forceMount className="data-[state=inactive]:hidden"><TestGeneratorFlow {...props} /></TabsContent>
    <TabsContent value="maths" forceMount className="data-[state=inactive]:hidden"><TestGeneratorFlow {...props} advanced /></TabsContent>
  </Tabs>;
}

function TestGeneratorFlow({ subjects, chapters, reload, advanced = false }: any) {
  const [step, setStep] = useState<"input" | "preview">("input");
  const [rawText, setRawText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [published, setPublished] = useState<{ id: string; title: string; count: number } | null>(null);

  // config
  const [subjectId, setSubjectId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [testName, setTestName] = useState("");
  const [testPart, setTestPart] = useState("");
  const [totalMarks, setTotalMarks] = useState("");
  const [timeLimit, setTimeLimit] = useState("30");

  const subjChapters = chapters.filter((c: any) => c.subject_id === subjectId);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setExtracting(true);
    try {
      const text = await extractTextFromFile(file);
      setRawText(text);
      toast.success("File loaded. Now click Detect Questions.");
    } catch (e: any) {
      toast.error(e.message || "Could not read file");
    } finally {
      setExtracting(false);
    }
  };

  const detect = () => {
    if (!rawText.trim()) return toast.error("Paste or upload MCQ text first");
    const parsed = parseMCQs(rawText);
    if (parsed.length === 0) return toast.error("No questions detected. Check the format.");
    setQuestions(parsed);
    if (!totalMarks) setTotalMarks(String(parsed.length));
    setStep("preview");
    toast.success(`${parsed.length} question(s) detected`);
  };

  const update = (i: number, field: keyof ParsedQuestion, value: string) =>
    setQuestions((prev) => prev.map((q, idx) => (idx === i ? { ...q, [field]: value } : q)));

  const removeQ = (i: number) => setQuestions((prev) => prev.filter((_, idx) => idx !== i));
  const addQ = () =>
    setQuestions((prev) => [
      ...prev,
      { question: "", option_a: "", option_b: "", option_c: "", option_d: "", correct_option: "A", explanation: "" },
    ]);

  const missing = useMemo(
    () => questions.filter((q) => !q.question.trim() || !q.correct_option || !q.option_a || !q.option_b).length,
    [questions]
  );

  const previewQuestions: EngineQuestion[] = useMemo(
    () => questions.map((q, i) => ({
      id: `preview-${i}`,
      question_text: q.question,
      option_a: q.option_a, option_b: q.option_b,
      option_c: q.option_c || "-", option_d: q.option_d || "-",
      correct_option: q.correct_option, explanation: q.explanation,
      marks: 1,
    })),
    [questions]
  );

  const subjectName = subjects.find((s: any) => s.id === subjectId)?.name;
  const chapterName = chapters.find((c: any) => c.id === chapterId)?.name;

  const publish = async () => {
    if (!subjectId) return toast.error("Select a subject");
    if (!testName.trim()) return toast.error("Enter a test name");
    if (questions.length === 0) return toast.error("No questions to publish");
    const bad = questions.filter((q) => advanced
      ? mathsIssues({ ...q, chapter: "", set: "", asked: "", exams: "", selected: true, sourceIssues: [] } as MathsQuestion).length > 0
      : !q.question.trim() || !q.correct_option || !q.option_a || !q.option_b);
    if (bad.length > 0) return toast.error(`${bad.length} question(s) missing text/options/answer. Fix them first.`);

    setPublishing(true);
    try {
      const marks = Number(totalMarks) || questions.length;
      const perQ = Math.max(1, Math.round(marks / questions.length));
      const { data: test, error: tErr } = await supabase
        .from("tests")
        .insert({
          subject_id: subjectId,
          chapter_id: chapterId || null,
          title: testName.trim(),
          test_part: testPart.trim() || null,
          duration_minutes: Number(timeLimit) || 30,
          total_marks: marks,
          total_questions: questions.length,
          is_published: true,
        } as any)
        .select("id")
        .single();
      if (tErr) throw tErr;

      const rows = questions.map((q, idx) => ({
        test_id: test.id,
        question_text: q.question.trim(),
        option_a: q.option_a.trim(),
        option_b: q.option_b.trim(),
        option_c: q.option_c.trim() || "-",
        option_d: q.option_d.trim() || "-",
        correct_option: q.correct_option,
        explanation: q.explanation?.trim() || null,
        marks: perQ,
        sort_order: idx,
        ...(advanced ? { chapter_id: chapterId || null, content: { advanced_maths: { ...(q as any).import_metadata, chapter: chapterName || "", set: testPart } } } : {}),
      }));

      // insert in batches to support very large imports (1000+)
      const BATCH = 200;
      for (let i = 0; i < rows.length; i += BATCH) {
        const { error } = await supabase.from("questions").insert(rows.slice(i, i + BATCH) as any);
        if (error) throw error;
      }

      // verify the published test actually contains all questions
      const { count } = await supabase.from("questions").select("id", { count: "exact", head: true }).eq("test_id", test.id);
      if ((count ?? 0) !== questions.length) {
        throw new Error(`Verification failed: saved ${count ?? 0}/${questions.length} questions. Please retry.`);
      }

      // final validation: load the test EXACTLY like the Student Test page does
      const studentView = await loadTestWithQuestions(test.id, null, { isAdmin: true });
      if (studentView.testError || studentView.questionsError) {
        throw new Error(`Student page cannot load this test: ${studentView.testError || studentView.questionsError}`);
      }
      if (studentView.questions.length !== questions.length) {
        throw new Error(`Student query returned ${studentView.questions.length}/${questions.length} questions. Publish incomplete — please retry.`);
      }

      setPublished({ id: test.id, title: testName.trim(), count: studentView.questions.length });
      toast.success(`Test "${testName}" published & verified — students can load all ${studentView.questions.length} questions!`);

      // Fire-and-forget: AI pipeline runs in background — quality analyser, then embeddings, then similarity detector.
      (async () => {
        try {
          const { data: qa, error: qaErr } = await supabase.functions.invoke("analyze-test-questions", { body: { testId: test.id } });
          if (qaErr || (qa as any)?.error) throw new Error((qaErr as any)?.message || (qa as any)?.error);
          toast.success(`AJIT AI analysed ${(qa as any)?.analyzed ?? 0} question(s).`);

          const { data: em, error: emErr } = await supabase.functions.invoke("embed-questions", { body: { testId: test.id } });
          if (emErr || (em as any)?.error) throw new Error((emErr as any)?.message || (em as any)?.error);

          const { data: sim, error: simErr } = await supabase.functions.invoke("find-similar-questions", { body: { testId: test.id } });
          if (simErr || (sim as any)?.error) throw new Error((simErr as any)?.message || (sim as any)?.error);
          const flagged = (sim as any)?.analysed ?? 0;
          if (flagged > 0) toast.success(`Similarity scan complete — review flagged duplicates in the Similarity panel.`);
        } catch (e: any) {
          console.error("AI pipeline error", e);
          toast.error(`AI post-processing failed: ${e.message ?? e}. Retry from the test's AI/Similarity panels.`);
        }
      })();

      // reset
      setStep("input"); setRawText(""); setQuestions([]);
      setTestName(""); setTestPart(""); setTotalMarks(""); setChapterId("");
      reload?.();
    } catch (e: any) {
      toast.error(e.message || "Failed to publish");
    } finally {
      setPublishing(false);
    }
  };

  if (step === "preview") {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="h-5 w-5 text-secondary" /> Preview & Edit — {questions.length} Questions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Subject *</Label>
                <Select value={subjectId} onValueChange={(v) => { setSubjectId(v); setChapterId(""); }}>
                  <SelectTrigger><SelectValue placeholder="Select subject" /></SelectTrigger>
                  <SelectContent>{subjects.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Chapter</Label>
                <Select value={chapterId} onValueChange={setChapterId}>
                  <SelectTrigger><SelectValue placeholder="General" /></SelectTrigger>
                  <SelectContent>{subjChapters.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Test Name *</Label><Input value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="e.g. Geography Mock 1" /></div>
              <div><Label>Test Part</Label><Input value={testPart} onChange={(e) => setTestPart(e.target.value)} placeholder="e.g. Part 1" /></div>
              <div><Label>Total Marks</Label><Input type="number" value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)} /></div>
              <div><Label>Time Limit (minutes)</Label><Input type="number" value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">Total Questions: {questions.length}</Badge>
              {missing > 0 ? (
                <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> {missing} need review</Badge>
              ) : (
                <Badge className="gap-1 bg-green-600"><CheckCircle2 className="h-3 w-3" /> All complete</Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/40 p-3 text-sm sm:grid-cols-3">
              <Summary label="Test Name" value={testName || "—"} />
              <Summary label="Subject" value={subjectName || "—"} />
              <Summary label="Chapter" value={chapterName || "General"} />
              <Summary label="Total Questions" value={String(questions.length)} />
              <Summary label="Total Marks" value={totalMarks || String(questions.length)} />
              <Summary label="Status" value={missing > 0 ? "Not ready" : "Ready to publish"} />
              {advanced && <p className="col-span-full text-xs text-muted-foreground">Selected chapter/set, asked frequency and exam names stay attached to each question. No existing questions are overwritten.</p>}
            </div>
          </CardContent>
        </Card>

        <Dialog open={showPreview} onOpenChange={setShowPreview}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto p-4">
            <DialogHeader><DialogTitle>Preview (exactly like the student test)</DialogTitle></DialogHeader>
            {previewQuestions.length > 0 && (
              <TestEngine
                test={{ id: "preview", title: testName || "Preview Test", duration_minutes: Number(timeLimit) || 30, total_marks: Number(totalMarks) || questions.length }}
                questions={previewQuestions}
                mode="exam"
                isPreview
                onExit={() => setShowPreview(false)}
              />
            )}
          </DialogContent>
        </Dialog>


        <div className="space-y-3">
          {questions.map((q, i) => {
            const incomplete = !q.question.trim() || !q.correct_option || !q.option_a || !q.option_b;
            return (
              <Card key={i} className={incomplete ? "border-destructive/50" : ""}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start gap-2">
                    <Badge variant="outline" className="mt-1 shrink-0">Q{i + 1}</Badge>
                    <Textarea className="flex-1" value={q.question} onChange={(e) => update(i, "question", e.target.value)} placeholder="Question text" />
                    <Button size="icon" variant="ghost" onClick={() => removeQ(i)} aria-label="Remove question"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {LETTERS.map((L) => {
                      const field = `option_${L.toLowerCase()}` as keyof ParsedQuestion;
                      const selected = q.correct_option === L;
                      return (
                        <div key={L} className="flex items-center gap-2">
                          <Button
                            type="button" size="sm"
                            variant={selected ? "default" : "outline"}
                            className="w-9 shrink-0"
                            onClick={() => update(i, "correct_option", L)}
                            title="Mark correct"
                          >{L}</Button>
                          <Input value={q[field] as string} onChange={(e) => update(i, field, e.target.value)} placeholder={`Option ${L}`} />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="shrink-0 text-xs text-muted-foreground">Correct: {q.correct_option || "—"}</Label>
                    <Input value={q.explanation} onChange={(e) => update(i, "explanation", e.target.value)} placeholder="Explanation (optional)" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background/95 py-3 backdrop-blur">
          <Button variant="outline" onClick={() => setStep("input")}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Button>
          <Button variant="outline" onClick={addQ}><Plus className="mr-1 h-4 w-4" /> Add Question</Button>
          <Button variant="secondary" onClick={() => setShowPreview(true)} disabled={questions.length === 0}>
            <Eye className="mr-1 h-4 w-4" /> Preview Test
          </Button>
          <Button onClick={publish} disabled={publishing || questions.length === 0} className="ml-auto">
            {publishing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />} Publish Test
          </Button>
        </div>
      </div>
    );
  }

  if (advanced && !published) return <AdvancedMathsImporter batchReady={Boolean(subjectId && chapterId)} selectors={
    <div className="grid gap-3 sm:grid-cols-3">
      <div><Label>Subject *</Label><Select value={subjectId} onValueChange={v => { setSubjectId(v); setChapterId(""); }}><SelectTrigger aria-label="Maths subject"><SelectValue placeholder="Select subject" /></SelectTrigger><SelectContent>{subjects.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
      <div><Label>Chapter *</Label><Select value={chapterId} onValueChange={setChapterId} disabled={!subjectId}><SelectTrigger aria-label="Maths chapter"><SelectValue placeholder="Select chapter" /></SelectTrigger><SelectContent>{subjChapters.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
      <div><Label htmlFor="maths-batch-set">Set / Test Part (optional)</Label><Input id="maths-batch-set" value={testPart} onChange={e => setTestPart(e.target.value)} placeholder="Uses existing Test Part" /></div>
    </div>
  } onConfirm={qs => {
    setQuestions(qs.map(q => ({ ...q, import_metadata: { ...(q as any).import_metadata, chapter: chapterName || "", set: testPart } })));
    setTestName([chapterName, testPart].filter(Boolean).join(" — "));
    setTotalMarks(String(qs.length)); setStep("preview");
  }} />;

  return (
    <div className="space-y-4">
    {published && (
      <Card className="border-green-500/40 bg-green-500/5">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-5 w-5 text-green-600" /> "{published.title}" published successfully
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Summary label="Total Questions" value={String(published.count)} />
            <Summary label="Test Status" value="Published" />
            <Summary label="Test ID" value={published.id} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link to={`/test/${published.id}`}><Eye className="mr-1 h-4 w-4" /> Preview as Student</Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPublished(null)}>Dismiss</Button>
          </div>
        </CardContent>
      </Card>
    )}
    {!advanced && <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="h-5 w-5 text-secondary" /> AI Test Generator
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Paste or upload MCQs and generate a complete online test automatically. Supports TXT, DOCX & PDF, and very large imports (100–1000+ questions).
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <label>
            <input type="file" accept=".txt,.docx,.pdf" className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)} />
            <Button asChild variant="outline" disabled={extracting}>
              <span>{extracting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />} Upload TXT / DOCX / PDF</span>
            </Button>
          </label>
          <Button variant="ghost" onClick={() => setRawText(EXAMPLE)}><FileText className="mr-1 h-4 w-4" /> Load example</Button>
        </div>

        <div>
          <Label>Paste MCQ Text</Label>
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={EXAMPLE}
            className="min-h-[280px] font-mono text-sm"
          />
        </div>

        <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
          <p className="font-medium">Expected format:</p>
          <pre className="mt-1 whitespace-pre-wrap">{`Question text?
A. Option
B. Option
C. Option
D. Option
Answer: B
Explanation: (optional)`}</pre>
        </div>

        <Button onClick={detect} className="w-full">
          <Sparkles className="mr-1 h-4 w-4" /> Detect Questions & Preview
        </Button>
      </CardContent>
    </Card>}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-background p-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="truncate font-semibold">{value}</p>
    </div>
  );
}

