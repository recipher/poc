import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";

import type { LeaveWarning } from "./use-leave-warning";

/** Asks before the page is left with changes not added. Dismissing it stays. */
export function LeaveDialog({ warning }: { warning: LeaveWarning }) {
  return (
    <Dialog
      open={warning.leaving}
      onOpenChange={(open) => {
        if (!open) warning.stay();
      }}
    >
      <DialogContent role="alertdialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Leave without adding this Policy?</DialogTitle>
          <DialogDescription>
            What you’ve set here will be lost.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button autoFocus variant="outline" onClick={warning.stay}>
            Stay
          </Button>
          <Button variant="destructive" onClick={warning.leave}>
            Leave
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
