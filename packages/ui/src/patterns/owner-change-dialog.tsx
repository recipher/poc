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

export const ownerChangeField = "ownerChange";

export const ownerChanges = ["newOwner", "samePerson"] as const;

export type OwnerChange = (typeof ownerChanges)[number];

export function toOwnerChange(value: unknown): OwnerChange | undefined {
  return ownerChanges.find((change) => change === value);
}

/** Browser-side equivalent of `@poc/events`' `toEmailKey` comparison, without zod. */
export function ownerEmailChanged(current: string, typed: string): boolean {
  const key = (email: string) => email.trim().toLowerCase();
  return key(current) !== key(typed);
}

type OwnerChangeDialogProps = {
  emails: { old: string; new: string } | undefined;
  onChoose: (change: OwnerChange) => void;
  onCancel: () => void;
};

/**
 * Asks whether a changed Owner email is a New Owner or the Same person (ADR 0042).
 * A form that edits an Owner's email takes it from `useOwnerChange`, which opens it
 * when the email changes and submits the answer.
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
  asks: boolean;
  current: string | undefined;
  field: string;
};

/**
 * Call `onSubmit` after form checks and render `dialog` outside the form so
 * dialog events don't reach form checks (ADR 0042).
 */
export function useOwnerChange({ asks, current, field }: OwnerChangeOptions) {
  const formRef = useRef<HTMLFormElement>(null);
  const chosenRef = useRef<OwnerChange>(undefined);
  const [asking, setAsking] = useState<{ old: string; new: string }>();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (event.defaultPrevented || !asks || current === undefined) return;
    if (chosenRef.current) return;
    const typed = String(new FormData(event.currentTarget).get(field) ?? "");
    if (!ownerEmailChanged(current, typed)) return;
    event.preventDefault();
    formRef.current = event.currentTarget;
    setAsking({ old: current, new: typed.trim() });
  };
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

export function ownerChangeToast(submitted: FormData, field: string): string {
  if (submitted.get(ownerChangeField) !== "samePerson") return "";
  const email = String(submitted.get(field) ?? "").trim();
  return `. A link was sent to ${email}: their email changes once they confirm it.`;
}
