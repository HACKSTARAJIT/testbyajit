import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions, className }: {
  eyebrow?: string; title: string; description?: string; actions?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0 space-y-2">
        {eyebrow && <p className="text-xs font-medium text-primary">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function MetricCard({ label, value, detail, icon, className }: {
  label: string; value: ReactNode; detail?: ReactNode; icon?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("metric-card min-w-0 rounded-lg border border-border bg-card p-5", className)}>
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <p className="text-xs font-medium">{label}</p>
        {icon && <span className="shrink-0 text-primary [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      </div>
      <p className="mt-3 break-words text-3xl font-semibold tabular-nums leading-none">{value}</p>
      {detail && <div className="mt-3 text-xs text-muted-foreground">{detail}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: {
  icon?: ReactNode; title: string; description?: string; action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      {icon && <div className="rounded-lg bg-muted p-3 text-muted-foreground [&_svg]:h-6 [&_svg]:w-6">{icon}</div>}
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}