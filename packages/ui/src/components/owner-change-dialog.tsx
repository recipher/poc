import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";

/**
 * The form field a record's edit form sends its Owner change in (ADR 0042),
 * once the User has chosen one.
 */
export const ownerChangeField = "ownerChange";

/**
 * What a changed Owner email means: a different person becomes the Owner,
 * or the Same person has a new email, which Settings changes once they
 * confirm it.
 */
export const ownerChanges = ["newOwner", "samePerson"] as const;

export type OwnerChange = (typeof ownerChanges)[number];

/** `value` if it's an Owner change, or `undefined`. */
export function toOwnerChange(value: unknown): OwnerChange | undefined {
  return ownerChanges.find((change) => change === value);
}

/**
 * Whether `typed` is another email than `current`, trimmed and lowercased,
 * as `@poc/events`' `toEmailKey` compares them: in the browser, without
 * `@poc/events`' zod.
 */
export function ownerEmailChanged(current: string, typed: string): boolean {
  const key = (email: string) => email.trim().toLowerCase();
  return key(current) !== key(typed);
}

type OwnerChangeDialogProps = {
  /** The Owner email, as it is, and as typed: shown while there are both. */
  emails: { old: string; new: string } | undefined;
  /** Called with the User's choice. */
  onChoose: (change: OwnerChange) => void;
  /** Called on Cancel, Escape or a click outside, to go back to the form. */
  onCancel: () => void;
};

/**
 * Asks, as a record's edit form saves a changed Owner email, whether a New
 * Owner takes the record over or the Same person's email changes (ADR
 * 0042). Open while `emails` is given. It knows no form or router: the
 * caller submits the choice, in `ownerChangeField`.
 */
export function OwnerChangeDialog({
  emails,
  onChoose,
  onCancel,
}: OwnerChangeDialogProps) {
  return (
    <Dialog
      open={emails !== undefined}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      {emails && (
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>New Owner or the same person?</DialogTitle>
            <DialogDescription>
              The Owner email changes from {emails.old} to {emails.new}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <p>
              <strong>New Owner</strong>: {emails.new} becomes the Owner.{" "}
              {emails.old} keeps their sign-in.
            </p>
            <p>
              <strong>Same person</strong>: {emails.old}’s email changes to{" "}
              {emails.new} everywhere, once they confirm it from {emails.new}.
              If {emails.old} was never right, choose New Owner.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onChoose("samePerson")}
            >
              Same person
            </Button>
            <Button type="button" onClick={() => onChoose("newOwner")}>
              New Owner
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
