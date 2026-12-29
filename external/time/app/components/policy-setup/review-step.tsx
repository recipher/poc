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

/**
 * The wizard's last step: everything `setup` sets, with what it replaces, or
 * that it's the same, how many Workers it reaches, whose Leave years it moves and whose
 * Time off it counts again, which a Policy copied from another, or a template,
 * says only here, and why the action refused to add the Policy, if it did.
 */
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
  /** The new Policy's name. */
  title: string;
  setup: SetupDraft;
  /** How many Workers it will be a layer of, once loaded. */
  reaches: number | undefined;
  /** What the Policies above give, the Leave year once loaded. */
  inherited: {
    leaveYear: LeaveYear | undefined;
    holidays: Holidays;
    timesheet: Timesheet;
  };
  /** How many Workers' Leave years adding it moves. */
  moving: LeaveYearsMoving;
  /** What adding it counts again, as Types come into or out of calendar days. */
  switching: SetupSwitching;
  /** The Types the new Policy may set. */
  types: Type[];
  parentStack: GridLayer[];
  typeName: (typeId: string) => string | undefined;
  parentName: string;
  /** Says a Type's copy set its own unit, by the Type's id, if it did. */
  unitNote: (typeId: string) => string | undefined;
  refusal: string | undefined;
  /** Whether there's a Policy there, which sets nothing. */
  there: boolean;
  /** The Account Policies that keep a Type it sets from their Workers. */
  notReached: readonly unknown[];
  /** What to know before it's added, under its changes. */
  children?: ReactNode;
}) {
  /** Every change, with what it replaces. */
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
