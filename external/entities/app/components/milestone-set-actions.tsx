import {
  ArchiveBoxIcon,
  PencilIcon,
  StarIcon,
} from "@heroicons/react/16/solid";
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
import { Form, Link } from "react-router";

import { DisabledArchiveButton } from "./disabled-archive-button";
import { RestoreForm } from "./restore-form";
import {
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import type { MilestoneSet } from "../lib/milestone-sets";

export function MilestoneSetActions({
  milestoneSet,
}: {
  milestoneSet: MilestoneSet;
}) {
  const search = useMilestoneSetSearch();
  if (milestoneSet.archived) {
    return (
      <RestoreForm nameField="milestoneSetName" name={milestoneSet.name} />
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link
          to={{
            pathname: `${milestoneSetsPath}/${milestoneSet.id}/edit`,
            search,
          }}
        >
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      {!milestoneSet.isDefault && (
        <Form method="post">
          <input
            type="hidden"
            name="milestoneSetName"
            value={milestoneSet.name}
          />
          <Button
            type="submit"
            name="intent"
            value="make-default"
            variant="outline"
            size="sm"
          >
            <StarIcon aria-hidden className="size-4" />
            Make default
          </Button>
        </Form>
      )}
      <ArchiveMilestoneSet milestoneSet={milestoneSet} />
    </div>
  );
}

function ArchiveMilestoneSet({ milestoneSet }: { milestoneSet: MilestoneSet }) {
  const [open, setOpen] = useState(false);
  const { name } = milestoneSet;
  if (milestoneSet.isDefault) {
    return <DisabledArchiveButton why="Make another set the default first" />;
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
          <DialogTitle>Archive {name}?</DialogTitle>
          <DialogDescription>
            Pay groups that name it keep it, but it can’t be newly chosen. You
            can restore it from Show Archived.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="milestoneSetName" value={name} />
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
