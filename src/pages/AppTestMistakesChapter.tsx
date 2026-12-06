import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ChevronRight, ClipboardList, FolderOpen } from "lucide-react";
import { loadTests, loadChapterName, type TestNode } from "@/lib/appTestMistakes";

/** ❌ App Test Mistakes — level 3 (Tests inside one Chapter). */
export default function AppTestMistakesChapter() {
  const { subjectId = "", chapterId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tests, setTests] = useState<TestNode[]>([]);
  const [chapterName, setChapterName] = useState("Chapter");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!user) { setLoading(false); return; }
      const [t, name] = await Promise.all([
        loadTests(user.id, subjectId, chapterId),
        loadChapterName(chapterId),
      ]);
      setTests(t);
      setChapterName(name);
      setLoading(false);
    })();
  }, [user, subjectId, chapterId]);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate(`/app-test-mistakes/subject/${subjectId}`)}>
        <ArrowLeft className="mr-1 h-4 w-4" /> Chapters
      </Button>

      <div className="rounded-lg bg-info/10 p-6 text-foreground shadow-lg">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-muted/50 p-3"><ClipboardList className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-2xl font-semibold">{chapterName}</h1>
            <p className="text-sm text-foreground">Tests जिनसे ये mistakes आई हैं</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
      ) : tests.length === 0 ? (
        <div className="glass-card rounded-lg p-10 text-center text-muted-foreground">
          <FolderOpen className="mx-auto h-10 w-10" />
          <p className="mt-3 font-semibold">इस chapter में कोई active mistake नहीं</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tests.map((t) => (
            <Link
              key={t.test_id}
              to={`/app-test-mistakes/subject/${subjectId}/chapter/${chapterId}/test/${t.test_id}`}
            >
              <div className="btn-ripple glass-card flex h-full items-center gap-4 rounded-lg p-4 transition-transform hover:border-primary/40">
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t.active} mistake{t.active !== 1 ? "s" : ""}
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
