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
import { useState } from "react";
import { Form } from "react-router";

/**
 * Removes the Overseas basis of the Payroll provider called `name`, once
 * the Administrator confirms in a dialog that says what follows (ADR 0118),
 * posting `intent=remove-basis` to the page's action.
 */
export function RemoveOverseasBasis({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="self-start">
          Remove overseas basis
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Remove the overseas basis?</DialogTitle>
          <DialogDescription>
            Files can’t be sent to {name}, and its members can’t download what
            they were sent, until another is recorded.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="payrollProviderName" value={name} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              name="intent"
              value="remove-basis"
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
