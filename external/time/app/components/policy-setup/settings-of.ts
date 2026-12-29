/**
 * The settings of a Policy being set up in one go, as its page lists them:
 * what each comes to, whose that is and whether it's set here. Pure and
 * client-safe.
 */
import type { ListedPolicy } from "../../data/policies-data";
import {
  inOwnUnit,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
  unitIn,
} from "../../lib/effective-policy";
import { accountsSetting } from "../../lib/hidden-types";
import { leaveYearText } from "../../lib/leave-year-setting";
import { atStart, inText } from "../../lib/place-names";
import {
  entrySummary,
  type Family,
  familyNames,
  holidaysText,
  timesheetText,
  type Type,
} from "../../lib/policies";
import { allowanceInFullText, saysTheSame } from "../../lib/steps-text";
import type { GridLayer } from "../policy-grid";
import { type BasePart, stepsPart } from "./use-policy-setup";

/** The groups the settings are listed in, in order, by name. */
export const groups = [
  ["base", "Leave year, Holidays and Timesheet"],
  ["leave", familyNames.leave],
  ["absence", familyNames.absence],
] as const satisfies readonly (readonly ["base" | Family, string])[];

/** One setting of a Policy being set up. */
export interface Setting {
  /** Which: "leaveYear", "holidays", "timesheet" or a Type's id. */
  part: string;
  name: string;
  group: (typeof groups)[number][0];
  /** Whose it is where it isn't set here, and what that comes to. */
  aboveName: string;
  inherited: string;
  /**
   * Whether it's set here to something else, to what it would be anyway, or
   * withdrawn, and what that comes to; nothing where it isn't set here.
   */
  here:
    | {
        is: "changed" | "same" | "withdrawn";
        says: string;
        /** The same and what it replaces, with a Type's Steps in full, as they may be all that changes. */
        inFull: { now: string; was: string };
      }
    | undefined;
  /** For a Type, whether it may be withdrawn here, and why not. */
  withdraw?: { refusal: string | undefined };
  /** Says that a Type's copy set its own unit, if it did. */
  unitNote?: string | undefined;
  /** The Accounts, by name, whose Workers a Region Policy won't reach for it. */
  notReached: readonly string[];
  /** The part that's a Type's Steps, where it counts per Leave year. */
  steps?: string | undefined;
}

/** The settings of `policy`, being set up under `above` as it stands, in the page's order. */
export function settingsOf({
  policy,
  above,
  types,
  listed,
  typeName,
  nameAbove,
  unitNote,
}: {
  policy: GridLayer;
  above: readonly GridLayer[];
  /** The Types it may set. */
  types: readonly Type[];
  listed: ListedPolicy[];
  typeName: (typeId: string) => string | undefined;
  /** Whose what a Policy above gives is said to be, by that Policy, if any. */
  nameAbove: (from: GridLayer | undefined) => string;
  unitNote: (typeId: string) => string | undefined;
}): Setting[] {
  const base = (
    part: BasePart,
    name: string,
    from: GridLayer | undefined,
    inherited: string,
    own: string | undefined,
  ): Setting => ({
    part,
    name,
    group: "base",
    aboveName: nameAbove(from),
    inherited,
    here:
      own === undefined
        ? undefined
        : {
            is: own === inherited ? "same" : "changed",
            says: own,
            inFull: { now: own, was: inherited },
          },
    notReached: [],
  });
  const leaveYear = resolveLeaveYear(above);
  const holidays = resolveHolidays(above);
  const timesheet = resolveTimesheet(above);
  const ofType = (type: Type): Setting => {
    const set = policy.entries[type.id];
    // Its amounts said in the unit they're in, its own or not.
    const entry = set && inOwnUnit(set, unitIn(above, type.id));
    const given = resolveType(above, type.id);
    const settings = entry ?? given?.settings;
    const inFull = {
      now: entrySummary(entry, typeName, allowanceInFullText),
      was: entrySummary(given?.settings, typeName, allowanceInFullText),
    };
    return {
      part: type.id,
      name: type.name,
      group: type.family,
      aboveName: nameAbove(given?.from),
      inherited: entrySummary(given?.settings, typeName),
      here:
        entry === undefined
          ? undefined
          : entry === "withdrawn"
            ? { is: "withdrawn", says: "Withdrawn here", inFull }
            : {
                is: saysTheSame(entry, given?.settings, typeName)
                  ? "same"
                  : "changed",
                says: entrySummary(entry, typeName),
                inFull,
              },
      withdraw: {
        refusal:
          policy.accountId !== null
            ? "Only a Country’s or a Region’s Policy can withdraw a Type"
            : !given
              ? `${atStart(inText(nameAbove(undefined)))} doesn’t offer it: there’s nothing to withdraw`
              : undefined,
      },
      unitNote: unitNote(type.id),
      notReached: accountsSetting(listed, policy, type.id),
      steps:
        settings &&
        settings !== "withdrawn" &&
        settings.counting.per === "leaveYear"
          ? stepsPart(type.id)
          : undefined,
    };
  };
  const all = [
    base(
      "leaveYear",
      "Leave year starts",
      leaveYear.from,
      leaveYearText(leaveYear.leaveYear),
      policy.leaveYear ? leaveYearText(policy.leaveYear) : undefined,
    ),
    base(
      "holidays",
      "Holidays",
      holidays.from,
      holidaysText(holidays.holidays, typeName),
      policy.holidays ? holidaysText(policy.holidays, typeName) : undefined,
    ),
    base(
      "timesheet",
      "Timesheet",
      timesheet.from,
      timesheetText(timesheet.timesheet),
      policy.timesheet ? timesheetText(policy.timesheet) : undefined,
    ),
    ...types.map(ofType),
  ];
  return groups.flatMap(([group]) => all.filter((one) => one.group === group));
}
