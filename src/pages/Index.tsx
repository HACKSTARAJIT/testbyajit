import { Link } from "react-router-dom";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { GraduationCap, BookOpen, ClipboardList, Trophy, ArrowRight } from "lucide-react";
import { APP_NAME, APP_LOGO, APP_LOGO_ALT } from "@/lib/brand";

const Index = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) navigate("/dashboard", { replace: true });
  }, [user, loading, navigate]);

  const features = [
    { icon: BookOpen, title: "Chapter-wise Notes", desc: "विषय और अध्याय अनुसार PDF व नोट्स।" },
    { icon: ClipboardList, title: "Timed Practice Tests", desc: "MCQ tests with auto scoring & timer." },
    { icon: Trophy, title: "Track Progress", desc: "अपने परिणाम और प्रगति देखें।" },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <header className="container flex h-20 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <img src={APP_LOGO} alt={APP_LOGO_ALT} className="h-9 w-9 shrink-0 rounded-lg" />
          <span className="text-xs font-semibold leading-snug font-display sm:text-sm">{APP_NAME}</span>
        </div>
        <Button asChild><Link to="/auth">Login / Sign Up</Link></Button>
      </header>

      <section className="container py-16 text-center md:py-24">
        <span className="inline-block rounded-full bg-muted px-4 py-1 text-sm font-medium text-primary">प्रतियोगी परीक्षा तैयारी मंच</span>
        <h1 className="mx-auto mt-5 max-w-3xl text-3xl font-semibold leading-tight md:text-5xl">
          {APP_NAME}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
          अध्याय अनुसार नोट्स पढ़ें, PDF डाउनलोड करें और अभ्यास टेस्ट दें — सब एक ही जगह।
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg"><Link to="/auth">Get Started <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
        </div>
      </section>

      <section className="container grid gap-6 pb-20 md:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-lg border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
              <f.icon className="h-6 w-6 text-primary" />
            </div>
            <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{f.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
};

export default Index;
