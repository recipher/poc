import type { LeaveWarningMessage } from "@poc/frame/message";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useState } from "react";
import { useBlocker } from "react-router";

/**
 * Stops each of the Shell's navigations while `warning` gives what the App
 * in its frame has to lose, and asks the User whether to leave. The same
 * Location included, since a click on the App already showing resets it.
 */
export function LeaveDialog({
  warning,
}: {
  warning: () => LeaveWarningMessage | undefined;
}) {
  // Kept as it was when asked: the App may finish while the dialog's open.
  const [lost, setLost] = useState<string>();
  const blocker = useBlocker(() => {
    const current = warning();
    if (!current) return false;
    setLost(current.message?.trim());
    return true;
  });
  const stay = () => {
    if (blocker.state === "blocked") blocker.reset();
  };

  return (
    <Dialog
      open={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open) stay();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Leave this page?</DialogTitle>
          <DialogDescription>
            {lost || "Changes you made may not be saved."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={stay}>
            Stay
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => blocker.proceed?.()}
          >
            Leave
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
