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
import { useId, useRef, useState } from "react";
import { Link, useSubmit, type To } from "react-router";

import { payGroupNoun } from "../lib/nouns";
import type { PayGroup } from "../lib/pay-groups";
import { ArchiveRecord } from "./archive-record";
import { draftsDiscarded } from "../lib/schedules/generations";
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
  const menu = useRef<HTMLButtonElement>(null);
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
            ref={menu}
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
      <ArchiveRecord
        noun={payGroupNoun}
        nameField="payGroupName"
        name={payGroup.name}
        fields={{ payGroupId: payGroup.id }}
        leaves="It leaves the Pay groups tab."
        switchOnPage
        effects={
          drafts > 0 &&
          (cycles > 1
            ? `It discards ${drafts} Draft Schedules across ${cycles} Cycles, which restoring won’t bring back.`
            : draftsDiscarded(drafts))
        }
        open={archiving}
        onOpenChange={setArchiving}
        opener={menu}
      />
    </>
  );
}
