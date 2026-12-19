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
import { useState } from "react";
import { Form, Link, useSubmit, type To } from "react-router";

import { generateSearchFor } from "../lib/schedule-search";

/**
 * A Supplementary cycle row's actions, in one "Actions for <name>" menu, as
 * a Pay group's are: on an open one Edit, going to `editTo`; View
 * schedules, its Pay group's page in the Schedules section, and on an open
 * one Generate schedules, the Generate form on its Pay group with the
 * cycle chosen; then
 * Archive on an open one, or Restore once Archived. Archive asks to
 * confirm in a dialog, which says it discards the cycle's `drafts`, if
 * any; Restore, bringing none of them back, doesn't. Each posts `intent`,
 * the `payGroupId`, the `cycleId` and the `cycleName` to the Supplementary
 * cycles tab's action, so a failure's toast shows on the tab.
 */
export function SupplementaryCycleActions({
  cycle,
  editTo,
  drafts,
}: {
  cycle: { id: string; payGroupId: string; name: string; archived: boolean };
  editTo: To;
  drafts: number;
}) {
  const [archiving, setArchiving] = useState(false);
  const submit = useSubmit();
  const fields = {
    payGroupId: cycle.payGroupId,
    cycleId: cycle.id,
    cycleName: cycle.name,
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${cycle.name}`}
            className="text-muted-foreground"
          >
            <EllipsisHorizontalIcon aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {!cycle.archived && (
            <DropdownMenuItem asChild>
              <Link to={editTo}>
                <PencilIcon aria-hidden className="size-4" />
                Edit
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link to={`/schedules/${cycle.payGroupId}`}>
              <CalendarDaysIcon aria-hidden className="size-4" />
              View schedules
            </Link>
          </DropdownMenuItem>
          {!cycle.archived && (
            <DropdownMenuItem asChild>
              <Link
                to={{
                  pathname: "/schedules/generate",
                  search: generateSearchFor(cycle.payGroupId, "", {
                    cycle: cycle.id,
                  }),
                }}
              >
                <DocumentPlusIcon aria-hidden className="size-4" />
                Generate schedules
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {cycle.archived ? (
            <DropdownMenuItem
              onSelect={() =>
                void submit(
                  { intent: "restore", ...fields },
                  { method: "post" },
                )
              }
            >
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setArchiving(true)}
            >
              <ArchiveBoxIcon aria-hidden className="size-4" />
              Archive
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={archiving} onOpenChange={setArchiving}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Archive {cycle.name}?</DialogTitle>
            <DialogDescription>
              It leaves this tab and its pay group’s schedules, which show it,
              read-only, under Show archived. You can restore it there.
              {drafts > 0 &&
                ` It discards its ${drafts} draft ${drafts === 1 ? "schedule" : "schedules"}, which restoring won’t bring back.`}
            </DialogDescription>
          </DialogHeader>
          <Form method="post" onSubmit={() => setArchiving(false)}>
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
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
