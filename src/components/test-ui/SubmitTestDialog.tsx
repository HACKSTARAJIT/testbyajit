import { ClipboardCheck, Clock, Flag, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

/** Confirmation only; the existing engine retains submission and persistence. */
export function SubmitTestDialog({ open, onOpenChange, attempted, unanswered, marked, time, timeLabel, submitting, onSubmit }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  attempted: number; unanswered: number; marked: number;
  time: string; timeLabel: string; submitting: boolean; onSubmit: () => void;
}) {
  return <Dialog open={open} onOpenChange={value => { if (!submitting) onOpenChange(value); }}>
    <DialogContent className="border-border bg-card">
      <DialogHeader>
        <DialogTitle>Submit this test?</DialogTitle>
        <DialogDescription>Your responses will be submitted for the final result. You can review solutions afterwards.</DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-4 border-y border-border py-5">
        {[
          { label: "Attempted", value: attempted, icon: ClipboardCheck },
          { label: "Unanswered", value: unanswered, icon: CircleHelp },
          { label: "Marked for review", value: marked, icon: Flag },
          { label: timeLabel, value: time, icon: Clock },
        ].map(({ label, value, icon: Icon }) => <div key={label}>
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 shrink-0" />{label}</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <DialogFooter className="gap-2">
        <Button variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>Continue test</Button>
        <Button disabled={submitting} onClick={onSubmit}><ClipboardCheck />{submitting ? "Saving…" : "Submit Test"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}