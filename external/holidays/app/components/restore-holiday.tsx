import { ArrowUturnLeftIcon } from "@heroicons/react/16/solid";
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

import type { HolidayWithSynced } from "../data/holidays.server";
import { syncedDifferences } from "../lib/synced";

const drops =
  "HolidayAPI no longer lists it, so restoring it Drops it. You can't undo that.";

/**
 * The Holiday's page's Restore button, which posts `intent=restore` and the
 * Holiday's `name` to the page's own action. It asks to confirm in a
 * dialog only when restoring loses edits or Drops the Holiday, listing
 * HolidayAPI's values that go back; otherwise, as when lifting a Remove,
 * it's quick to undo, so it doesn't ask.
 */
export function RestoreHoliday({
  holiday,
  regionNames,
}: {
  holiday: HolidayWithSynced;
  /** The Country's Regions' names, by code. */
  regionNames: ReadonlyMap<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const { synced } = holiday;
  const goesBack = synced
    ? syncedDifferences(holiday, synced, regionNames)
    : [];
  const dropping = synced !== null && !synced.listed;

  const button = (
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
  );
  const name = <input type="hidden" name="name" value={holiday.name} />;

  if (goesBack.length === 0 && !dropping) {
    return (
      <Form method="post">
        {name}
        {button}
      </Form>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
          Restore
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Restore {holiday.name}?</DialogTitle>
          <DialogDescription>
            {goesBack.length > 0
              ? "Restoring hands it back to Sync, undoing your edits. HolidayAPI's values go back:"
              : drops}
          </DialogDescription>
        </DialogHeader>
        {goesBack.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {goesBack.map(({ field, label, text }) => (
              <li key={field}>
                {label}: {text}
              </li>
            ))}
          </ul>
        )}
        {goesBack.length > 0 && dropping && <p className="text-sm">{drops}</p>}
        <Form method="post" onSubmit={() => setOpen(false)}>
          {name}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" name="intent" value="restore">
              Restore
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
