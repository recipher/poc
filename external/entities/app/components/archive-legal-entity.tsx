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

export function ArchiveLegalEntity({
  legalName,
  drafts,
}: {
  legalName: string;
  drafts: { count: number; cycles: number; payGroups: number };
}) {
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
          <DialogTitle>Archive {legalName}?</DialogTitle>
          <DialogDescription>
            It leaves the list of legal entities but still opens by its link.
            You can restore it from Show archived.
            {drafts.count > 0 &&
              ` It discards ${drafts.count} draft ${drafts.count === 1 ? "schedule" : "schedules"} across ${drafts.cycles > drafts.payGroups ? `${drafts.cycles} cycles in ` : ""}${drafts.payGroups} pay ${drafts.payGroups === 1 ? "group" : "groups"}, which restoring won’t bring back.`}
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="legalName" value={legalName} />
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
