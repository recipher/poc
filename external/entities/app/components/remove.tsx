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
 * A Remove button that asks to confirm in a dialog, titled `title`, saying
 * what follows (`consequence`). It then posts `intent`, and `value` as
 * `field`, to the page's action, closing, so a failure's toast shows on the
 * page. `button` is what the button says, and `label` its accessible name
 * when that says too little.
 */
export function Remove({
  button = "Remove",
  label,
  title,
  value,
  field,
  intent,
  consequence,
  className,
}: {
  button?: string;
  label?: string;
  title: string;
  value: string;
  field: string;
  intent: string;
  consequence: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className}
          aria-label={label}
        >
          {button}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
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
