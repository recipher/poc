import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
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
import { useId, useState } from "react";
import { Form, Link } from "react-router";

import { useMilestoneSetSearch } from "../lib/milestone-set-search";
import type { MilestoneSet } from "../lib/milestone-sets";

/**
 * What an Administrator may do with a Milestone set from its header: Edit,
 * keeping the list's query, Make default, unless it's the default, and
 * Archive, disabled on the default, or Restore alone once it's Archived.
 * Make default, Archive and Restore each post their `intent` and the
 * `milestoneSetName`, for the toast, to the page's own action.
 */
export function MilestoneSetActions({
  milestoneSet,
}: {
  milestoneSet: MilestoneSet;
}) {
  const search = useMilestoneSetSearch();
  if (milestoneSet.archived) {
    // Restoring is quick to undo, and never clashes on name, so it doesn't
    // ask.
    return (
      <Form method="post">
        <input
          type="hidden"
          name="milestoneSetName"
          value={milestoneSet.name}
        />
        <Button
          type="submit"
          name="intent"
          value="restore"
          variant="outline"
          size="sm"
        >
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
          Restore
        </Button>
      </Form>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link to={{ pathname: `/milestones/${milestoneSet.id}/edit`, search }}>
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

/**
 * A Milestone set's Archive button, as a Payroll provider's. It asks to
 * confirm in a dialog, then posts `intent=archive`, closing the dialog, so
 * a failure's toast shows on the page. On the default it's disabled,
 * saying why: a frequency and kind never lose their default.
 */
function ArchiveMilestoneSet({ milestoneSet }: { milestoneSet: MilestoneSet }) {
  const [open, setOpen] = useState(false);
  const hint = useId();
  const { name } = milestoneSet;
  if (milestoneSet.isDefault) {
    return (
      <span className="flex items-center gap-2">
        <span id={hint} className="text-xs text-muted-foreground">
          Make another set the default first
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
          <DialogTitle>Archive {name}?</DialogTitle>
          <DialogDescription>
            Pay groups that name it keep it, but it can’t be newly chosen. You
            can restore it from Show archived.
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
