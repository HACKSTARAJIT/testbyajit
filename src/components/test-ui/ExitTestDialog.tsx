import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

/** Confirmation only; leaving is delegated to the caller's existing exit handler. */
export function ExitTestDialog({ open, onOpenChange, description, busy = false, onExit }: {
  open: boolean; onOpenChange: (open: boolean) => void; description: string; busy?: boolean; onExit: () => void;
}) {
  return <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <DialogContent className="border-border bg-card">
      <DialogHeader>
        <DialogTitle>Exit this test?</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogFooter className="gap-2">
        <Button disabled={busy} onClick={() => onOpenChange(false)}>Continue Test</Button>
        <Button variant="outline" disabled={busy} onClick={onExit}><LogOut />{busy ? "Saving…" : "Exit Test"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
