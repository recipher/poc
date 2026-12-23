import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Label } from "@poc/ui/components/label";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";
import type { FetcherWithComponents } from "react-router";

import {
  type MilestoneState,
  milestoneStateLabels,
  reasonMaxLength,
} from "../lib/pay-runs";

/**
 * The dialog that asks why the Milestone `name` (`milestoneId`) is being
 * marked `state`, Blocked or Skipped, while `state` is given: a short
 * reason, which it needs before it submits, through `fetcher`, to the
 * Milestones tab's action, closing as it does. Closing it by Cancel
 * changes nothing. Given the `reason` it holds, it edits that reason
 * instead, the Milestone staying `state`.
 */
export function MilestoneReasonDialog({
  milestoneId,
  name,
  state,
  fetcher,
  onClose,
  reason: held,
}: {
  milestoneId: string;
  name: string;
  state: MilestoneState | null;
  fetcher: FetcherWithComponents<{ refused?: string } | null>;
  onClose: () => void;
  /** The reason it holds, when editing it. */
  reason?: string;
}) {
  const [reason, setReason] = useState(held ?? "");
  const editing = held !== undefined;
  const id = useId();
  const label = state ? milestoneStateLabels[state] : "";

  return (
    <Dialog
      open={state !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {editing ? `Edit why ${name} is ${label}` : `Mark ${name} ${label}`}
          </DialogTitle>
          <DialogDescription>
            Say why, in a line: Administrators see it on the Milestone.
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={onClose}
        >
          <input type="hidden" name="milestoneId" value={milestoneId} />
          <input type="hidden" name="state" value={state ?? ""} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={id}>Reason</Label>
            <Textarea
              id={id}
              name="reason"
              required
              maxLength={reasonMaxLength}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={reason.trim() === ""}>
              {editing ? "Save reason" : `Mark ${label}`}
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
