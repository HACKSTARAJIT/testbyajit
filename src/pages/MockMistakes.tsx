import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ChevronRight, NotebookPen, Sparkles, Target, Calculator, Languages, Brain, ShieldCheck } from "lucide-react";
import { MOCK_MISTAKE_SUBJECTS } from "@/lib/mockMistakes";

export default function MockMistakes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!user) { setLoading(false); return; }
      const { data } = await supabase
        .from("mock_mistake_mocks")
        .select("subject")
        .eq("user_id", user.id);
      const acc: Record<string, number> = {};
      (data ?? []).forEach((r: any) => { acc[r.subject] = (acc[r.subject] ?? 0) + 1; });
      setCounts(acc);
      setLoading(false);
    })();
  }, [user]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Learn & improve" title="Mock Mistakes" description="Your private mistake notebook · आपके मॉक टेस्ट की गलतियाँ" actions={<Button variant="outline" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-4 w-4" />Home</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Link to="/mock-mistakes/intelligence" className="group flex min-w-0 items-center gap-4 border-l-2 border-primary bg-primary/5 p-5 transition-colors hover:bg-primary/10">
          <Sparkles className="h-6 w-6 shrink-0 text-primary" />
          <div className="min-w-0 flex-1"><p className="font-semibold">AJIT AI Intelligence</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">आपकी असली गलतियों का गहरा विश्लेषण + व्यक्तिगत सलाह</p></div>
          <ChevronRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-1" />
        </Link>
        <Link to="/mock-mistakes/action-plan" className="group flex min-w-0 items-center gap-4 border-l-2 border-success bg-success/5 p-5 transition-colors hover:bg-success/10">
          <Target className="h-6 w-6 shrink-0 text-success" />
          <div className="min-w-0 flex-1"><p className="font-semibold">Action Plan</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">आपकी गलतियों से बना अगला कदम</p></div>
          <ChevronRight className="h-4 w-4 shrink-0 text-success transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
      <section className="space-y-4 border-t border-border pt-6">
        <div className="flex items-center justify-between gap-3"><h2 className="text-base font-semibold">Your mock notebooks</h2><NotebookPen className="h-4 w-4 text-muted-foreground" /></div>
        {loading ? <div className="grid gap-4 sm:grid-cols-2">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-40 rounded-lg" />)}</div> :
          <div className="grid gap-4 sm:grid-cols-2">{MOCK_MISTAKE_SUBJECTS.map((s, index) => <Link key={s.key} to={`/mock-mistakes/${encodeURIComponent(s.key)}`} className="group block">
            <Card className="h-full"><CardContent className="p-5">
              <div className="flex items-center justify-between"><span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">{index === 0 ? <Calculator /> : index === 1 ? <Languages /> : index === 2 ? <Brain /> : <ShieldCheck />}</span><ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" /></div>
              <h3 className="mt-5 text-lg font-semibold">{s.key}</h3>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs"><span className="text-muted-foreground">{counts[s.key] ?? 0} mock{(counts[s.key] ?? 0) !== 1 ? "s" : ""}</span><span className="font-medium text-primary">Open notebook</span></div>
            </CardContent></Card>
          </Link>)}</div>}
      </section>
    </div>
  );
}
