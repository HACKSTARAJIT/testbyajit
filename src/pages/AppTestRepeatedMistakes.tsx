import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Flame, Play } from "lucide-react";
import { PracticeRunner } from "@/components/PracticeRunner";
import type { PracticeQuestion } from "@/lib/revisionPractice";
import { APP_TEST_MASTERY_TARGET } from "@/lib/appTestMistakes";
import {
  applyFilters, loadPracticeQuestions, loadQuestionHistory, loadRepeatedItems, selectWeakest, summarize,
  TIER_LABEL, type CountFilter, type Filters, type MistakeTier, type PracticeScope, type RepeatedItem, type SortKey,
} from "@/lib/repeatedMistakes";

const TIER_CLASS: Record<MistakeTier, string> = {
  normal: "border-border text-muted-foreground",
  repeated: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  high: "border-orange-500/50 bg-orange-500/15 text-orange-600 dark:text-orange-400",
  critical: "border-destructive/60 bg-destructive/15 text-destructive",
};

const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

const COUNT_FILTERS: [CountFilter, string][] = [
  ["all", "All"], ["once", "Wrong Once"], ["2plus", "Wrong 2+ Times"], ["4plus", "Wrong 4+ Times"],
  ["critical", "Critical (6+)"], ["recent", "Recently Wrong"], ["mastered", "Mastered Repeated"],
];

export default function AppTestRepeatedMistakes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<RepeatedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<Filters>({ count: "2plus", subject: "all", chapter: "all", test: "all", sort: "priority" });
  const [scope, setScope] = useState<PracticeScope>("all");
  const [practice, setPractice] = useState<PracticeQuestion[] | null>(null);
  const [open, setOpen] = useState<RepeatedItem | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try { setItems(await loadRepeatedItems(user.id)); setError(null); }
    catch (e: any) { setError(e?.message ?? "Could not load"); }
    setLoading(false);
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => applyFilters(items, f), [items, f]);
  const summary = useMemo(() => summarize(items), [items]);
  const options = useMemo(() => {
    const subj = new Map<string, string>(), chap = new Map<string, string>(), tests = new Map<string, string>();
    items.forEach((i) => {
      if (i.subject_id) subj.set(i.subject_id, i.subject);
      if (i.chapter_id && (f.subject === "all" || i.subject_id === f.subject)) chap.set(i.chapter_id, i.chapter);
      i.test_ids.forEach((t) => tests.set(t, i.test_ids.length === 1 ? i.test_name : tests.get(t) ?? t.slice(0, 8)));
    });
    return { subj: [...subj], chap: [...chap], tests: [...tests] };
  }, [items, f.subject]);
  const weakest = useMemo(() => selectWeakest(items, scope), [items, scope]);

  const startPractice = async () => {
    const qs = await loadPracticeQuestions(weakest.map((w) => w.question_id));
    if (qs.length) setPractice(qs);
  };

  if (practice && user) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => { setPractice(null); load(); }}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Repeated Mistakes
        </Button>
        <PracticeRunner
          userId={user.id} source="wrong_questions" sourceKey={`repeated:${scope}`}
          title="🔥 Weakest Questions Practice" subject="App Test Mistakes" chapter="Repeated Mistakes"
          questions={practice} onExit={() => { setPractice(null); load(); }} onFinished={load}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <Button variant="ghost" size="sm" onClick={() => navigate("/app-test-mistakes")}>
        <ArrowLeft className="mr-1 h-4 w-4" /> App Test Mistakes
      </Button>

      <div className="glass-card rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-destructive/15 p-3 text-destructive"><Flame className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-xl font-bold sm:text-2xl">🔥 Repeated Mistakes Intelligence</h1>
            <p className="text-xs text-muted-foreground">Wrong Count = submitted App Tests में गलत जवाब (skip, practice, solution review नहीं गिने जाते)</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[["Total Repeated", summary.repeated], ["High Priority", summary.high], ["Critical", summary.critical],
          ["Wrong 2+ Times", summary.twoPlus], ["Wrong 4+ Times", summary.fourPlus]].map(([l, v]) => (
          <div key={l as string} className="glass-card rounded-2xl p-3 text-center">
            <p className="font-display text-2xl font-bold">{loading ? "—" : v}</p>
            <p className="text-[11px] text-muted-foreground">{l}</p>
          </div>
        ))}
      </div>

      <div className="glass-card space-y-3 rounded-2xl p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={scope} onValueChange={(v) => setScope(v as PracticeScope)}>
            <SelectTrigger className="sm:w-56" aria-label="Practice scope"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Repeated Questions</SelectItem>
              <SelectItem value="2plus">Wrong 2+ Times</SelectItem>
              <SelectItem value="4plus">Wrong 4+ Times</SelectItem>
              <SelectItem value="critical">Critical Only</SelectItem>
            </SelectContent>
          </Select>
          <Button className="flex-1 rounded-xl" disabled={weakest.length === 0} onClick={startPractice}>
            <Play className="mr-2 h-4 w-4" /> 🔥 Practice My Weakest Questions ({weakest.length})
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">Order: Critical → High Priority → Repeated · active (non-mastered) questions only · existing 2-correct mastery rule applies.</p>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {COUNT_FILTERS.map(([k, l]) => (
          <Button key={k} size="sm" variant={f.count === k ? "default" : "outline"} className="shrink-0 rounded-full"
            onClick={() => setF({ ...f, count: k })}>{l}</Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Select value={f.subject} onValueChange={(v) => setF({ ...f, subject: v, chapter: "all" })}>
          <SelectTrigger aria-label="Subject"><SelectValue placeholder="Subject" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All Subjects</SelectItem>{options.subj.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={f.chapter} onValueChange={(v) => setF({ ...f, chapter: v })}>
          <SelectTrigger aria-label="Chapter"><SelectValue placeholder="Chapter" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All Chapters</SelectItem>{options.chap.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={f.test} onValueChange={(v) => setF({ ...f, test: v })}>
          <SelectTrigger aria-label="Test"><SelectValue placeholder="Test" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All Tests</SelectItem>{options.tests.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={f.sort} onValueChange={(v) => setF({ ...f, sort: v as SortKey })}>
          <SelectTrigger aria-label="Sort"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="priority">Highest Priority</SelectItem>
            <SelectItem value="highest">Highest Wrong Count</SelectItem>
            <SelectItem value="lowest">Lowest Wrong Count</SelectItem>
            <SelectItem value="recent">Most Recent Wrong</SelectItem>
            <SelectItem value="oldest">Oldest Wrong</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : visible.length === 0 ? (
        <div className="glass-card rounded-3xl p-8 text-center text-sm text-muted-foreground">इस filter में कोई question नहीं।</div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{visible.length} question{visible.length !== 1 ? "s" : ""}</p>
          {visible.map((i) => (
            <div key={i.question_id} data-testid="repeated-card"
              className={`glass-card space-y-2 rounded-2xl border p-4 ${i.tier === "critical" ? "border-destructive/50" : "border-transparent"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{i.subject} → {i.chapter} · {i.test_name}</p>
                <div className="flex flex-wrap gap-1.5">
                  {i.mastered && <Badge variant="outline" className="border-emerald-500/50 text-[10px] text-emerald-600 dark:text-emerald-400">Mastered</Badge>}
                  {i.tier ? <Badge variant="outline" className={`text-[10px] ${TIER_CLASS[i.tier]}`}>{TIER_LABEL[i.tier]}</Badge>
                    : <Badge variant="outline" className="text-[10px]">Historical count unavailable</Badge>}
                </div>
              </div>
              <p className="line-clamp-3 text-sm leading-relaxed">{i.question_text ?? "Question"}</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
                <p>Wrong Count: <span className="font-semibold text-foreground">{i.wrong_count ?? "Unavailable"}</span>{i.wrong_count != null && <span className="text-[10px]"> (verified)</span>}</p>
                <p>Different Tests: <span className="font-semibold text-foreground">{i.different_tests}</span></p>
                <p>First Wrong: {fmt(i.first_wrong_at)}</p>
                <p>Last Wrong: {fmt(i.last_wrong_at)}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">{i.mastered ? "Mastered" : "Active"} · Correct practice {i.practice_correct_count}/{APP_TEST_MASTERY_TARGET}</p>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setOpen(i)}>View Question</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {open && user && <HistoryDialog item={open} userId={user.id} onClose={() => setOpen(null)} />}
    </div>
  );
}

function HistoryDialog({ item, userId, onClose }: { item: RepeatedItem; userId: string; onClose: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadQuestionHistory>> | null>(null);
  useEffect(() => { loadQuestionHistory(userId, item.question_id).then(setData); }, [userId, item.question_id]);
  const q = data?.question;
  const optText = (k: string | null) => (k && q ? `${k}. ${q[`option_${k.toLowerCase()}`] ?? ""}` : "—");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>🔥 Mistake History</DialogTitle></DialogHeader>
        {!data ? <Skeleton className="h-40" /> : (
          <div className="space-y-3 text-sm">
            <p className="leading-relaxed">{q?.question_text ?? item.question_text}</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <p>Total Wrong: <b>{item.wrong_count ?? "Unavailable"}</b></p>
              <p>Different Tests: <b>{item.different_tests}</b></p>
              <p>First Wrong: {fmt(item.first_wrong_at)}</p>
              <p>Last Wrong: {fmt(item.last_wrong_at)}</p>
              <p>Mastery: <b>{item.mastered ? "Mastered" : "Active"}</b></p>
              <p>Correct practice: <b>{item.practice_correct_count}/{APP_TEST_MASTERY_TARGET}</b></p>
            </div>
            <p className="text-xs">सही जवाब: <span className="font-medium text-emerald-600 dark:text-emerald-400">{optText(q?.correct_option ?? null)}</span></p>
            {q?.explanation && <p className="rounded-xl bg-muted/40 p-2 text-xs text-muted-foreground">{q.explanation}</p>}
            <div>
              <p className="mb-1 text-xs font-semibold">Wrong History (submitted App Tests)</p>
              {data.timeline.length === 0 ? <p className="text-xs text-muted-foreground">कोई saved attempt history नहीं मिली।</p> : (
                <ol className="space-y-1">
                  {data.timeline.map((t, idx) => (
                    <li key={t.attempt_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-2 py-1.5 text-xs">
                      <span>Attempt {idx + 1} — <b className={t.result === "wrong" ? "text-destructive" : t.result === "correct" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                        {t.result === "wrong" ? "Wrong" : t.result === "correct" ? "Correct" : "Skipped"}</b>
                        {t.result === "wrong" && t.selected && <span className="text-muted-foreground"> · chose {optText(t.selected)}</span>}</span>
                      <span className="text-muted-foreground">{fmt(t.at)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
