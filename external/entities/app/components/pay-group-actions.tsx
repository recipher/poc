import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  CalendarDaysIcon,
  DocumentPlusIcon,
  EllipsisHorizontalIcon,
  PencilIcon,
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
} from "@poc/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { useId, useState } from "react";
import { Form, Link, useSubmit, type To } from "react-router";

import type { PayGroup } from "../lib/pay-groups";
import { generateFormAt, schedulesPath } from "../lib/schedule-search";

export function PayGroupActions({
  payGroup,
  editTo,
  last,
  drafts = 0,
  cycles = 1,
}: {
  payGroup: Pick<PayGroup, "id" | "name" | "archived">;
  editTo: To;
  last: boolean;
  drafts?: number;
  cycles?: number;
}) {
  const [archiving, setArchiving] = useState(false);
  const why = useId();
  const submit = useSubmit();
  const restore = () =>
    void submit(
      {
        intent: "restore",
        payGroupId: payGroup.id,
        payGroupName: payGroup.name,
      },
      { method: "post" },
    );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${payGroup.name}`}
            className="text-muted-foreground"
          >
            <EllipsisHorizontalIcon aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem asChild>
            <Link to={editTo}>
              <PencilIcon aria-hidden className="size-4" />
              Edit
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to={`${schedulesPath}/${payGroup.id}`}>
              <CalendarDaysIcon aria-hidden className="size-4" />
              View Schedules
            </Link>
          </DropdownMenuItem>
          {!payGroup.archived && (
            <DropdownMenuItem asChild>
              <Link to={generateFormAt("", { payGroupId: payGroup.id })}>
                <DocumentPlusIcon aria-hidden className="size-4" />
                Generate Schedules
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {payGroup.archived ? (
            <DropdownMenuItem onSelect={restore}>
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem
                variant="destructive"
                disabled={last}
                aria-describedby={last ? why : undefined}
                onSelect={() => setArchiving(true)}
              >
                <ArchiveBoxIcon aria-hidden className="size-4" />
                Archive
              </DropdownMenuItem>
              {last && (
                <p
                  id={why}
                  className="px-2 pb-1.5 pl-8 text-xs text-muted-foreground"
                >
                  A Legal Entity needs at least one Pay group
                </p>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={archiving} onOpenChange={setArchiving}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Archive {payGroup.name}?</DialogTitle>
            <DialogDescription>
              It leaves the Pay groups tab, which shows it, marked Archived,
              under Show Archived. You can restore it there.
              {drafts > 0 &&
                (cycles > 1
                  ? ` It discards ${drafts} Draft Schedules across ${cycles} Cycles, which restoring won’t bring back.`
                  : ` It discards its ${drafts} Draft ${drafts === 1 ? "Schedule" : "Schedules"}, which restoring won’t bring back.`)}
            </DialogDescription>
          </DialogHeader>
          <Form method="post" onSubmit={() => setArchiving(false)}>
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
    </>
  );
}
