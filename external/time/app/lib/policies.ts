/**
 * Types and Policies as the pages and the data share them (ADR 0070): the
 * Families, a Type's settings in a Policy, a Leave year's start, and how
 * each is worded. Client-safe: no server code.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";

import { shortDayText } from "./days.ts";

/** The two Families of time off, as `types.family` stores them. */
export const families = ["leave", "absence"] as const;

/** A Type's Family: Leave or Absence, for good. */
export type Family = (typeof families)[number];

/** Each Family's name, as the pages say it. */
export const familyNames = {
  leave: "Leave",
  absence: "Absence",
} as const satisfies Record<Family, string>;

/** Whether `value` is a Family. */
export const isFamily = (value: unknown): value is Family =>
  families.includes(value as Family);

/** A Type of time off. */
export interface Type {
  id: string;
  name: string;
  family: Family;
  archived: boolean;
}

/**
 * How far back a Type may be entered, as `policy_types.backdating` keeps
 * it: not at all, up to some days, or without limit.
 */
export type BackdatingKind = "none" | "days" | "unlimited";

/** How far back a Type may be entered: `none`, a number of days, or `unlimited`. */
export type Backdating = "none" | "unlimited" | number;

/**
 * A Type that protects another's unused days when its Leave year ends
 * (ADR 0085), and for how many months from the next Leave year's start
 * its Protected days last, 1 to 60, or `null`, for good.
 */
export interface Protector {
  typeId: string;
  expiryMonths: number | null;
}

/**
 * What a Type that counts per Leave year does with a Worker's Balance
 * when their Leave year ends: the most days that carry over, in whole and
 * half days from 0.5, or `null`, nothing carrying and everything left a
 * Lapse; for how many months into the next Leave year they last, 1 to 11,
 * or `null`, for good, only with a cap; whether a deficit carries over,
 * or is written off, whatever the cap; and the Types that protect its
 * days beyond the cap (ADR 0085), any of them but itself, none by default.
 */
export interface CarryOverRule {
  cap: number | null;
  expiryMonths: number | null;
  deficitCarries: boolean;
  protectedBy: readonly Protector[];
}

/**
 * The rule of a Type that carries nothing, writes a deficit off and has
 * no Protected days, as the seeded Default Policy's Types that count per
 * Leave year have it.
 */
export const noCarryOver = {
  cap: null,
  expiryMonths: null,
  deficitCarries: false,
  protectedBy: [],
} as const satisfies CarryOverRule;

/**
 * How a Type counts against an Entitlement, as a Policy sets it: not at
 * all, or per Leave year, with an Allowance a Leave year in whole and half
 * days, 0 allowed, and a carry-over rule. Only a Type that counts per
 * Leave year has either.
 */
export type Counting =
  | { per: "none" }
  | { per: "leaveYear"; allowance: number; carryOver: CarryOverRule };

/** The ways a Type may count, as `Counting`'s `per` names them. */
export type CountingPer = Counting["per"];

/** A Type that doesn't count. */
export const doesNotCount = { per: "none" } as const satisfies Counting;

/**
 * What `cases` makes of `counting`, by how it counts: one case for each
 * way a Type may count, so a new way fails the typecheck wherever it
 * isn't handled.
 */
export const byCounting = <R>(
  counting: Counting,
  cases: {
    [P in CountingPer]: (counting: Extract<Counting, { per: P }>) => R;
  },
): R => (cases[counting.per] as (counting: Counting) => R)(counting);

/**
 * All of one Type's settings in a Policy, set together: whether it needs
 * approval in advance, how far it may be backdated, and how it counts.
 */
export interface TypeSettings {
  approval: boolean;
  backdating: Backdating;
  counting: Counting;
}

/** What one Policy says of one Type: its settings, or that it withdraws it. */
export type PolicyEntry = TypeSettings | "withdrawn";

/**
 * A new Type's first settings, by its Family: Leave needs approval, can't
 * be backdated and counts, with an Allowance of 20 days; Absence needs
 * none, is backdated without limit and doesn't count.
 */
export const familyDefaults = {
  leave: {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
  },
  absence: {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  },
} as const satisfies Record<Family, TypeSettings>;

/** The most days back a Type may be backdated by, short of without limit. */
export const mostBackdatingDays = 365;
/** The largest Allowance a Policy may give. */
export const mostAllowance = 366;
/** The most characters in a Type's name. */
export const mostTypeNameCharacters = 80;

/** When a Leave year starts: a day from 1 to 28, and a month from 1 to 12. */
export interface LeaveYear {
  day: number;
  month: number;
}

/**
 * What a Policy makes a Worker's Holidays (ADR 0078): Fixed, days off on
 * their dates, or Floating, Working days, as many days as the Worker has
 * Holidays added to the Entitlement of the Type with `typeId`.
 */
export type Holidays = { kind: "fixed" } | { kind: "floating"; typeId: string };

/** Holidays' two settings, as `policies.holidays` stores them. */
export type HolidaysKind = Holidays["kind"];

/** Holidays where no Policy sets them. */
export const fixedHolidays = { kind: "fixed" } as const satisfies Holidays;

/**
 * Holidays as the pages say them: "Fixed", or "Floating into Annual leave",
 * naming the Type by `typeName` (by its id when it has none).
 */
export const holidaysText = (
  holidays: Holidays,
  typeName: (typeId: string) => string | undefined,
) =>
  holidays.kind === "fixed"
    ? "Fixed"
    : `Floating into ${typeName(holidays.typeId) ?? holidays.typeId}`;

/** Why Floating Holidays add nothing, as `floatingHolidaysTrouble` says it. */
export type FloatingHolidaysTrouble =
  "withdrawn" | "notCounting" | "notOffered";

/** The warning a Policy's page gives when its Floating Holidays add nothing. */
export const floatingHolidaysWarning = (
  typeName: string,
  trouble: FloatingHolidaysTrouble,
) =>
  `Holidays float into ${typeName}, which ${
    {
      withdrawn: "is withdrawn here",
      notCounting: "doesn’t count against an Entitlement here",
      notOffered: "isn’t offered here",
    }[trouble]
  }, so they add nothing.`;

/**
 * What a Policy makes a Worker's Timesheet (ADR 0075): Off, Optional, or
 * Required from the day `from` (ISO), the one dated setting on a Policy.
 */
export type Timesheet =
  | { state: "off" }
  | { state: "optional" }
  | { state: "required"; from: string };

/** A Timesheet's three states, as `policies.timesheet` stores them. */
export type TimesheetState = Timesheet["state"];

/** The Timesheet where no Policy sets it, and as the Default ships. */
export const timesheetOff = { state: "off" } as const satisfies Timesheet;

/** The states from lowest to highest: an Account Policy may only raise. */
export const timesheetStates = [
  "off",
  "optional",
  "required",
] as const satisfies readonly TimesheetState[];

/** Whether `timesheet` is lower than `than`: Off, then Optional, then Required. */
export const timesheetLower = (timesheet: Timesheet, than: Timesheet) =>
  timesheetStates.indexOf(timesheet.state) <
  timesheetStates.indexOf(than.state);

/**
 * A Timesheet as the pages say it: "Off", "Optional", or "Required from
 * 4 Jan 2027".
 */
export const timesheetText = (timesheet: Timesheet) =>
  timesheet.state === "required"
    ? `Required from ${shortDayText(timesheet.from)}`
    : { off: "Off", optional: "Optional" }[timesheet.state];

/** The months, January first, as a Leave year's start names them. */
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** A Leave year's start as the pages say it: "1 January", "6 April". */
export const leaveYearText = ({ day, month }: LeaveYear) =>
  `${day} ${monthNames[month - 1]}`;

/** Days as the pages say them: "1 day", "2.5 days", "0 days". */
export const daysText = (days: number) =>
  `${days} ${days === 1 ? "day" : "days"}`;

/** Whether a Type needs approval, as a cell says it. */
export const approvalText = ({ approval }: TypeSettings) =>
  approval ? "Approval in advance" : "No approval";

/** How far back a Type may be entered, as a cell says it. */
export const backdatingText = ({ backdating }: TypeSettings) =>
  backdating === "none"
    ? "No backdating"
    : backdating === "unlimited"
      ? "Backdated without limit"
      : `Backdated up to ${daysText(backdating)}`;

/** Whether a Type counts, and its Allowance, as a cell says it. */
export const allowanceText = ({ counting }: TypeSettings) =>
  byCounting(counting, {
    none: () => "Doesn’t count",
    leaveYear: ({ allowance }) =>
      allowance === 0
        ? "Counts, no Allowance"
        : `${daysText(allowance)} a year`,
  });

/** Months as the pages say them: "1 month", "3 months". */
export const monthsText = (months: number) =>
  `${months} ${months === 1 ? "month" : "months"}`;

/**
 * A carry-over rule as a cell says it: "Up to 5 days carry over, for 3
 * months · a deficit carries", or "Nothing carries over", its two parts
 * joined by `separator`.
 */
export function carryOverText(
  { cap, expiryMonths, deficitCarries }: CarryOverRule,
  separator = " · ",
) {
  const carried =
    cap === null
      ? "Nothing carries over"
      : `Up to ${daysText(cap)} carry over${
          expiryMonths === null ? "" : `, for ${monthsText(expiryMonths)}`
        }`;
  return deficitCarries ? `${carried}${separator}a deficit carries` : carried;
}

/**
 * What a carry-over rule does to a Worker with 7 days left when their
 * Leave year ends, and to one who is 2 days over, as the dialog says it.
 */
export function carryOverExample({
  cap,
  expiryMonths,
  deficitCarries,
}: CarryOverRule) {
  const left = 7;
  const over = 2;
  const carried = Math.min(left, cap ?? 0);
  const lapse = left - carried;
  const unused =
    cap === null
      ? `A Worker with ${left} days left when the Leave year ends loses them all.`
      : `A Worker with ${left} days left when the Leave year ends takes ${carried} into the next${
          expiryMonths === null
            ? ""
            : `, to use in its first ${monthsText(expiryMonths)}`
        }${lapse > 0 ? `; ${daysText(lapse)} lapse` : ""}.`;
  return `${unused} One who is ${over} days over starts the next ${
    deficitCarries ? `${over} days down` : "afresh"
  }.`;
}

/** How long days last, as the pages say it: "for 12 months", "for good". */
export const forMonthsText = (months: number | null) =>
  months === null ? "for good" : `for ${monthsText(months)}`;

/**
 * A protecting Type as a line of the Protected days row says it:
 * "Maternity leave, for 12 months", naming the Type by `typeName` (by its
 * id when it has none).
 */
export const protectorText = (
  { typeId, expiryMonths }: Protector,
  typeName: (typeId: string) => string | undefined,
) => `${typeName(typeId) ?? typeId}, ${forMonthsText(expiryMonths)}`;

/**
 * A Type's protecting Types in a line: "Maternity leave, for 12 months;
 * Sickness, for good", or "None".
 */
export const protectedDaysText = (
  protectedBy: readonly Protector[],
  typeName: (typeId: string) => string | undefined,
) =>
  protectedBy.length === 0
    ? "None"
    : protectedBy
        .map((protector) => protectorText(protector, typeName))
        .join("; ");

/**
 * A Policy's settings for a Type, in a sentence: its Allowance, approval
 * and backdating, and, for a Type that counts, its carry-over rule, then
 * its protecting Types if it has any, named by `typeName`.
 */
export function entrySummary(
  entry: PolicyEntry | undefined,
  typeName: (typeId: string) => string | undefined = () => undefined,
) {
  if (entry === undefined) return "Not offered";
  if (entry === "withdrawn") return "Withdrawn";
  const settings = `${allowanceText(entry)}, ${approvalText(entry).toLowerCase()}, ${backdatingText(entry).toLowerCase()}`;
  return byCounting(entry.counting, {
    none: () => settings,
    leaveYear: ({ carryOver }) =>
      `${settings}, ${carryOverText(carryOver, ", ").toLowerCase()}${
        carryOver.protectedBy.length === 0
          ? ""
          : `, its Protected days kept by ${protectedDaysText(carryOver.protectedBy, typeName)}`
      }`,
  });
}

/** The months a carry-over rule's expiry may be, short of for good. */
export const carryOverExpiryMonths = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
] as const;

/** The most months a protecting Type keeps Protected days, short of for good. */
export const mostProtectedMonths = 60;

/** The months a protecting Type may keep Protected days, short of for good. */
export const protectedExpiryMonths = Array.from(
  { length: mostProtectedMonths },
  (_, index) => index + 1,
);

/**
 * The form field that says how long the Type with `typeId` keeps
 * Protected days, `never` or a number of months, sent only while it's
 * ticked.
 */
export const protectorField = (typeId: string) => `protectedBy.${typeId}`;

/** The fields of the form that sets a Type's settings in a Policy. */
export const settingsFields = [
  "approval",
  "backdating",
  "backdatingDays",
  "counts",
  "allowance",
  "carriesOver",
  "carryOverCap",
  "carryOverExpiry",
  "deficitCarries",
  "protectedBy",
] as const;

/** The form's fields for each of `protectedBy`, as `protectorField` names them. */
export const protectorValues = (
  protectedBy: readonly Protector[],
): Record<string, string> =>
  Object.fromEntries(
    protectedBy.map(({ typeId, expiryMonths }) => [
      protectorField(typeId),
      expiryMonths === null ? "never" : String(expiryMonths),
    ]),
  );

/**
 * The form's fields that set `settings` whole, as the settings form sends
 * them: a field ticked is present, one not ticked absent.
 */
export function settingsValues({
  approval,
  backdating,
  counting,
}: TypeSettings): Record<string, string> {
  return {
    ...(approval && { approval: "on" }),
    backdating: typeof backdating === "number" ? "days" : backdating,
    ...(typeof backdating === "number" && {
      backdatingDays: String(backdating),
    }),
    ...byCounting<Record<string, string>>(counting, {
      none: () => ({}),
      leaveYear: ({ allowance, carryOver }) => ({
        counts: "on",
        allowance: String(allowance),
        ...(carryOver.cap !== null && {
          carriesOver: "on",
          carryOverCap: String(carryOver.cap),
          carryOverExpiry:
            carryOver.expiryMonths === null
              ? "never"
              : String(carryOver.expiryMonths),
        }),
        ...(carryOver.deficitCarries && { deficitCarries: "on" }),
        ...protectorValues(carryOver.protectedBy),
      }),
    }),
  };
}

/** The fields of the form that adds or renames a Type. */
export const typeFields = ["typeName", "family"] as const;

/** The fields of the form that sets a Policy's Leave year. */
export const leaveYearFields = ["day", "month"] as const;

/** The fields of the form that sets a Policy's Holidays. */
export const holidaysFields = ["holidays", "holidaysTypeId"] as const;

/** The fields of the form that sets a Policy's Timesheet. */
export const timesheetFields = ["timesheet", "timesheetFrom"] as const;

/** What a form's fields say when they're wrong. */
export const policyMessages = {
  typeName: "Give the Type a name",
  shorterTypeName: `Keep the name to ${mostTypeNameCharacters} characters`,
  family: "Choose Leave or Absence",
  backdating: "Choose how far back it may be entered",
  backdatingDays: `Give a whole number of days from 1 to ${mostBackdatingDays}`,
  allowance: `Give an Allowance in whole or half days, from 0 to ${mostAllowance}`,
  carryOverCap: `Give the most days carried over in whole or half days, from 0.5 to ${mostAllowance}`,
  carryOverExpiry: "Choose how long carried days last",
  protectedBy: `Choose how long each Type keeps them: 1 to ${mostProtectedMonths} months, or for good`,
  day: "Give a day from 1 to 28",
  month: "Choose a month",
  holidays: "Choose Fixed or Floating",
  holidaysTypeId: "Choose the Type they’re added to",
  timesheet: "Choose Off, Optional or Required",
  timesheetFrom: "Give the date it applies from",
} as const;

/** What a name already taken says, naming whether its holder is Archived. */
export const typeNameTaken = ({
  name,
  archived,
}: {
  name: string;
  archived: boolean;
}) =>
  archived
    ? `An Archived Type is already called ${name}`
    : `Another Type is already called ${name}`;

/** A Policy's layer: the Default, a Country's, or an Account's in a Country. */
export interface PolicyAddress {
  country: string | null;
  accountId: string | null;
}

/**
 * A Policy's address, by its layer: `/policies/default`,
 * `/policies/<country>` or `/policies/<country>/<account id>`.
 */
export const policyHref = ({ country, accountId }: PolicyAddress) =>
  country === null
    ? "/policies/default"
    : accountId === null
      ? `/policies/${country}`
      : `/policies/${country}/${accountId}`;

/**
 * A Policy's name, as its layer gives it, Policies having none of their
 * own: "Default", the Country's name, or "Acme in Netherlands".
 */
export function policyName(
  { country, accountId }: PolicyAddress,
  accountName?: string | null,
) {
  if (country === null) return "Default";
  const place = isCountry(country) ? countryName(country) : country;
  if (accountId === null) return place;
  return `${accountName ?? "Unknown account"} in ${place}`;
}
