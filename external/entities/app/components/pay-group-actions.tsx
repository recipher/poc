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
import { generateSearchFor } from "../lib/schedule-search";

/**
 * A Pay group row's actions, in one "Actions for <name>" menu: Edit, going
 * to `editTo`; View schedules, its page in the Schedules section, and on
 * an open one Generate schedules, the Generate form on it; then Archive on
 * an open one, or Restore once Archived.
 * Archive asks to confirm in a dialog; Restore, quick to undo, doesn't.
 * Each posts `intent`, the `payGroupId` and the `payGroupName` to the Pay
 * groups tab's action, so a failure's toast shows on the tab. On the Legal
 * Entity's `last` open Pay group, Archive is disabled, saying why beneath
 * it. Its dialog says it discards the Pay group's `drafts`, if any, and
 * across how many of its `cycles`, should they be more than one.
 */
export function PayGroupActions({
  payGroup,
  editTo,
  last,
  drafts = 0,
  cycles = 1,
}: {
  payGroup: PayGroup;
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
            <Link to={`/schedules/${payGroup.id}`}>
              <CalendarDaysIcon aria-hidden className="size-4" />
              View schedules
            </Link>
          </DropdownMenuItem>
          {!payGroup.archived && (
            <DropdownMenuItem asChild>
              <Link
                to={{
                  pathname: "/schedules/generate",
                  search: generateSearchFor(payGroup.id),
                }}
              >
                <DocumentPlusIcon aria-hidden className="size-4" />
                Generate schedules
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
                  A legal entity needs at least one pay group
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
              under Show archived. You can restore it there.
              {drafts > 0 &&
                (cycles > 1
                  ? ` It discards ${drafts} draft schedules across ${cycles} cycles, which restoring won’t bring back.`
                  : ` It discards its ${drafts} draft ${drafts === 1 ? "schedule" : "schedules"}, which restoring won’t bring back.`)}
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
