import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useRef, useState, type FormEvent } from "react";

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
              Every Worker and Account they own moves to it, including ones you
              can’t see. If {emails.old} was never right, choose New Owner.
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

type OwnerChangeOptions = {
  /** Whether saving a changed Owner email asks first (ADR 0042). */
  asks: boolean;
  /** The Owner email as saved, or nothing for a new record, never asked. */
  current: string | undefined;
  /** The name of the form's Owner email field. */
  field: string;
};

/**
 * What a record's edit form needs to ask New Owner or Same person as it
 * saves a changed Owner email (ADR 0042): call `onSubmit` from the form's
 * own, after its checks, and render `dialog` outside the form, so the
 * dialog's events don't reach the form's checks. Choosing submits the form
 * again with the choice in `ownerChangeField`, a hidden input there only
 * while it submits, so the next save asks again.
 */
export function useOwnerChange({ asks, current, field }: OwnerChangeOptions) {
  // The form that asked, and the choice while it submits again.
  const formRef = useRef<HTMLFormElement>(null);
  const chosenRef = useRef<OwnerChange>(undefined);
  // The Owner email as it is and as typed, while the dialog asks.
  const [asking, setAsking] = useState<{ old: string; new: string }>();

  /**
   * If the Owner email changed and no Owner change has been chosen, asks
   * for one instead of saving.
   */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (event.defaultPrevented || !asks || current === undefined) return;
    if (chosenRef.current) return;
    const typed = String(new FormData(event.currentTarget).get(field) ?? "");
    if (!ownerEmailChanged(current, typed)) return;
    event.preventDefault();
    formRef.current = event.currentTarget;
    setAsking({ old: current, new: typed.trim() });
  };
  /** Saves with the chosen Owner change. */
  const choose = (change: OwnerChange) => {
    setAsking(undefined);
    const form = formRef.current;
    if (!form) return;
    const choice = document.createElement("input");
    choice.type = "hidden";
    choice.name = ownerChangeField;
    choice.value = change;
    form.append(choice);
    chosenRef.current = change;
    // The submission reads the form's data as it starts.
    form.requestSubmit();
    choice.remove();
    chosenRef.current = undefined;
  };

  return {
    onSubmit,
    dialog: (
      <OwnerChangeDialog
        emails={asking}
        onChoose={choose}
        onCancel={() => setAsking(undefined)}
      />
    ),
  };
}

/**
 * What a save that asked for the Owner's Email change adds to its toast
 * (ADR 0042): where the link went, and that the User must confirm it.
 * Nothing for any other. `field` is the form's Owner email field.
 */
export function ownerChangeToast(submitted: FormData, field: string): string {
  if (submitted.get(ownerChangeField) !== "samePerson") return "";
  const email = String(submitted.get(field) ?? "").trim();
  return `. A link was sent to ${email}: their email changes once they confirm it.`;
}
