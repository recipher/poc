import { ArchiveBoxXMarkIcon } from "@heroicons/react/16/solid";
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
 * The Holiday's page's Remove button. It asks to confirm in a dialog, then
 * posts `intent=remove` and the Holiday's `name` to the page's own action,
 * closing the dialog, so a failure's toast shows on the page. A Synced
 * Holiday's dialog adds that Sync won't bring it back; an Added one's
 * doesn't, as Sync never touches it.
 */
export function RemoveHoliday({
  name,
  added,
}: {
  name: string;
  added: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArchiveBoxXMarkIcon aria-hidden className="size-4" />
          Remove
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>
            It leaves the year&apos;s list but still opens by its link.{" "}
            {added
              ? "You can restore it from Show removed."
              : "Sync won't bring it back; you can restore it from Show removed."}
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="name" value={name} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" name="intent" value="remove">
              Remove
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
