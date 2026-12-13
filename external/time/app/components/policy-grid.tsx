import { PlusIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { useFetcher, useSearchParams } from "react-router";

import type { Policy } from "../data/policies.server";
import {
  allowanceText,
  approvalText,
  backdatingText,
  entrySummary,
  familyNames,
  families,
  leaveYearText,
  type LeaveYear,
  type PolicyEntry,
  type Type,
} from "../lib/policies";
import {
  LeaveYearDialog,
  TypeNameDialog,
  TypeSettingsDialog,
} from "./policy-dialogs";

/** The query parameter "Show archived Types" sets. */
const archivedParam = "archived";

/** What a cell shows of what its Policy says of a Type. */
function EntryCell({ entry }: { entry: PolicyEntry | undefined }) {
  if (entry === undefined) return <span aria-hidden>–</span>;
  if (entry === "withdrawn") {
    return <span className="font-medium line-through">Withdrawn</span>;
  }
  return (
    <>
      <span className="block font-medium text-foreground">
        {allowanceText(entry)}
      </span>
      <span className="block text-xs text-muted-foreground">
        {approvalText(entry)} · {backdatingText(entry).toLowerCase()}
      </span>
    </>
  );
}

/** A Type's row heading: its name, Rename, and Archive or Restore. */
function TypeHeading({ type, onRename }: { type: Type; onRename: () => void }) {
  const fetcher = useFetcher();
  const archiving = fetcher.state !== "idle";
  return (
    <th
      scope="row"
      className="border-b py-2 pr-3 text-left align-top font-medium"
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn(type.archived && "text-muted-foreground")}>
          {type.name}
        </span>
        {type.archived && <ArchivedBadge />}
        <span className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={`Rename ${type.name}`}
            onClick={onRename}
          >
            Rename
          </Button>
          <fetcher.Form method="post">
            <input
              type="hidden"
              name="intent"
              value={type.archived ? "restore-type" : "archive-type"}
            />
            <input type="hidden" name="typeId" value={type.id} />
            <Button
              type="submit"
              variant="ghost"
              size="xs"
              disabled={archiving}
              aria-label={`${type.archived ? "Restore" : "Archive"} ${type.name}`}
            >
              {type.archived ? "Restore" : "Archive"}
            </Button>
          </fetcher.Form>
        </span>
      </span>
    </th>
  );
}

/** Which of the grid's dialogs is open, and for which Type. */
type Open =
  | { dialog: "settings" | "rename"; type: Type }
  | { dialog: "add" | "leave-year" }
  | undefined;

/**
 * The Default Policy's grid: one column, its rows the Leave year's start
 * and then the Types by Family, a cell opening the dialog that sets all of
 * its Type's settings. Archived Types show only with "Show archived
 * Types", which the address keeps. Under it, Add a Type.
 */
export function DefaultPolicyGrid({
  policy,
  leaveYear,
  types,
}: {
  policy: Policy;
  leaveYear: LeaveYear;
  types: Type[];
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const showArchived = searchParams.get(archivedParam) === "true";
  const [open, setOpen] = useState<Open>();
  const closing = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined);
  };
  const shown = types.filter((type) => showArchived || !type.archived);
  const cell = "block w-full rounded px-2 py-1.5 text-left hover:bg-muted";

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table
          aria-label="Default Policy"
          className="w-full max-w-2xl border-separate border-spacing-0 text-sm"
        >
          <thead>
            <tr>
              <th className="w-64">
                <span className="sr-only">Setting</span>
              </th>
              <th
                scope="col"
                className="border-b border-l bg-primary/5 px-3 py-2 text-left align-bottom font-medium"
              >
                Default
                <span className="block text-xs font-normal text-muted-foreground">
                  This Policy: click a cell to change it
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th
                scope="row"
                className="border-b py-2 pr-3 text-left font-medium"
              >
                Leave year starts
              </th>
              <td className="border-b border-l bg-primary/5 p-0.5">
                <button
                  type="button"
                  className={cn(cell, "font-medium")}
                  aria-label={`Leave year starts: ${leaveYearText(leaveYear)}`}
                  onClick={() => setOpen({ dialog: "leave-year" })}
                >
                  {leaveYearText(leaveYear)}
                </button>
              </td>
            </tr>
            {families.flatMap((family) => [
              <tr key={family}>
                <th
                  colSpan={2}
                  scope="rowgroup"
                  className="pt-4 pb-1 text-left text-xs font-medium text-muted-foreground"
                >
                  {familyNames[family]}
                </th>
              </tr>,
              ...shown
                .filter((type) => type.family === family)
                .map((type) => {
                  const entry = policy.entries[type.id];
                  return (
                    <tr key={type.id}>
                      <TypeHeading
                        type={type}
                        onRename={() => setOpen({ dialog: "rename", type })}
                      />
                      <td className="border-b border-l bg-primary/5 p-0.5 align-top">
                        {type.archived ? (
                          <span
                            className={cn(cell, "hover:bg-transparent")}
                            aria-label={`${type.name}: ${entrySummary(entry)}`}
                          >
                            <EntryCell entry={entry} />
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={cell}
                            aria-label={`${type.name}: ${entrySummary(entry)}`}
                            onClick={() =>
                              setOpen({ dialog: "settings", type })
                            }
                          >
                            <EntryCell entry={entry} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                }),
            ])}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen({ dialog: "add" })}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add a Type
        </Button>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={showArchived}
            onChange={(event) =>
              setSearchParams(
                (params) => {
                  if (event.target.checked) params.set(archivedParam, "true");
                  else params.delete(archivedParam);
                  return params;
                },
                { replace: true, preventScrollReset: true },
              )
            }
          />
          Show archived Types
        </label>
        <span className="text-xs text-muted-foreground">
          “–” isn’t offered. A new Type is offered nowhere until a Policy sets
          it.
        </span>
      </div>

      <TypeNameDialog open={open?.dialog === "add"} onOpenChange={closing} />
      {open && "type" in open && (
        <>
          <TypeNameDialog
            type={open.type}
            open={open.dialog === "rename"}
            onOpenChange={closing}
          />
          <TypeSettingsDialog
            type={open.type}
            entry={policy.entries[open.type.id]}
            open={open.dialog === "settings"}
            onOpenChange={closing}
          />
        </>
      )}
      <LeaveYearDialog
        leaveYear={leaveYear}
        open={open?.dialog === "leave-year"}
        onOpenChange={closing}
      />
    </div>
  );
}
