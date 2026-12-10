import { ArchiveBoxIcon } from "@heroicons/react/16/solid";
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
 * A Payroll provider's Archive button, as a Legal Entity's. It asks to
 * confirm in a dialog, then posts `intent=archive` and the
 * `payrollProviderName` to the page's own action, closing the dialog, so a
 * failure's toast shows on the page.
 */
export function ArchivePayrollProvider({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArchiveBoxIcon aria-hidden className="size-4" />
          Archive
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Archive {name}?</DialogTitle>
          <DialogDescription>
            It stays on the legal entities and pay groups that already use it,
            but can’t be newly chosen. You can restore it from Show archived.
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
            <Button type="submit" name="intent" value="archive">
              Archive
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
