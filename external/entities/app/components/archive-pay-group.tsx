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
import { useId, useState } from "react";
import { Form } from "react-router";

import type { PayGroup } from "../lib/pay-groups";

/**
 * A Pay group's Archive button, as a Legal Entity's. It asks to confirm in
 * a dialog, then posts `intent=archive`, the `payGroupId` and the `name` to
 * the Pay groups tab's action, closing the dialog, so a failure's toast
 * shows on the tab. On the Legal Entity's last open Pay group it's
 * disabled, saying why.
 */
export function ArchivePayGroup({
  payGroup,
  last,
}: {
  payGroup: PayGroup;
  last: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hint = useId();
  if (last) {
    return (
      <span className="flex items-center gap-2">
        <span id={hint} className="text-xs text-muted-foreground">
          A legal entity needs at least one pay group
        </span>
        <Button variant="outline" size="sm" disabled aria-describedby={hint}>
          <ArchiveBoxIcon aria-hidden className="size-4" />
          Archive
        </Button>
      </span>
    );
  }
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
          <DialogTitle>Archive {payGroup.name}?</DialogTitle>
          <DialogDescription>
            It stays on the Pay groups tab, marked Archived. You can restore it
            there.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="payGroupId" value={payGroup.id} />
          <input type="hidden" name="payGroupName" value={payGroup.name} />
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
