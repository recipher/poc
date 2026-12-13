/**
 * Types and Policies as the pages and the data share them (ADR 0070): the
 * Families, a Type's settings in a Policy, a Leave year's start, and how
 * each is worded. Client-safe: no server code.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";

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
 * All of one Type's settings in a Policy, set together: whether it needs
 * approval in advance, how far it may be backdated, and its Allowance in
 * whole and half days, 0 allowed, or `null` when it doesn't count against
 * an Entitlement.
 */
export interface TypeSettings {
  approval: boolean;
  backdating: Backdating;
  allowance: number | null;
}

/** What one Policy says of one Type: its settings, or that it withdraws it. */
export type PolicyEntry = TypeSettings | "withdrawn";

/**
 * A new Type's first settings, by its Family: Leave needs approval, can't
 * be backdated and counts, with no Allowance until one is typed; Absence
 * needs none, is backdated without limit and doesn't count.
 */
export const familyDefaults = {
  leave: { approval: true, backdating: "none", allowance: 0 },
  absence: { approval: false, backdating: "unlimited", allowance: null },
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
export const allowanceText = ({ allowance }: TypeSettings) =>
  allowance === null
    ? "Doesn’t count"
    : allowance === 0
      ? "Counts, no Allowance"
      : `${daysText(allowance)} a year`;

/** A Policy's settings for a Type, in a sentence of three parts. */
export function entrySummary(entry: PolicyEntry | undefined) {
  if (entry === undefined) return "Not offered";
  if (entry === "withdrawn") return "Withdrawn";
  return `${allowanceText(entry)}, ${approvalText(entry).toLowerCase()}, ${backdatingText(entry).toLowerCase()}`;
}

/** The fields of the form that sets a Type's settings in a Policy. */
export const settingsFields = [
  "approval",
  "backdating",
  "backdatingDays",
  "counts",
  "allowance",
] as const;

/** The fields of the form that adds or renames a Type. */
export const typeFields = ["typeName", "family"] as const;

/** The fields of the form that sets a Policy's Leave year. */
export const leaveYearFields = ["day", "month"] as const;

/** What a form's fields say when they're wrong. */
export const policyMessages = {
  typeName: "Give the Type a name",
  shorterTypeName: `Keep the name to ${mostTypeNameCharacters} characters`,
  family: "Choose Leave or Absence",
  backdating: "Choose how far back it may be entered",
  backdatingDays: `Give a whole number of days from 1 to ${mostBackdatingDays}`,
  allowance: `Give an Allowance in whole or half days, from 0 to ${mostAllowance}`,
  day: "Give a day from 1 to 28",
  month: "Choose a month",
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
