import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { useState, type ReactNode } from "react";
import { Form } from "react-router";

/**
 * A Remove button beside `value`, such as a member's email. It asks to
 * confirm in a dialog, saying what follows (`consequence`), then posts
 * `intent` and the value, as `field`, to the page's action, closing, so a
 * failure's toast shows on the page.
 */
function Remove({
  value,
  field,
  intent,
  consequence,
}: {
  value: string;
  field: string;
  intent: string;
  consequence: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Remove ${value}`}>
          Remove
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Remove {value}?</DialogTitle>
          <DialogDescription>{consequence}</DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name={field} value={value} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              name="intent"
              value={intent}
              variant="destructive"
            >
              Remove
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** A member's Remove, posting `intent=remove` and their `email`. */
export function RemoveMember({
  email,
  consequence,
}: {
  email: string;
  consequence: ReactNode;
}) {
  return (
    <Remove
      value={email}
      field="email"
      intent="remove"
      consequence={consequence}
    />
  );
}

/**
 * A listed email domain's Remove, posting `intent=remove-domain` and the
 * `domain`, saying first how many memberships at it that ends.
 */
export function RemoveDomain({
  domain,
  members,
}: {
  domain: string;
  members: number;
}) {
  return (
    <Remove
      value={domain}
      field="domain"
      intent="remove-domain"
      consequence={
        members === 0
          ? "No member is at it. Nobody at it can be added until it’s listed again."
          : `This ends ${members === 1 ? "1 membership" : `${members} memberships`} at it, at once. Nobody at it can be added until it’s listed again.`
      }
    />
  );
}
