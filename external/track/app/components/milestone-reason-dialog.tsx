import { Alert, AlertDescription } from "@poc/ui/components/alert";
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
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { focusIsNowhere } from "@poc/ui/lib/focus";
import { invalidIn, submissionOf } from "@poc/ui/react-router";
import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import {
  checkReason,
  type MilestoneState,
  milestoneStateLabels,
  reasonMaxLength,
} from "../lib/pay-runs";
import type { clientAction } from "../routes/pay-run-milestones";

/**
 * Asks why `milestone` is moving to `state`, or for a new reason while it's in
 * it. It stays open until the move is saved, or refused for more than its reason,
 * which a toast says.
 */
export function MilestoneReasonDialog({
  milestone,
  state,
  editing,
  opener,
  onClose,
}: {
  milestone: { id: string; name: string; reason: string | null };
  state: MilestoneState;
  editing: boolean;
  /** What gets focus back. */
  opener: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  // Its own, so that each opening starts with no answer.
  const fetcher = useFetcher<typeof clientAction>();
  const { running, error } = submissionOf(fetcher);
  const invalid = running ? undefined : invalidIn(fetcher.data);
  const checks = useInlineChecks({
    fields: ["reason"],
    check: checkReason,
    idPrefix: "milestone",
    server: invalid,
  });
  const box = useRef<HTMLTextAreaElement>(null);
  const label = milestoneStateLabels[state];

  const settled = !running && fetcher.data !== undefined && !invalid && !error;
  useEffect(() => {
    if (settled) onClose();
  }, [settled, onClose]);
  useEffect(() => {
    // Its button is disabled now, which would leave focus nowhere.
    if (running && focusIsNowhere()) box.current?.focus();
  }, [running]);

  return (
    <Dialog open onOpenChange={(open) => !open && !running && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {editing
              ? `Edit why ${milestone.name} is ${label}`
              : `Mark ${milestone.name} ${label}`}
          </DialogTitle>
          <DialogDescription>
            Say why, in a line: Administrators and its Payroll team see it on
            the Milestone.
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form
          method="post"
          className="flex flex-col gap-4"
          {...checks.form}
        >
          <input type="hidden" name="milestoneId" value={milestone.id} />
          <input type="hidden" name="name" value={milestone.name} />
          <input type="hidden" name="state" value={state} />
          {editing && <input type="hidden" name="editing" value="yes" />}
          <FormField
            {...checks.field("reason")}
            label="Reason"
            hint={`Up to ${reasonMaxLength} characters`}
          >
            {(control) => (
              <Textarea
                {...control}
                ref={box}
                name="reason"
                required
                defaultValue={editing ? (milestone.reason ?? "") : ""}
              />
            )}
          </FormField>
          {error && (
            <Alert tone="critical">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={running}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={running}>
              {editing ? "Save reason" : `Mark ${label}`}
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
