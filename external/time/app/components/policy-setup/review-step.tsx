import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import { inOwnUnit, resolveType, unitIn } from "../../lib/effective-policy";
import {
  entrySummary,
  holidaysText,
  timesheetText,
  type Holidays,
  type Timesheet,
  type Type,
} from "../../lib/policies";
import { leaveYearText, type LeaveYear } from "../../lib/leave-year-setting";
import { allowanceInFullText, saysTheSame } from "../../lib/steps-text";
import { FormError } from "../policy-dialogs/dialog-parts";
import { LeaveYearsMovingNote } from "../policy-dialogs/leave-years-moving-note";
import type { GridLayer } from "../policy-grid";
import type { LeaveYearsMoving } from "../../lib/use-leave-years-moving";
import type { SetupSwitching } from "../../lib/use-setup-switching";
import { SetupSwitchingNote } from "../policy-dialogs/counting-effects-note";
import type { SetupDraft } from "./copied-policy";
import { inText } from "../../lib/place-names";

export function ReviewStep({
  title,
  setup,
  reaches,
  inherited,
  moving,
  switching,
  types,
  parentStack,
  typeName,
  parentName,
  unitNote,
  refusal,
  there,
  notReached,
  children,
}: {
  title: string;
  setup: SetupDraft;
  reaches: number | undefined;
  inherited: {
    leaveYear: LeaveYear | undefined;
    holidays: Holidays;
    timesheet: Timesheet;
  };
  moving: LeaveYearsMoving;
  switching: SetupSwitching;
  types: Type[];
  parentStack: GridLayer[];
  typeName: (typeId: string) => string | undefined;
  parentName: string;
  unitNote: (typeId: string) => string | undefined;
  refusal: string | undefined;
  there: boolean;
  notReached: readonly unknown[];
  children?: ReactNode;
}) {
  const changes = [
    setup.leaveYear &&
      inherited.leaveYear && {
        what: "Leave year starts",
        now: leaveYearText(setup.leaveYear),
        was: leaveYearText(inherited.leaveYear),
      },
    setup.holidays && {
      what: "Holidays",
      now: holidaysText(setup.holidays, typeName),
      was: holidaysText(inherited.holidays, typeName),
    },
    setup.timesheet && {
      what: "Timesheet",
      now: timesheetText(setup.timesheet),
      was: timesheetText(inherited.timesheet),
    },
    ...types.flatMap((type) => {
      const entry = setup.entries[type.id];
      if (entry === undefined) return [];
      return {
        what: type.name,
        // With its Steps in full, as they may be all that changes.
        now: entrySummary(
          inOwnUnit(entry, unitIn(parentStack, type.id)),
          typeName,
          allowanceInFullText,
        ),
        was: entrySummary(
          resolveType(parentStack, type.id)?.settings,
          typeName,
          allowanceInFullText,
        ),
        same: saysTheSame(
          inOwnUnit(entry, unitIn(parentStack, type.id)),
          resolveType(parentStack, type.id)?.settings,
          typeName,
        ),
        note: unitNote(type.id),
      };
    }),
  ].filter((change) => !!change);

  return (
    <>
      <p className="text-sm">
        {there ? "Sets up" : "Adds"} the {title} Policy, under{" "}
        {inText(parentName)},{" "}
        {changes.length === 0
          ? "changing nothing: it inherits everything, as Add makes it."
          : "with:"}
      </p>
      <p className="text-sm">
        {reaches === undefined
          ? "Counting the Workers it reaches…"
          : `It reaches ${reaches === 1 ? "1 Worker" : `${reaches} Workers`} as soon as it’s ${there ? "saved" : "added"}${notReached.length > 0 ? ", but for the Types below that an Account’s own Policy sets" : ""}.`}
      </p>
      {changes.length > 0 && (
        <ul
          aria-label="Changes"
          className="flex flex-col divide-y rounded-md border"
        >
          {changes.map((change) => {
            const same =
              "same" in change ? change.same : change.now === change.was;
            return (
              <li key={change.what} className="flex flex-col gap-0.5 px-3 py-2">
                <span className="text-sm font-medium">{change.what}</span>
                <span className="text-sm">{change.now}</span>
                <span
                  className={cn(
                    "text-xs text-muted-foreground",
                    !same && "line-through",
                  )}
                >
                  {same ? `The same as ${inText(parentName)}` : change.was}
                </span>
                {"note" in change && change.note && (
                  <span className="text-xs text-muted-foreground">
                    {change.note}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {children}
      <LeaveYearsMovingNote {...moving} />
      <SetupSwitchingNote {...switching} typeName={typeName} />
      <FormError>{refusal}</FormError>
    </>
  );
}
