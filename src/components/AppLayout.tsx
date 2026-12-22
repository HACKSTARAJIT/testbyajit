import { useTestTheme } from "@/components/test-ui/PremiumTestUI";
import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Home, Shield, LogOut, Menu, User, Moon, Sun, LogIn, Info, LayoutDashboard, Target, NotebookPen, Timer, ListChecks, BarChart3, Brain, BookOpen, ClipboardList, Bookmark, PanelLeftClose, PanelLeftOpen, ChevronRight, Search, MoreHorizontal, CircleAlert, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { SplashScreen } from "@/components/SplashScreen";
import { APP_NAME, APP_LOGO, APP_LOGO_ALT } from "@/lib/brand";

const navGroups = [
  { label: "Workspace", items: [
    { to: "/dashboard", label: "Home", icon: Home },
    { to: "/my-dashboard", label: "My Dashboard", icon: LayoutDashboard },
    { to: "/subjects", label: "Subjects & Library", icon: BookOpen },
    { to: "/tests", label: "Practice Tests", icon: ClipboardList },
  ] },
  { label: "Learn & improve", items: [
    { to: "/mock-mistakes", label: "Mock Mistakes", icon: NotebookPen },
    { to: "/app-test-mistakes", label: "App Test Mistakes", icon: CircleAlert },
    { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
    { to: "/mock-revision-hub", label: "Mock Revision Hub", icon: Brain },
    { to: "/revision-dashboard", label: "Revision Overview", icon: ListChecks },
    { to: "/wrong-questions", label: "Wrong Questions", icon: NotebookPen },
    { to: "/analysis", label: "Test Analysis", icon: BarChart3 },
    { to: "/performance", label: "Performance", icon: BarChart3 },
    { to: "/ai-coach", label: "AI Coach", icon: Sparkles },
  ] },
  { label: "Preparation", items: [
    { to: "/study-time", label: "Study Time", icon: Timer },
    { to: "/my-tasks", label: "My Tasks", icon: ListChecks },
    { to: "/accountability", label: "Daily Review", icon: ClipboardList },
    { to: "/cgl-tier2-command-center", label: "CGL Tier-2 Center", icon: Target },
    { to: "/external-mock-tracker", label: "External Mocks", icon: BarChart3 },
    { to: "/smart-revision-scheduler", label: "Revision Scheduler", icon: Brain },
  ] },
];
const mobileItems = [navGroups[0].items[0], navGroups[1].items[0], navGroups[1].items[1], navGroups[2].items[0]];
const pageNames: Record<string, string> = {
  "/analysis": "Test Analysis", "/wrong-questions": "Wrong Questions", "/revision": "Revision",
  "/revision-dashboard": "Revision Dashboard", "/mock-revision-hub": "Mock Revision Hub",
  "/accountability": "Daily Review", "/profile": "Profile", "/about": "About",
  "/admin/intelligence": "Admin Intelligence", "/admin/analytics": "Admin Analytics", "/admin/tests": "Test Management",
  "/admin": "Admin Dashboard", "/app-test-mistakes/repeated": "Repeated Mistakes",
  "/mock-mistakes/intelligence": "Mock Intelligence", "/mock-mistakes/action-plan": "Action Plan",
};

function ThemeToggle() {
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark" || (!localStorage.getItem("theme") && window.matchMedia("(prefers-color-scheme: dark)").matches));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);
  return <Button variant="ghost" size="icon" onClick={() => setDark(d => !d)} aria-label="Toggle theme" title={dark ? "Switch to light theme" : "Switch to dark theme"}>{dark ? <Sun /> : <Moon />}</Button>;
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, isAdmin, isGuest, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("ui.sidebar.collapsed") === "true");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isTestExperience = /^\/test\//.test(location.pathname) || /^\/revise(?:\/|$)/.test(location.pathname) || /^\/mock-auto-test\//.test(location.pathname) || /\/(test|practice)$/.test(location.pathname);
  useTestTheme(isTestExperience);
  const title = Object.entries(pageNames).sort((a, b) => b[0].length - a[0].length).find(([path]) => location.pathname === path || location.pathname.startsWith(path + "/"))?.[1]
    ?? navGroups.flatMap(g => g.items).find(item => location.pathname === item.to || location.pathname.startsWith(item.to + "/"))?.label ?? "Workspace";
  const initials = user?.email?.slice(0, 2).toUpperCase() ?? (isGuest ? "GT" : "ST");
  const displayName = user?.user_metadata?.display_name || user?.email?.split("@")[0] || "Guest";
  const handleSignOut = async () => { await signOut(); navigate("/auth"); };
  const toggleSidebar = () => setCollapsed(value => { localStorage.setItem("ui.sidebar.collapsed", String(!value)); return !value; });
  const activeFor = (to: string) => location.pathname === to || location.pathname.startsWith(to + "/");

  const navigation = (compact = false) => <nav aria-label="Main navigation" className="space-y-5">
    {navGroups.map(group => <div key={group.label}>
      {!compact && <p className="mb-2 px-3 text-[11px] font-medium text-sidebar-foreground/70">{group.label}</p>}
      <div className="space-y-1">{group.items.map(({ to, label, icon: Icon }) => <Link key={to} to={to} onClick={() => setDrawerOpen(false)} aria-current={activeFor(to) ? "page" : undefined} title={compact ? label : undefined}
        className={cn("relative flex min-h-11 items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors duration-200", compact && "justify-center", activeFor(to) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground")}>
        {activeFor(to) && <span className="absolute left-0 h-4 w-0.5 rounded-full bg-sidebar-primary" />}
        <Icon className={cn("h-[18px] w-[18px] shrink-0", activeFor(to) && "text-sidebar-primary")} />
        {!compact && <span className="min-w-0 break-words">{label}</span>}
      </Link>)}</div>
    </div>)}
    {isAdmin && <div className="border-t border-sidebar-border pt-3"><Link to="/admin" onClick={() => setDrawerOpen(false)} title={compact ? "Admin" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 text-[13px] text-sidebar-foreground hover:bg-sidebar-accent", compact && "justify-center")}><Shield className="h-[18px] w-[18px] shrink-0" />{!compact && "Administration"}</Link></div>}
  </nav>;

  const accountMenu = <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Open account menu"><Avatar className="h-8 w-8"><AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials}</AvatarFallback></Avatar></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-60">
      <div className="px-2 py-2"><p className="truncate text-sm font-medium">{displayName}</p><p className="truncate text-xs text-muted-foreground">{user?.email ?? "Guest / अतिथि"}</p></div>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => navigate("/profile")}><User className="mr-2 h-4 w-4" />Profile / प्रोफ़ाइल</DropdownMenuItem>
      <DropdownMenuItem onClick={() => navigate("/about")}><Info className="mr-2 h-4 w-4" />About</DropdownMenuItem>
      {isAdmin && <DropdownMenuItem onClick={() => navigate("/admin")}><Shield className="mr-2 h-4 w-4" />Admin Dashboard</DropdownMenuItem>}
      <DropdownMenuSeparator />
      {isGuest && !user ? <DropdownMenuItem onClick={() => navigate("/auth")}><LogIn className="mr-2 h-4 w-4" />Sign In / Create Account</DropdownMenuItem> : <DropdownMenuItem onClick={handleSignOut}><LogOut className="mr-2 h-4 w-4" />Logout / लॉगआउट</DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;

  return <div className="min-h-dvh bg-background">
    <SplashScreen />
    {!isTestExperience && <>
      <a href="#main-content" className="sr-only z-50 rounded-md bg-card px-4 py-3 text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <aside data-app-chrome data-collapsed={collapsed} className="app-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        <Link to="/dashboard" title={APP_NAME} className={cn("flex min-h-20 items-center gap-3 border-b border-sidebar-border px-5", collapsed && "justify-center px-2")}>
          <img src={APP_LOGO} alt={APP_LOGO_ALT} className="h-9 w-9 shrink-0 rounded-lg" />
          {!collapsed && <span className="text-xs font-bold leading-relaxed text-sidebar-accent-foreground">PRACTICE<br />WITH AJIT</span>}
        </Link>
        <div className={cn("flex-1 overflow-y-auto px-3 py-5", collapsed && "px-2")}>{navigation(collapsed)}</div>
        <div className="border-t border-sidebar-border p-3">
          <Link to="/profile" title="Profile" className={cn("flex min-h-11 items-center gap-3 rounded-md p-2 hover:bg-sidebar-accent", collapsed && "justify-center")}>
            <Avatar className="h-8 w-8 shrink-0"><AvatarFallback className="bg-sidebar-accent text-xs text-sidebar-primary">{initials}</AvatarFallback></Avatar>
            {!collapsed && <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-sidebar-accent-foreground">{displayName}</p><p className="text-[11px]">{isAdmin ? "Administrator" : isGuest ? "Guest workspace" : "Your learning workspace"}</p></div>}
          </Link>
          <Button variant="ghost" size="icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSidebar} className="mt-1 w-full text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button>
        </div>
      </aside>
    </>}
    <div className={cn(!isTestExperience && "app-workspace")} data-collapsed={collapsed}>
      {!isTestExperience && <header data-app-chrome className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="flex h-16 min-w-0 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
              <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open navigation menu" className="lg:hidden"><Menu /></Button></SheetTrigger>
              <SheetContent side="left" className="w-80 max-w-[90vw] overflow-y-auto border-sidebar-border bg-sidebar text-sidebar-foreground">
                <SheetTitle className="flex items-center gap-3 text-sidebar-accent-foreground"><img src={APP_LOGO} alt={APP_LOGO_ALT} className="h-9 w-9 rounded-lg" /><span className="text-sm">{APP_NAME}</span></SheetTitle>
                <SheetDescription className="sr-only">All learning and preparation modules</SheetDescription>
                <div className="mt-7">{navigation()}</div>
                <Link to="/profile" onClick={() => setDrawerOpen(false)} className="mt-6 flex min-h-11 items-center gap-3 border-t border-sidebar-border px-3 pt-3"><User className="h-4 w-4" />Profile</Link>
              </SheetContent>
            </Sheet>
            <div className="hidden items-center gap-2 text-xs text-muted-foreground md:flex"><Link to="/dashboard" className="hover:text-primary">Workspace</Link><ChevronRight className="h-3 w-3" /></div>
            <span className="truncate text-sm font-semibold">{title}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="icon" asChild title="Search subjects" aria-label="Search subjects"><Link to="/dashboard#subject-search"><Search /></Link></Button>
            <ThemeToggle />
            {accountMenu}
          </div>
        </div>
      </header>}
      <main id="main-content" tabIndex={-1} className={cn(isTestExperience ? "min-w-0 px-4 py-0 sm:px-6" : "app-content app-page-enter pb-28 md:pb-10")}>{children}</main>
      {!isTestExperience && <footer data-app-chrome className="mx-4 mb-24 flex flex-wrap items-center justify-between gap-3 border-t border-border py-5 text-[11px] text-muted-foreground sm:mx-6 md:mb-0 lg:mx-8"><span>© {new Date().getFullYear()} {APP_NAME}</span><Link to="/about" className="hover:text-primary">Learn · Practice · Analyze · Succeed</Link></footer>}
    </div>
    {!isTestExperience && <nav data-app-chrome aria-label="Mobile navigation" className="mobile-app-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur-lg md:hidden">
      {mobileItems.map(({ to, label, icon: Icon }) => <Link key={to} to={to} aria-current={activeFor(to) ? "page" : undefined} className={cn("flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-[10px] font-medium", activeFor(to) ? "text-primary" : "text-muted-foreground")}><Icon className="h-5 w-5" /><span>{label === "App Test Mistakes" ? "Test Mistakes" : label}</span></Link>)}
      <Button variant="ghost" className="flex h-16 flex-col gap-1 rounded-none px-1 text-[10px]" onClick={() => setDrawerOpen(true)} aria-label="More modules"><MoreHorizontal className="h-5 w-5" /><span>More</span></Button>
    </nav>}
  </div>;
}
