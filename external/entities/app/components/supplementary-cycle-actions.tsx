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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { useRef, useState } from "react";
import { Link, useSubmit, type To } from "react-router";

import { ArchiveRecord } from "./archive-record";
import { supplementaryCycleNoun } from "../lib/nouns";
import { draftsDiscarded } from "../lib/schedules/generations";
import { generateFormAt, schedulesPath } from "../lib/schedule-search";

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
  const menu = useRef<HTMLButtonElement>(null);
  const submit = useSubmit();
  const fields = {
    payGroupId: cycle.payGroupId,
    cycleId: cycle.id,
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menu}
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
            <Link to={`${schedulesPath}/${cycle.payGroupId}`}>
              <CalendarDaysIcon aria-hidden className="size-4" />
              View Schedules
            </Link>
          </DropdownMenuItem>
          {!cycle.archived && (
            <DropdownMenuItem asChild>
              <Link
                to={generateFormAt("", {
                  payGroupId: cycle.payGroupId,
                  cycle: cycle.id,
                })}
              >
                <DocumentPlusIcon aria-hidden className="size-4" />
                Generate Schedules
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {cycle.archived ? (
            <DropdownMenuItem
              onSelect={() =>
                void submit(
                  { intent: "restore", ...fields, cycleName: cycle.name },
                  { method: "post" },
                )
              }
            >
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setArchiving(true)}>
              <ArchiveBoxIcon aria-hidden className="size-4" />
              Archive
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ArchiveRecord
        noun={supplementaryCycleNoun}
        nameField="cycleName"
        name={cycle.name}
        fields={fields}
        leaves="It leaves this tab and its Pay group’s Schedules."
        switchOnPage
        effects={drafts > 0 && draftsDiscarded(drafts)}
        open={archiving}
        onOpenChange={setArchiving}
        opener={menu}
      />
    </>
  );
}
