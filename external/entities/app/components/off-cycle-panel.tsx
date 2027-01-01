import {
  ArchiveBoxIcon,
  ArrowPathIcon,
  Cog6ToothIcon,
  PencilSquareIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Button } from "@poc/ui/components/button";
import { ArchiveDialog } from "@poc/ui/patterns/confirm-dialog";
import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { formatDate } from "@poc/ui/lib/date";
import { submissionOf } from "@poc/ui/react-router";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { useRef, useState } from "react";
import { useFetcher } from "react-router";

import { offCycleNoun } from "../lib/nouns";
import { payDatePastRefusal } from "../lib/off-cycles";
import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import { discards } from "../lib/schedules/generations";
import { OffCycleDialog, type EditedOffCycle } from "./add-off-cycle";

const dayInWords = (day: string) => formatDate(day, { weekday: true });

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
  const settings = useRef<HTMLButtonElement>(null);
  const acting = useFetcher();
  const sending = useFetcher<{ refusal?: string }>();
  const archived = submissionOf(sending);
  const search = useScheduleSearch();
  const action = `${schedulesPath}/${payGroupId}/off-cycle${search}`;
  const past = offCycle.payDate < today;
  const generate = () => {
    setOpen(false);
    void acting.submit(
      { intent: "generate", offCycleId: offCycle.id, name: offCycle.name },
      { method: "post", action },
    );
  };
  const busy = acting.state !== "idle";
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            ref={settings}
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
              <acting.Form method="post" action={action}>
                <OffCycleFields offCycle={offCycle} />
                <RestoreButton saving={busy} />
              </acting.Form>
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
                    onClick={() => generate()}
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
      {manages && !offCycle.archived && (
        <ArchiveDialog
          noun={offCycleNoun}
          name={offCycle.name}
          leaves="It calls the Off-cycle off."
          effects={`A Live Schedule stays Live, read-only.${offCycle.drafted ? ` ${discards("its Draft Schedule")}` : ""}`}
          switchOnPage
          open={archiving}
          onOpenChange={setArchiving}
          opener={settings}
          running={archived.running}
          error={archived.error ?? sending.data?.refusal}
          renderForm={({ children, ...props }) => (
            <sending.Form method="post" action={action} {...props}>
              <OffCycleFields intent="archive" offCycle={offCycle} />
              {children}
            </sending.Form>
          )}
        />
      )}
    </>
  );
}

/** What an Off-cycle's form sends, its `intent` left to the button without one. */
function OffCycleFields({
  intent,
  offCycle: { id, name },
}: {
  intent?: string;
  offCycle: { id: string; name: string };
}) {
  return (
    <>
      {intent && <input type="hidden" name="intent" value={intent} />}
      <input type="hidden" name="offCycleId" value={id} />
      <input type="hidden" name="name" value={name} />
    </>
  );
}
