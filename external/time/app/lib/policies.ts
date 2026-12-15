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
 * What a Type that counts per Leave year does with a Worker's Balance
 * when their Leave year ends: the most days that carry over, in whole and
 * half days from 0.5, or `null`, nothing carrying and everything left a
 * Lapse; for how many months into the next Leave year they last, 1 to 11,
 * or `null`, for good, only with a cap; and whether a deficit carries
 * over, or is written off, whatever the cap.
 */
export interface CarryOverRule {
  cap: number | null;
  expiryMonths: number | null;
  deficitCarries: boolean;
}

/**
 * The rule of a Type that carries nothing and writes a deficit off, as
 * the seeded Default Policy's Types that count per Leave year have it.
 */
export const noCarryOver = {
  cap: null,
  expiryMonths: null,
  deficitCarries: false,
} as const satisfies CarryOverRule;

/**
 * The units a Type counted per Arrival counts in (ADR 0084): weeks, where
 * every calendar day counts and seven make a week, or Working days.
 */
export const arrivalUnits = ["weeks", "days"] as const;

/** The unit a Type counted per Arrival counts in. */
export type ArrivalUnit = (typeof arrivalUnits)[number];

/** What a Window's close after an Arrival's date is counted in. */
export const windowCloseUnits = ["weeks", "months", "years"] as const;

/** What a Window's close is counted in: weeks, months or years. */
export type WindowCloseUnit = (typeof windowCloseUnits)[number];

/** The most a Window may close after its Arrival's date, by its unit: 18 years. */
export const mostWindowClose = {
  weeks: 939,
  months: 216,
  years: 18,
} as const satisfies Record<WindowCloseUnit, number>;

/** The most weeks before its Arrival's date a Window may open. */
export const mostWindowOpensWeeks = 52;

/** The most Blocks a Policy may set as usual. */
export const mostBlocksLimit = 99;

/**
 * When Leave for an Arrival may be taken, as a Policy sets it: from
 * `opensWeeksBefore` weeks before the Arrival's date, 0 for the date
 * itself, to the day before `closes` after it.
 */
export interface WindowSetting {
  opensWeeksBefore: number;
  closes: { count: number; unit: WindowCloseUnit };
}

/**
 * A Type's per-Arrival setting (ADR 0083): its unit; its Allowance for one
 * Arrival, in whole weeks or whole and half Working days, 0 allowed, or
 * `null`, no limit but the Window; another for two or more children, or
 * `null`, the same; its Window; and the most Blocks it's usually taken
 * in, or `null`, any number. An Arrival stores it whole for each Type.
 */
export interface ArrivalSetting {
  unit: ArrivalUnit;
  allowance: number | null;
  allowanceForSeveral: number | null;
  window: WindowSetting;
  mostBlocks: number | null;
}

/**
 * How a Type counts against an Entitlement, as a Policy sets it: not at
 * all; per Leave year, with an Allowance a Leave year in whole and half
 * days, 0 allowed, and a carry-over rule; or per Arrival, by its
 * per-Arrival setting. Only a Type that counts per Leave year has a
 * carry-over rule.
 */
export type Counting =
  | { per: "none" }
  | { per: "leaveYear"; allowance: number; carryOver: CarryOverRule }
  | ({ per: "arrival" } & ArrivalSetting);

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
  "withdrawn" | "notCounting" | "countsPerArrival" | "notOffered";

/** The warning a Policy's page gives when its Floating Holidays add nothing. */
export const floatingHolidaysWarning = (
  typeName: string,
  trouble: FloatingHolidaysTrouble,
) =>
  `Holidays float into ${typeName}, which ${
    {
      withdrawn: "is withdrawn here",
      notCounting: "doesn’t count against an Entitlement here",
      countsPerArrival: "counts per Arrival here",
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

/** Weeks as the pages say them: "1 week", "52 weeks". */
export const weeksText = (weeks: number) =>
  `${weeks} ${weeks === 1 ? "week" : "weeks"}`;

/** An amount in a per-Arrival unit: "52 weeks", "10 days". */
export const arrivalAmountText = (amount: number, unit: ArrivalUnit) =>
  unit === "weeks" ? weeksText(amount) : daysText(amount);

/**
 * A per-Arrival Allowance as a cell says it: "52 weeks an Arrival", "60
 * days an Arrival, 90 for two or more children", or "No limit but the
 * Window".
 */
export function arrivalAllowanceText({
  unit,
  allowance,
  allowanceForSeveral,
}: ArrivalSetting) {
  if (allowance === null) return "No limit but the Window";
  const several =
    allowanceForSeveral === null
      ? ""
      : `, ${allowanceForSeveral} for two or more children`;
  return `${arrivalAmountText(allowance, unit)} an Arrival${several}`;
}

/** Years and months as the pages say them: "1 year", "18 months". */
const closesText = ({ count, unit }: WindowSetting["closes"]) =>
  unit === "weeks"
    ? weeksText(count)
    : unit === "months"
      ? monthsText(count)
      : `${count} ${count === 1 ? "year" : "years"}`;

/** When a Window opens, as the pages say it: "on the day", "11 weeks before". */
export const windowOpensText = ({ opensWeeksBefore }: WindowSetting) =>
  opensWeeksBefore === 0
    ? "on the day"
    : `${weeksText(opensWeeksBefore)} before`;

/** When a Window closes, as the pages say it: "1 year after". */
export const windowClosesText = ({ closes }: WindowSetting) =>
  `${closesText(closes)} after`;

/**
 * A Window as a cell says it: "From 11 weeks before to 1 year after",
 * "From the day to 52 weeks after".
 */
export const windowText = (window: WindowSetting) =>
  `From ${
    window.opensWeeksBefore === 0 ? "the day" : windowOpensText(window)
  } to ${windowClosesText(window)}`;

/** The most Blocks, as a cell says it: "up to 2 Blocks", "any number of Blocks". */
export const blocksText = ({
  mostBlocks,
}: Pick<ArrivalSetting, "mostBlocks">) =>
  mostBlocks === null
    ? "any number of Blocks"
    : `up to ${mostBlocks} ${mostBlocks === 1 ? "Block" : "Blocks"}`;

/** Whether a Type counts, and its Allowance, as a cell says it. */
export const allowanceText = ({ counting }: TypeSettings) =>
  byCounting(counting, {
    none: () => "Doesn’t count",
    leaveYear: ({ allowance }) =>
      allowance === 0
        ? "Counts, no Allowance"
        : `${daysText(allowance)} a year`,
    arrival: arrivalAllowanceText,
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

/**
 * A Policy's settings for a Type, in a sentence: its Allowance, approval
 * and backdating, and, for a Type that counts, its carry-over rule.
 */
export function entrySummary(entry: PolicyEntry | undefined) {
  if (entry === undefined) return "Not offered";
  if (entry === "withdrawn") return "Withdrawn";
  const settings = `${allowanceText(entry)}, ${approvalText(entry).toLowerCase()}, ${backdatingText(entry).toLowerCase()}`;
  return byCounting(entry.counting, {
    none: () => settings,
    leaveYear: ({ carryOver }) =>
      `${settings}, ${carryOverText(carryOver, ", ").toLowerCase()}`,
    // Approval and backdating are fixed for it, so go unsaid.
    arrival: (setting) =>
      `${allowanceText(entry)}, ${windowText(setting.window).toLowerCase()}, ${blocksText(setting)}`,
  });
}

/** The months a carry-over rule's expiry may be, short of for good. */
export const carryOverExpiryMonths = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
] as const;

/** The fields of the form that sets a Type's settings in a Policy. */
export const settingsFields = [
  "counts",
  "approval",
  "backdating",
  "backdatingDays",
  "allowance",
  "carriesOver",
  "carryOverCap",
  "carryOverExpiry",
  "deficitCarries",
  "arrivalUnit",
  "noLimit",
  "arrivalAllowance",
  "several",
  "arrivalAllowanceForSeveral",
  "windowOpensWeeks",
  "windowCloses",
  "windowClosesUnit",
  "blocksLimited",
  "mostBlocks",
] as const;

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
  counts: "Choose how it counts",
  arrivalUnit: "Choose weeks or Working days",
  arrivalWeeks: `Give an Allowance in whole weeks, from 0 to ${mostAllowance}`,
  windowOpensWeeks: `Give whole weeks from 0 to ${mostWindowOpensWeeks}`,
  windowCloses: "Give the Window’s close, at most 18 years after",
  windowClosesUnit: "Choose weeks, months or years",
  mostBlocks: `Give a whole number of Blocks from 1 to ${mostBlocksLimit}`,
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
