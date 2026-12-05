import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, MetricCard } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, BookOpen, ChevronRight, Flame, FolderOpen, XCircle } from "lucide-react";
import { loadRepeatedItems, summarize } from "@/lib/repeatedMistakes";
import { loadSubjects, loadOverviewCounts, type SubjectNode } from "@/lib/appTestMistakes";

/**
 * ❌ APP TEST MISTAKES — level 1 (Subjects).
 * Hierarchy: Subject → Chapter → Test → Question.
 * Only active mistakes are listed; mastered questions stay as a statistic.
 */
export default function AppTestMistakes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState<SubjectNode[]>([]);
  const [counts, setCounts] = useState({ active: 0, mastered: 0 });
  const [loading, setLoading] = useState(true);
  const [repeated, setRepeated] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      if (!user) { setLoading(false); return; }
      const [s, c] = await Promise.all([loadSubjects(user.id), loadOverviewCounts(user.id)]);
      setSubjects(s);
      setCounts(c);
      setLoading(false);
      loadRepeatedItems(user.id).then((r) => setRepeated(summarize(r).repeated)).catch(() => setRepeated(null));
    })();
  }, [user]);

  const activeSubjects = subjects.filter((s) => s.active > 0);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Learn & improve" title="App Test Mistakes" description="Subject → Chapter → Test → Question · 2 बार सही ⇒ Mastered" actions={<Button variant="outline" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-4 w-4" />Home</Button>} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <MetricCard label="Active mistakes" value={loading ? "—" : counts.active} icon={<XCircle />} />
        <MetricCard label="Subjects" value={loading ? "—" : activeSubjects.length} icon={<BookOpen />} />
        <MetricCard label="Mastered" value={loading ? "—" : counts.mastered} icon={<FolderOpen />} className="text-success" />
      </div>

      <Link to="/app-test-mistakes/repeated" aria-label="Repeated Mistakes Intelligence">
        <div className="group flex items-center gap-4 border-l-2 border-destructive bg-destructive/5 p-5 transition-colors hover:bg-destructive/10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive"><Flame className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">🔥 Repeated Mistakes Intelligence</p>
            <p className="text-xs text-muted-foreground">{repeated == null ? "Loading…" : `${repeated} question${repeated !== 1 ? "s" : ""} wrong 2+ times`}</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </div>
      </Link>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
      ) : activeSubjects.length === 0 ? (
        <div className="glass-card rounded-lg p-10 text-center text-muted-foreground">
          <FolderOpen className="mx-auto h-10 w-10" />
          <p className="mt-3 font-semibold">कोई active App Test mistake नहीं</p>
          <p className="mt-1 text-sm">कोई App Test दें — गलत और छूटे हुए questions अपने आप यहाँ आ जाएंगे।</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {activeSubjects.map((s) => (
            <Link key={s.subject_id} to={`/app-test-mistakes/subject/${s.subject_id}`}>
              <div className="group glass-card flex h-full items-center gap-4 rounded-lg p-5 transition-colors hover:border-primary/40">
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{s.name}</p>
                  {s.name_hi && <p className="truncate text-xs text-muted-foreground">{s.name_hi}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {s.active} active mistake{s.active !== 1 ? "s" : ""} · {s.chapters} chapter{s.chapters !== 1 ? "s" : ""}
                    {s.mastered > 0 && <span className="text-success"> · {s.mastered} mastered</span>}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
