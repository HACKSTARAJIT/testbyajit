import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BookOpen, Search, ChevronRight, Sparkles, Pin, Flame,
  Layers, FileText, ClipboardList, Clock, PlayCircle,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useHomeData } from "@/components/home/useHomeData";
import FloatingAIButton from "@/components/home/FloatingAIButton";

import DayEndReviewDialog from "@/components/accountability/DayEndReviewDialog";
import StudyTimeCard from "@/components/studytime/StudyTimeCard";

interface Subject {
  id: string;
  name: string;
  name_hi: string | null;
  description: string | null;
  cover_image: string | null;
  is_pinned: boolean;
  is_popular: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}
interface Counts { chapters: number; pdfs: number; tests: number }

const isNew = (iso: string) => Date.now() - new Date(iso).getTime() < 7 * 864e5;

const CARD_THEMES = [
  { icon: "bg-primary/10 text-primary", bar: "bg-primary" },
  { icon: "bg-info/10 text-info", bar: "bg-info" },
  { icon: "bg-success/10 text-success", bar: "bg-success" },
  { icon: "bg-warning/10 text-warning", bar: "bg-warning" },
  { icon: "bg-accent/10 text-accent", bar: "bg-accent" },
];

export default function Dashboard() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [pdfsBySubject, setPdfsBySubject] = useState<Record<string, string[]>>({});
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const home = useHomeData(user?.id);

  useEffect(() => {
    (async () => {
      const [subs, chapters, pdfs, tests] = await Promise.all([
        supabase.from("subjects").select("*").order("is_pinned", { ascending: false }).order("sort_order").order("name"),
        supabase.from("chapters").select("subject_id"),
        supabase.from("pdfs").select("id,subject_id"),
        supabase.from("tests").select("subject_id"),
      ]);
      const map: Record<string, Counts> = {};
      const bySub: Record<string, string[]> = {};
      const bump = (id: string | null, key: keyof Counts) => {
        if (!id) return;
        map[id] = map[id] ?? { chapters: 0, pdfs: 0, tests: 0 };
        map[id][key] += 1;
      };
      (chapters.data ?? []).forEach((r: any) => bump(r.subject_id, "chapters"));
      (pdfs.data ?? []).forEach((r: any) => {
        bump(r.subject_id, "pdfs");
        if (r.subject_id) (bySub[r.subject_id] ??= []).push(r.id);
      });
      (tests.data ?? []).forEach((r: any) => bump(r.subject_id, "tests"));
      setSubjects((subs.data as Subject[]) ?? []);
      setCounts(map);
      setPdfsBySubject(bySub);
      setLoading(false);
    })();
  }, []);

  const [pdfProgress, setPdfProgress] = useState<any[]>([]);
  useEffect(() => {
    if (!user) { setPdfProgress([]); return; }
    supabase.from("pdf_progress").select("pdf_id,status").eq("user_id", user.id)
      .then(({ data }) => setPdfProgress(data ?? []));
  }, [user]);

  const subjectStats = useMemo(() => {
    const stats: Record<string, { lastOpened?: string; completionPct: number }> = {};
    home.activity.forEach((a: any) => {
      if (!a.subject_id) return;
      const s = stats[a.subject_id] = stats[a.subject_id] ?? { completionPct: 0 };
      if (!s.lastOpened || new Date(a.opened_at) > new Date(s.lastOpened)) s.lastOpened = a.opened_at;
    });
    Object.keys(pdfsBySubject).forEach((sid) => {
      const ids = new Set(pdfsBySubject[sid]);
      const done = pdfProgress.filter((p: any) => p.status === "completed" && ids.has(p.pdf_id)).length;
      const total = ids.size || 1;
      const s = stats[sid] = stats[sid] ?? { completionPct: 0 };
      s.completionPct = Math.round((done / total) * 100);
    });
    return stats;
  }, [home.activity, pdfsBySubject, pdfProgress]);

  const continueLearning = useMemo(() => {
    const a = home.activity[0];
    if (!a) return null;
    const subj = subjects.find((s) => s.id === a.subject_id);
    return {
      path: a.subject_id ? `/subjects/${a.subject_id}` : "/subjects",
      subject: subj?.name ?? "Study",
      title: a.title ?? a.item_type ?? "Continue",
    };
  }, [home.activity, subjects]);

  const filtered = useMemo(
    () => subjects.filter((s) =>
      [s.name, s.name_hi, s.description].some((f) => f?.toLowerCase().includes(q.toLowerCase()))
    ),
    [subjects, q]
  );

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Your learning workspace" title={user ? `Welcome back${home.displayName ? `, ${home.displayName.split(" ")[0]}` : ""}.` : "Your preparation starts here."} description={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} actions={<Button variant="outline" asChild><Link to="/tests"><ClipboardList className="h-4 w-4" />Practice Tests</Link></Button>} />
      {/* Sticky search */}
      <div className="relative">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="subject-search" aria-label="Search subjects" className="h-12 rounded-lg border-border bg-card pl-10 shadow-sm"
            placeholder="Search subjects, chapters, PDFs, tests..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>


      {/* Continue Learning — compact */}
      {user && continueLearning && (
        <Link to={continueLearning.path} className="block animate-fade-in">
          <Card className="overflow-hidden rounded-lg border-primary/20 bg-card">
            <CardContent className="flex items-center gap-3 p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PlayCircle className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-primary">Continue Learning</p>
                <p className="truncate text-sm font-semibold">{continueLearning.subject}</p>
                <p className="truncate text-xs text-muted-foreground">{continueLearning.title}</p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-primary" />
            </CardContent>
          </Card>
        </Link>
      )}

      <StudyTimeCard />

      {/* Subjects grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            <h2 className="text-lg font-semibold">All Subjects <span className="text-sm font-normal text-muted-foreground">/ सभी विषय</span></h2>
          </div>
          <span className="text-xs text-muted-foreground">{filtered.length} subjects</span>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-56 rounded-lg" />)}
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-14 text-center text-muted-foreground">
              <BookOpen className="h-10 w-10" />
              <p>{q ? "कोई विषय नहीं मिला / No matching subjects" : "No subjects yet."}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((s, i) => {
              const c = counts[s.id] ?? { chapters: 0, pdfs: 0, tests: 0 };
              const st = subjectStats[s.id] ?? { completionPct: 0, lastOpened: undefined as string | undefined };
              const t = CARD_THEMES[i % CARD_THEMES.length];
              return (
                <Link key={s.id} to={`/subjects/${s.id}`} className="group block h-full">
                  <Card className="relative h-full overflow-hidden border-border bg-card transition-all duration-200 hover:border-primary/40 hover:shadow-md">
                    <CardContent className="flex h-full flex-col gap-3 p-5">
                      <div className="flex items-start gap-3">
                        <div className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg ${t.icon}`}>
                          {s.cover_image ? (
                            <img src={s.cover_image} alt={s.name} loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <BookOpen className="h-6 w-6 text-current" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap gap-1">
                            {s.is_pinned && <Badge className="gap-1 bg-primary/20 text-primary"><Pin className="h-3 w-3" /> Pinned</Badge>}
                            {s.is_popular && <Badge className="gap-1 bg-warning/10 text-warning"><Flame className="h-3 w-3" /> Popular</Badge>}
                            {isNew(s.created_at) && <Badge className="gap-1 bg-accent/20 text-accent"><Sparkles className="h-3 w-3" /> New</Badge>}
                          </div>
                          <h3 className="break-words text-base font-semibold leading-snug">{s.name}</h3>
                          {s.name_hi && <p className="truncate text-xs text-muted-foreground">{s.name_hi}</p>}
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
                      </div>

                      <div className="grid grid-cols-3 gap-2 border-t border-border pt-4 text-center">
                        <Stat icon={Layers} value={c.chapters} label="Chapters" />
                        <Stat icon={FileText} value={c.pdfs} label="PDFs" />
                        <Stat icon={ClipboardList} value={c.tests} label="Tests" />
                      </div>

                      {user && (
                        <div className="mt-auto space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-muted-foreground">Completion</span>
                            <span className="font-semibold tabular-nums">{st.completionPct}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
                            <div className={`h-full ${t.bar} transition-all`} style={{ width: `${st.completionPct}%` }} />
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              {st.lastOpened ? (<><Clock className="h-3 w-3" />{new Date(st.lastOpened).toLocaleDateString()}</>) : "Not started"}
                            </span>
                            <span className="flex items-center gap-1 text-xs font-medium text-primary">Continue <ChevronRight className="h-3 w-3" /></span>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {user && <FloatingAIButton />}
      {user && <DayEndReviewDialog userId={user.id} />}
    </div>
  );
}

function Stat({ icon: Icon, value, label }: { icon: any; value: number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1 py-1">
      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-sm font-bold tabular-nums">{value}</span>
      <span className="text-[11px] text-muted-foreground">{label}</span>
    </div>
  );
}
