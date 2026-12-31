import {
  ArchiveBoxIcon,
  ArrowPathIcon,
  ArrowUturnLeftIcon,
  Cog6ToothIcon,
  PencilSquareIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { useState } from "react";
import { useFetcher } from "react-router";

import { payDatePastRefusal } from "../lib/off-cycles";
import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import { dayLabel } from "../lib/schedules/pay-periods";
import { OffCycleDialog, type EditedOffCycle } from "./add-off-cycle";

const dayInWords = (day: string) => `${dayLabel(day)} ${day.slice(0, 4)}`;

export interface OffCyclePanelOf extends EditedOffCycle {
  archived: boolean;
  landed: string | undefined;
  milestoneSet: string | undefined;
  drafted: boolean;
}

export function OffCyclePanel({
  offCycle,
  payGroupId,
  payGroupName,
  manages,
  today,
}: {
  offCycle: OffCyclePanelOf;
  payGroupId: string;
  payGroupName: string;
  manages: boolean;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const acting = useFetcher();
  const search = useScheduleSearch();
  const action = `${schedulesPath}/${payGroupId}/off-cycle${search}`;
  const past = offCycle.payDate < today;
  const submit = (intent: "generate" | "archive" | "restore") => {
    setOpen(false);
    void acting.submit(
      { intent, offCycleId: offCycle.id, name: offCycle.name },
      { method: "post", action },
    );
  };
  const busy = acting.state !== "idle";
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${offCycle.name} settings`}
            className="cursor-pointer rounded-full p-1 pr-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Cog6ToothIcon aria-hidden className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={offCycle.name}
          className="flex w-80 flex-col gap-2 text-sm"
        >
          <span className="flex items-center gap-2 font-medium">
            <span>{offCycle.name}</span>
            {offCycle.archived && <ArchivedBadge />}
          </span>
          <span>
            {`Pay date: ${dayInWords(offCycle.payDate)}${offCycle.landed ? `, moved to ${dayInWords(offCycle.landed)}` : ""}`}
          </span>
          {offCycle.milestoneSet !== undefined && (
            <span className="text-muted-foreground">
              {`Milestone set: ${offCycle.milestoneSet}`}
            </span>
          )}
          {manages &&
            (offCycle.archived ? (
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => submit("restore")}
                >
                  <ArrowUturnLeftIcon aria-hidden className="size-4" />
                  Restore
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setOpen(false);
                      setEditing(true);
                    }}
                  >
                    <PencilSquareIcon aria-hidden className="size-4" />
                    Edit
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={past || busy}
                    onClick={() => submit("generate")}
                  >
                    <ArrowPathIcon aria-hidden className="size-4" />
                    Generate again
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setOpen(false);
                      setArchiving(true);
                    }}
                  >
                    <ArchiveBoxIcon aria-hidden className="size-4" />
                    Archive
                  </Button>
                </div>
                {past && (
                  <span className="text-xs text-muted-foreground">
                    {payDatePastRefusal}
                  </span>
                )}
              </>
            ))}
        </PopoverContent>
      </Popover>
      {manages && !offCycle.archived && (
        <OffCycleDialog
          payGroupId={payGroupId}
          payGroupName={payGroupName}
          offCycle={offCycle}
          open={editing}
          onOpenChange={setEditing}
        />
      )}
      <Dialog open={archiving} onOpenChange={setArchiving}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Archive {offCycle.name}?</DialogTitle>
            <DialogDescription>
              It calls the Off-cycle off. Its Live Schedule, if it has one,
              stays Live, read-only, under Show Archived. You can restore it
              there.
              {offCycle.drafted &&
                " It discards its Draft Schedule, which restoring won’t bring back."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={() => {
                setArchiving(false);
                submit("archive");
              }}
            >
              Archive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
