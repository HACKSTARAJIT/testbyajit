import { useMemo, useState, useSyncExternalStore } from "react";
import { Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatQuestionTime, timingOverview, type QuestionTimingClock, type QuestionTimings } from "@/lib/questionTiming";
import { solutionStatus, type SolutionFilter } from "@/lib/solutionFilters";
import type { EngineQuestion } from "@/components/TestEngine";

export function LiveQuestionTimer({ clock, questionId }: { clock: QuestionTimingClock; questionId: string }) {
  const milliseconds = useSyncExternalStore(clock.subscribe, () => Math.floor(clock.milliseconds(questionId) / 1000) * 1000);
  return <div role="timer" aria-label="Question time" className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs text-muted-foreground">
    <Clock3 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
    <span className="hidden min-[1500px]:inline">Question Time</span><span className="min-w-12 text-sm font-semibold tabular-nums text-foreground">{formatQuestionTime(milliseconds)}</span>
  </div>;
}

export function QuestionTimeAnalysis({ questions, answers, records, section }: {
  questions: EngineQuestion[]; answers: Record<string, string>; records: QuestionTimings; section?: string | null;
}) {
  const [filter, setFilter] = useState<SolutionFilter>("all");
  const [sort, setSort] = useState("order");
  const overview = useMemo(() => timingOverview(records, questions.map((q) => q.id)), [records, questions]);
  const allRows = questions.map((question, index) => ({ question, number: index + 1,
    status: solutionStatus(question, answers), record: records[question.id] }));
  const rows = allRows.filter((row) => filter === "all" || row.status === filter).sort((a, b) => {
    if (sort === "order") return a.number - b.number;
    if (!a.record) return b.record ? 1 : a.number - b.number;
    if (!b.record) return -1;
    return (sort === "highest" ? b.record.milliseconds - a.record.milliseconds : a.record.milliseconds - b.record.milliseconds) || a.number - b.number;
  });
  const slowest = allRows.filter((row) => row.record).sort((a, b) => (b.record?.milliseconds ?? 0) - (a.record?.milliseconds ?? 0)).slice(0, 5);
  const display = (value: number | null) => value === null ? "Unavailable" : formatQuestionTime(value);
  return <section aria-label="Question Time Analysis" className="min-w-0 space-y-4 border-t border-border py-5">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Clock3 className="h-5 w-5 text-primary" />Question Time Analysis</h2>
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {[["Total Active Time", overview.recorded ? display(overview.total) : "Unavailable"], ["Average Time", display(overview.average)],
        ["Longest Time", display(overview.longest)], ["Shortest Time", display(overview.shortest)],
        ["Recorded Questions", `${overview.recorded} / ${questions.length}`], ["Total Questions", questions.length]].map(([label, value]) =>
        <div key={label} className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}
    </div>
    {overview.recorded < questions.length && <p className="text-xs text-muted-foreground">Timing unavailable for {questions.length - overview.recorded} questions. Missing records are excluded from averages.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1" aria-label="Time analysis filters">
        {(["all", "correct", "wrong", "skipped"] as const).map((value) => <Button key={value} size="sm" variant={value === filter ? "default" : "outline"}
          aria-pressed={value === filter} onClick={() => setFilter(value)}>{value === "wrong" ? "Incorrect" : value[0].toUpperCase() + value.slice(1)}</Button>)}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">Sort
        <select aria-label="Sort question times" value={sort} onChange={(event) => setSort(event.target.value)} className="h-11 max-w-full rounded-md border border-input bg-background px-2 text-foreground">
          <option value="order">Original Question Order</option><option value="highest">Highest Time First</option><option value="lowest">Lowest Time First</option>
        </select>
      </label>
    </div>
    <div className="max-h-96 overflow-auto rounded-md border border-border">
      <table className="w-full text-left text-xs sm:text-sm"><thead className="sticky top-0 bg-card"><tr>
        {["Question", "Subject/Section", "Answer Status", "Time Spent", "Visits"].map((label) => <th key={label} className="px-2 py-3 font-medium">{label}</th>)}
      </tr></thead><tbody>{rows.map((row) => <tr key={row.question.id} className="border-t border-border">
        <td className="px-2 py-3">Q{row.number}</td><td className="max-w-32 break-words px-2 py-3">{section || "—"}</td>
        <td className="px-2 py-3">{row.status === "wrong" ? "Incorrect" : row.status === "correct" ? "Correct" : "Skipped"}</td>
        <td className="px-2 py-3 tabular-nums">{row.record ? formatQuestionTime(row.record.milliseconds) : "Unavailable"}</td>
        <td className="px-2 py-3 tabular-nums">{row.record?.visits ?? "—"}</td>
      </tr>)}</tbody></table>
      {!rows.length && <p className="p-4 text-sm text-muted-foreground">No matching questions.</p>}
    </div>
    {overview.recorded > 0 && <>
      <h3 className="text-sm font-semibold">Time by Question</h3>
      <div aria-label="Question time bar chart" className="max-h-72 space-y-2 overflow-y-auto pr-2">
        {rows.filter((row) => row.record).map((row) => <div key={row.question.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-xs">
          <span>Q{row.number}</span><div className="h-3 overflow-hidden rounded-sm bg-muted"><div className={row.record?.milliseconds === overview.longest ? "h-full bg-copper" : "h-full bg-primary"}
            style={{ width: `${overview.longest ? (row.record?.milliseconds ?? 0) / overview.longest * 100 : 0}%` }} /></div>
          <span className="text-right tabular-nums">{formatQuestionTime(row.record?.milliseconds ?? 0)}</span>
        </div>)}
      </div>
      <h3 className="text-sm font-semibold">Slowest Questions</h3>
      <ol className="space-y-1 text-sm">{slowest.map((row) => <li key={row.question.id} className="flex justify-between gap-2"><span>Q{row.number}</span><span className="tabular-nums">{formatQuestionTime(row.record?.milliseconds ?? 0)}</span></li>)}</ol>
    </>}
  </section>;
}