import { newId, type Author, type Result } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import {
  type TimeEvent,
  type TimeTypeEvent,
  type TimeTypeRecord,
  timeSource,
  timeTypeDetailTypes,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import { byCountryName, type Country } from "@poc/ui/lib/countries";
import { sql, type Kysely, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  countsPerLeaveYearIn,
  holidaysFloatBy,
  resolveStandardDay,
  resolveTimesheet,
  resolveType,
  stackOf,
  type PolicyLayer,
  type StackWorker,
} from "../lib/effective-policy.ts";
import {
  byCounting,
  countsInHours,
  isFullTimeWeek,
  isStandardDay,
  policyName,
  timesheetLower,
  type Backdating,
  type DayUnit,
  type Family,
  type FullTimeWeek,
  type Holidays,
  type HolidaysKind,
  type LeaveYear,
  type PolicyEntry,
  type Protector,
  type StoredArrivalUnit,
  type Timesheet,
  type TimesheetState,
  type Type,
  type TypeSettings,
  type Unit,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { violates } from "./constraints.server.ts";
import {
  beforeCalendarChange,
  recount,
  systemCauses,
} from "./recount.server.ts";
import {
  entryOf,
  holidaysOf,
  policyColumns,
  policyOf,
  readPoliciesInUse,
  timesheetOf,
  type PolicyRow,
} from "./policies-in-use.server.ts";

/** A refusal because `holder`, Archived or not, already has the name. */
export interface NameTaken {
  ok: false;
  failure: "nameTaken";
  holder: { name: string; archived: boolean };
}

/** What adding a Type did: added it, or refused a name already taken. */
export type AddTypeResult = Result<Type> | NameTaken;

/**
 * What renaming a Type did: renamed it, or refused it because there's none
 * with its id (`notFound`) or another Type has the name.
 */
export type RenameTypeResult = Result<Type, "notFound"> | NameTaken;

/**
 * A refusal because Policies in use float their Holidays into a Type: their
 * names, the Default first, then by Country and Account.
 */
export interface HolidaysFloatInto {
  ok: false;
  failure: "holidaysFloatInto";
  policies: string[];
}

/**
 * What Archiving or restoring a Type did, or why it refused: there's no
 * such Type (`notFound`), or Policies in use float their Holidays into it
 * (`holidaysFloatInto`), named.
 */
export type ArchiveTypeResult = Result<Type, "notFound"> | HolidaysFloatInto;

/**
 * What setting or clearing a Type in a Policy did: gave the Policy as it is
 * now, or refused it because there's no such Policy (`notFound`), no such
 * Type (`typeNotFound`), the Type is Archived (`typeArchived`), which no
 * Policy newly sets, or it would stop counting in the own stack of a
 * Policy in use whose Holidays float into it (`holidaysFloatInto`), named,
 * or change the unit of a Policy below that inherits it
 * (`unitInherited`), named.
 */
export type SetPolicyTypeResult =
  | Result<Policy, "notFound" | "typeNotFound" | "typeArchived">
  | HolidaysFloatInto
  | UnitInherited;

/**
 * A refusal to change the unit Policies below come to for a Type, named,
 * that leave it to the layers above: their amounts are in the unit they
 * inherit now, and never inherited in another (ADR 0086).
 */
export interface UnitInherited {
  ok: false;
  failure: "unitInherited";
  policies: string[];
}

/**
 * What setting a Policy's Leave year did: gave the Policy as it is now, or
 * refused it because there's no such Policy (`notFound`), or because it
 * would leave the Default Policy without one (`leaveYearRequired`).
 */
export type SetLeaveYearResult = Result<
  Policy,
  "notFound" | "leaveYearRequired"
>;

/**
 * What setting a Policy's Holidays did: gave the Policy as it is now, or
 * refused it because there's no such Policy (`notFound`), or for Floating,
 * no such Type (`typeNotFound`), an Archived one (`typeArchived`), or one
 * the Policy's stack doesn't offer as counting against an Entitlement
 * (`typeNotCounting`).
 */
export type SetHolidaysResult = Result<
  Policy,
  "notFound" | "typeNotFound" | "typeArchived" | "typeNotCounting"
>;

/**
 * What setting a Policy's Timesheet did: gave the Policy as it is now, or
 * refused it because there's no such Policy (`notFound`), because it would
 * leave the Default Policy's blank (`timesheetRequired`), or for an Account
 * Policy, because it's lower than what its Country Policy comes to
 * (`belowCountry`).
 */
export type SetTimesheetResult = Result<
  Policy,
  "notFound" | "timesheetRequired" | "belowCountry"
>;

/**
 * What setting a Policy's Standard day did: gave the Policy as it is now,
 * or refused it because there's no such Policy (`notFound`), because it
 * would leave the Default Policy without one (`standardDayRequired`), or
 * because it isn't whole minutes, more than 0 and at most 24h
 * (`standardDayOutOfRange`).
 */
export type SetStandardDayResult = Result<
  Policy,
  "notFound" | "standardDayRequired" | "standardDayOutOfRange"
>;

/**
 * What setting a Policy's Full-time week did: gave the Policy as it is
 * now, or refused it because there's no such Policy (`notFound`), or
 * because it isn't 1 to 7 whole days with whole minutes more than 0 and at
 * most a day for each (`fullTimeWeekOutOfRange`).
 */
export type SetFullTimeWeekResult = Result<
  Policy,
  "notFound" | "fullTimeWeekOutOfRange"
>;

/**
 * What withdrawing a Type in a Policy did: as setting one does, or refused
 * because only a Country Policy withdraws a Type (`notCountryPolicy`).
 */
export type WithdrawPolicyTypeResult =
  SetPolicyTypeResult | { ok: false; failure: "notCountryPolicy" };

/**
 * What adding a Policy did: gave it, new, revived or already there, or
 * refused it for an Account Time holds no Copy of (`accountNotFound`).
 */
export type AddPolicyResult = Result<Policy, "accountNotFound">;

/**
 * What a Policy is given as it's added, set up in one go: its Leave year,
 * Holidays and Timesheet, each `null` to leave it to the layer above, and
 * what it sets or withdraws, by Type id.
 */
export interface PolicySetup {
  leaveYear: LeaveYear | null;
  holidays: Holidays | null;
  timesheet: Timesheet | null;
  entries: Record<string, PolicyEntry>;
}

/** One of a Policy setup's parts: a Type's id, or one of the Policy's own settings. */
export type SetupPart = "leaveYear" | "holidays" | "timesheet" | (string & {});

/** Why setting one part of a Policy setup was refused, as setting it alone would be. */
export type SetupRefusal = Exclude<
  | WithdrawPolicyTypeResult
  | SetLeaveYearResult
  | SetHolidaysResult
  | SetTimesheetResult,
  { ok: true }
>;

/**
 * What adding a Policy set up in one go did: gave it, or refused it, adding
 * nothing, for an Account Time holds no Copy of (`accountNotFound`), a
 * Policy already in use there (`inUse`), or a part of its setup refused
 * (`refused`), named, with the refusal setting it alone would give.
 */
export type AddPolicyWithResult =
  | Result<Policy, "accountNotFound" | "inUse">
  | { ok: false; failure: "refused"; part: SetupPart; refusal: SetupRefusal };

/** Rolls a Policy setup's transaction back, carrying why. */
class SetupRefused extends Error {
  readonly result: AddPolicyWithResult;
  constructor(result: AddPolicyWithResult) {
    super("A Policy setup was refused");
    this.result = result;
  }
}

/**
 * What removing a Policy did, or why it refused: there's no such Policy in
 * use (`notFound`), or it isn't empty (`notEmpty`): it sets a Type, a
 * Leave year, its Holidays, its Timesheet or its Standard day, has Account
 * Policies under it, or is the Default.
 */
export type RemovePolicyResult = Result<undefined, "notFound" | "notEmpty">;

/** A Policy as its page shows it: its layer, its Leave year and the Types it sets. */
export interface Policy {
  id: string;
  version: number;
  /** Its Country, or `null` for the Default. */
  country: Country | null;
  /** Its Account, for an Account Policy, or `null`. */
  accountId: string | null;
  /** When its Leave year starts, or `null` to leave it to the layer above. */
  leaveYear: LeaveYear | null;
  /** What it says of each Type it sets or withdraws, by the Type's id. */
  entries: Record<string, PolicyEntry>;
  /** What it makes Holidays, or `null` to leave them to the layer above. */
  holidays: Holidays | null;
  /** What it makes the Timesheet, or `null` to leave it to the layer above. */
  timesheet: Timesheet | null;
  /**
   * How long it makes each Working day of a Worker with no Working
   * pattern, in minutes, or `null` to leave it to the layer above. The
   * Default always has one.
   */
  standardDay: number | null;
  /**
   * What it takes as full-time, to pro-rate an Allowance by Working
   * pattern, or `null` to leave it to the layer above.
   */
  fullTimeWeek: FullTimeWeek | null;
}

/** A Policy as the list of Policies shows it. */
export interface ListedPolicy {
  id: string;
  country: Country | null;
  accountId: string | null;
  /** Its Account's name, from the Copy, or `null` if it doesn't hold it. */
  accountName: string | null;
  /** Whether its Account is Archived, so it applies to nobody for now. */
  accountArchived: boolean;
  /** How many Workers, Archived ones aside, it's a layer of. */
  workers: number;
}

/** A page of the Workers under a Policy, and how many there are. */
export interface WorkersUnderPage {
  workers: WorkerUnder[];
  page: number;
  pages: number;
  total: number;
}

/** A Worker under a Policy, as its page lists them. */
export interface WorkerUnder {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  /** Whether their Account is Archived, so plays no part in their Effective Policy. */
  accountArchived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
  /** Their last day employed, if one is set: their Entitlements run to it. */
  leavingDate: string | null;
}

/** An Account a Policy may be added for, from the Copy. */
export interface PolicyAccount {
  id: string;
  name: string;
  archived: boolean;
}

/** What Time's Policies pages read and write of its Types and Policies. */
export interface PoliciesData {
  /**
   * Every Type, Archived ones included, Leave before Absence, then by name
   * ignoring case.
   */
  listTypes(): Promise<Type[]>;
  /** The Default Policy, which always exists. */
  defaultPolicy(): Promise<Policy>;
  /**
   * Every Policy in use, the Default among them: what a Worker's Effective
   * Policy is resolved from, on every read.
   */
  policiesInUse(): Promise<Policy[]>;
  /**
   * The Policy in use at a layer: `country`'s, or with `accountId` that
   * Account's in it. None for a layer with no Policy, or a removed one.
   */
  policyAt(
    country: Country,
    accountId: string | null,
  ): Promise<Policy | undefined>;
  /**
   * The Policies in use as their list shows them: the Default, then each
   * Country Policy by its Country's name, its Account Policies after it by
   * the Account's name, each with how many Workers it's a layer of.
   */
  listPolicies(): Promise<ListedPolicy[]>;
  /**
   * Page `page` (`size` to a page) of the Workers, Archived ones aside,
   * `policy` is a layer of, by name: every one for the Default, those in its
   * Country for a Country Policy, and its Account's there for an Account
   * Policy, none while the Account is Archived. A page past the end gives
   * the last; `total` counts them all.
   */
  workersUnder(
    policy: Pick<Policy, "country" | "accountId">,
    paging?: { page?: number; size?: number },
  ): Promise<WorkersUnderPage>;
  /** Every Account Time holds a Copy of, by name, for adding a Policy. */
  listAccounts(): Promise<PolicyAccount[]>;
  /**
   * Page `page` of the Policy with `id`'s History and every Type's, as one
   * list, newest first.
   */
  policyChanges(id: string, page?: number): Promise<RecordChangesPage>;
  /**
   * Adds `country`'s Policy, or with `accountId` that Account's in it, and
   * its Country's first if there's none, by the User. A new one starts
   * empty, with its Added Change; a removed one is revived under its id,
   * with an Edited Change; one in use is given as it is.
   */
  addPolicy(
    country: Country,
    accountId: string | null,
  ): Promise<AddPolicyResult>;
  /**
   * Adds `country`'s Policy, or with `accountId` that Account's in it, as
   * `addPolicy` does, set up as `setup` says, in one transaction: its Types
   * first, so its Holidays may float into one it sets counting, then its
   * Leave year, Timesheet and Holidays, each as its own setter writes it,
   * a Change apiece, on `today`. Refused, adding nothing, for a Policy
   * already in use there, or for any part its own setter would refuse.
   */
  addPolicyWith(
    country: Country,
    accountId: string | null,
    setup: PolicySetup,
    today: string,
  ): Promise<AddPolicyWithResult>;
  /**
   * Removes the empty Policy with `id`, by the User, with an Edited Change:
   * one that sets no Type, Leave year or Holidays and, for a Country Policy, has
   * no Account Policy in use under it. Adding it again revives it.
   */
  removePolicy(id: string): Promise<RemovePolicyResult>;
  /**
   * Withdraws the Type with `typeId` in the Country Policy with `policyId`,
   * by the User, as `setPolicyType` sets one: its Workers aren't offered it
   * unless their Account Policy sets it. Only a Country Policy withdraws.
   */
  withdrawPolicyType(
    policyId: string,
    typeId: string,
  ): Promise<WithdrawPolicyTypeResult>;
  /**
   * Adds a Type with a new id, by the User, with its Added Change. It's
   * offered by no Policy until one sets it. Refused if another Type,
   * Archived or not, has its name, ignoring case: the unique index decides,
   * so of two added at once, the second is refused.
   */
  addType(input: { name: string; family: Family }): Promise<AddTypeResult>;
  /**
   * Renames the Type with `id`, by the User, with an Edited Change of its
   * name. The same name writes nothing. Refused, as adding is, for a name
   * another Type has. Its Family never changes.
   */
  renameType(id: string, name: string): Promise<RenameTypeResult>;
  /**
   * Archives or restores the Type with `id`, as `archived` says, by the
   * User, with its Archived or Restored Change. Policies keep what they say
   * of it, for when it's restored. One already as asked writes nothing.
   * Archiving is refused while a Policy in use floats its Holidays into it.
   */
  setTypeArchived(id: string, archived: boolean): Promise<ArchiveTypeResult>;
  /**
   * Sets all of the Type with `typeId`'s settings in the Policy with
   * `policyId`, replacing any it had, by the User: one Edited Change on the
   * Policy, holding the Type's whole set keyed by its id, and the Policy a
   * version on. The settings it has already write nothing. Settings that
   * leave the unit to the layers above have their amounts in the unit
   * they come to. Refused where it would change the unit of a Policy
   * below that leaves it to them (`unitInherited`).
   */
  setPolicyType(
    policyId: string,
    typeId: string,
    settings: TypeSettings,
  ): Promise<SetPolicyTypeResult>;
  /**
   * Takes the Type with `typeId` out of the Policy with `policyId`, its row
   * deleted, by the User: one Edited Change on the Policy, the Type's field
   * becoming `null`, and the Policy a version on. A Type it doesn't list
   * writes nothing. In the Default, the Type is then offered nowhere it
   * isn't set below.
   */
  clearPolicyType(
    policyId: string,
    typeId: string,
  ): Promise<SetPolicyTypeResult>;
  /**
   * Sets when the Policy with `policyId`'s Leave year starts, or with
   * `null` leaves it to the layer above, by the User: one Edited Change on
   * the Policy, and the Policy a version on. The Default's is never unset.
   */
  setLeaveYear(
    policyId: string,
    leaveYear: LeaveYear | null,
  ): Promise<SetLeaveYearResult>;
  /**
   * Makes the Policy with `policyId`'s Holidays Fixed, Floating into a Type,
   * or with `null` leaves them to the layer above, by the User: one Edited
   * Change on the Policy, its `holidays` field, and the Policy a version on.
   * The Default may leave them unset, meaning Fixed. Floating is refused
   * into a Type the Policy's own stack doesn't offer as counting against an
   * Entitlement. The Holidays it has already write nothing.
   *
   * An edit that switches any Worker's Holidays between Fixed and Floating
   * changes their Working days, so in the same transaction (ADR 0066) it
   * takes those Workers' locks in id order and writes their Open Absence
   * up to `today` by the calendar as it was, applies the edit, then
   * Recounts their Standing Time off with days after `today` (`recount`),
   * by System with the cause `Holidays switched`, and drains the outbox
   * once it commits. Changing only the Type they float into Recounts
   * nothing.
   */
  setHolidays(
    policyId: string,
    holidays: Holidays | null,
    today: string,
  ): Promise<SetHolidaysResult>;
  /**
   * Makes the Policy with `policyId`'s Timesheet Off, Optional or Required
   * from a date, or with `null` leaves it to the layer above, by the User:
   * one Edited Change on the Policy, its `timesheet` field, and the Policy
   * a version on (ADR 0075). The Default's is never left blank. An Account
   * Policy's is refused lower than what its Country Policy comes to. The
   * Timesheet it has already writes nothing.
   */
  setTimesheet(
    policyId: string,
    timesheet: Timesheet | null,
  ): Promise<SetTimesheetResult>;
  /**
   * Sets how long the Policy with `policyId` makes each Working day of a
   * Worker with no Working pattern, in whole minutes, more than 0 and at
   * most 24h, or with `null` leaves it to the layer above, by the User: one
   * Edited Change on the Policy, its `standardDay` field, and the Policy a
   * version on. The Default's is never unset. The Standard day it has
   * already writes nothing.
   *
   * An edit that changes any Worker's Standard day takes those Workers'
   * locks in id order and writes their Open Absence up to `today` by the
   * day as it was, so days gone keep their count, applies the edit, then
   * Recounts their Standing Time off with days after `today` in the Types
   * their Effective Policy counts in hours (`countsInHours`), by System
   * with the cause `Standard day changed`, all in one transaction, and
   * drains the outbox once it commits.
   */
  setStandardDay(
    policyId: string,
    minutes: number | null,
    today: string,
  ): Promise<SetStandardDayResult>;
  /**
   * Sets what the Policy with `policyId` takes as full-time, days a week
   * and hours a week together, or with `null` leaves both to the layer
   * above, by the User: one Edited Change on the Policy, its
   * `fullTimeWeek` field, and the Policy a version on. Nothing is stored
   * of what it pro-rates, so every Allowance it reaches moves at once and
   * nothing is Recounted. The Full-time week it has already writes
   * nothing.
   */
  setFullTimeWeek(
    policyId: string,
    fullTimeWeek: FullTimeWeek | null,
  ): Promise<SetFullTimeWeekResult>;
}

/** Each route's `PoliciesData`, which the root middleware sets for the request. */
export const policiesDataContext = createContext<PoliciesData>();

/** A Type's columns, as the pages show them. */
const typeColumns = ["id", "name", "family", "archived"] as const;

/** A Type's columns, as a write gives them back and its Events carry them. */
export const writtenTypeColumns = [
  ...typeColumns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** A Type's row as a write gives it back. */
type WrittenType = Type & {
  version: number;
  updatedAt: Date;
  updatedBy: Author;
};

/** A Type as its Events carry it, whole, from its written row. */
export function typeRecordOf({
  id,
  name,
  family,
  archived,
  version,
  updatedAt,
  updatedBy,
}: WrittenType): TimeTypeRecord {
  return {
    id,
    name,
    family,
    archived,
    version,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}

/** A Type's fields its Changes hold. */
const typeChangeFields = ({
  id,
  name,
  family,
  archived,
  version,
}: WrittenType) => ({ id, name, family, archived, version });

/** The kind of Event each kind of Change to a Type is announced as. */
const typeEventKinds = {
  added: "added",
  edited: "changed",
  archived: "archived",
  restored: "restored",
} as const;

/** How a Type counts, as its `policy_types` row stores it. */
interface StoredCounting {
  counts: boolean;
  unit: Unit | null;
  allowance: string | null;
  allowanceMinutes: number | null;
  carryOverCap: string | null;
  carryOverCapMinutes: number | null;
  carryOverExpiryMonths: number | null;
  carryOverDeficit: boolean;
  arrivalUnit: StoredArrivalUnit | null;
  arrivalAllowance: string | null;
  arrivalAllowanceMinutes: number | null;
  arrivalAllowanceSeveral: string | null;
  arrivalAllowanceSeveralMinutes: number | null;
  windowOpensWeeks: number | null;
  windowCloses: number | null;
  windowClosesUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
  proRate: boolean | null;
}

/** The per-Arrival columns of a row that doesn't count per Arrival. */
const noArrival = {
  arrivalUnit: null,
  arrivalAllowance: null,
  arrivalAllowanceMinutes: null,
  arrivalAllowanceSeveral: null,
  arrivalAllowanceSeveralMinutes: null,
  windowOpensWeeks: null,
  windowCloses: null,
  windowClosesUnit: null,
  mostBlocks: null,
} as const;

/** The carry-over columns of a row that doesn't count per Leave year. */
const noCarryOverColumns = {
  carryOverCap: null,
  carryOverCapMinutes: null,
  carryOverExpiryMonths: null,
  carryOverDeficit: false,
} as const;

/** A number of days or weeks as `numeric` stores it, or `null`. */
const storedNumber = (value: number | null) =>
  value === null ? null : String(value);

/**
 * An amount in `unit` as its columns store it: whole minutes in hours,
 * else `numeric` days or weeks, the other column `null`.
 */
const storedAmount = (unit: Unit, value: number | null) =>
  unit === "hours"
    ? { days: null, minutes: value }
    : { days: storedNumber(value), minutes: null };

/**
 * A Type's settings as its `policy_types` row stores them, with its unit:
 * its own, or `null` to inherit, its amounts then in `inherited`, the unit
 * the layers above come to. A Type
 * counted per Arrival always needs approval and is backdated without limit
 * (its Window limits it), and its row says it doesn't count, so the server
 * a deploy behind reads it safely, in hours as Working days.
 */
function storedSettings(
  { approval, backdating, counting }: TypeSettings,
  inherited: DayUnit = "days",
) {
  const perArrival = counting.per === "arrival";
  const fixedBackdating: Backdating = perArrival ? "unlimited" : backdating;
  return {
    withdrawn: false,
    approval: perArrival || approval,
    backdating:
      typeof fixedBackdating === "number" ? ("days" as const) : fixedBackdating,
    backdatingDays:
      typeof fixedBackdating === "number" ? fixedBackdating : null,
    ...byCounting<StoredCounting>(counting, {
      none: ({ unit = null }) => ({
        counts: false,
        unit,
        allowance: null,
        allowanceMinutes: null,
        ...noCarryOverColumns,
        ...noArrival,
        proRate: null,
      }),
      leaveYear: ({ unit, allowance, carryOver, proRate = null }) => {
        const allowed = storedAmount(unit ?? inherited, allowance);
        const cap = storedAmount(unit ?? inherited, carryOver.cap);
        return {
          counts: true,
          unit: unit ?? null,
          allowance: allowed.days,
          allowanceMinutes: allowed.minutes,
          carryOverCap: cap.days,
          carryOverCapMinutes: cap.minutes,
          carryOverExpiryMonths: carryOver.expiryMonths,
          carryOverDeficit: carryOver.deficitCarries,
          ...noArrival,
          proRate,
        };
      },
      arrival: (setting) => {
        const allowed = storedAmount(setting.unit, setting.allowance);
        const several = storedAmount(
          setting.unit,
          setting.allowance === null ? null : setting.allowanceForSeveral,
        );
        return {
          counts: false,
          unit: setting.unit,
          allowance: null,
          allowanceMinutes: null,
          ...noCarryOverColumns,
          arrivalUnit: setting.unit === "hours" ? "days" : setting.unit,
          arrivalAllowance: allowed.days,
          arrivalAllowanceMinutes: allowed.minutes,
          arrivalAllowanceSeveral: several.days,
          arrivalAllowanceSeveralMinutes: several.minutes,
          windowOpensWeeks: setting.window.opensWeeksBefore,
          windowCloses: setting.window.closes.count,
          windowClosesUnit: setting.window.closes.unit,
          mostBlocks: setting.mostBlocks,
          proRate: null,
        };
      },
    }),
  };
}

/** A `policy_types` row that withdraws its Type. */
const withdrawnRow = {
  withdrawn: true,
  approval: null,
  backdating: null,
  backdatingDays: null,
  counts: null,
  unit: null,
  allowance: null,
  allowanceMinutes: null,
  ...noCarryOverColumns,
  ...noArrival,
  proRate: null,
};

/** A stored `numeric` as a number, or `null`. */
const numberOf = (value: string | null) =>
  value === null ? null : Number(value);

/**
 * The Types that protect a Type's days in `entry` (ADR 0085): none unless
 * it counts per Leave year.
 */
const protectorsIn = (entry: PolicyEntry): readonly Protector[] =>
  entry === "withdrawn"
    ? []
    : byCounting(entry.counting, {
        none: () => [],
        leaveYear: ({ carryOver }) => carryOver.protectedBy,
        arrival: () => [],
      });

/**
 * What a Policy's Change holds of a Type it touched: `withdrawn`, the whole
 * set as `policy_types` keeps it, with its protecting Types as
 * `protectedBy` where it has any, or `null` when it sets nothing.
 */
function changeValueOf(
  entry: PolicyEntry | undefined,
  inherited: DayUnit = "days",
) {
  if (entry === undefined) return null;
  if (entry === "withdrawn") return "withdrawn";
  const {
    approval,
    backdating,
    backdatingDays,
    counts,
    unit,
    allowance,
    allowanceMinutes,
    carryOverCap,
    carryOverCapMinutes,
    carryOverExpiryMonths,
    carryOverDeficit,
    arrivalUnit,
    arrivalAllowance,
    arrivalAllowanceMinutes,
    arrivalAllowanceSeveral,
    arrivalAllowanceSeveralMinutes,
    windowOpensWeeks,
    windowCloses,
    windowClosesUnit,
    mostBlocks,
    proRate,
  } = storedSettings(entry, inherited);
  const protectedBy = protectorsIn(entry);
  // A Type counting in days, as every one did before a unit, reads as it
  // did then, its unit only where it sets one; one in hours has its
  // amounts in minutes.
  const inHours =
    unit === "hours" || (unit === null && counts && allowance === null);
  return {
    approval,
    backdating,
    backdatingDays,
    counts,
    ...(arrivalUnit === null && unit !== null && { unit }),
    allowance: numberOf(allowance),
    ...(inHours && counts && { allowanceMinutes }),
    carryOverCap: numberOf(carryOverCap),
    ...(inHours && counts && { carryOverCapMinutes }),
    carryOverExpiryMonths,
    carryOverDeficit,
    // Only a Type counted per Arrival has these, so a Change of any other
    // reads as it did before there were any.
    ...(arrivalUnit === null
      ? {}
      : {
          arrivalUnit,
          arrivalAllowance: numberOf(arrivalAllowance),
          arrivalAllowanceForSeveral: numberOf(arrivalAllowanceSeveral),
          ...(inHours && {
            arrivalAllowanceMinutes,
            arrivalAllowanceForSeveralMinutes: arrivalAllowanceSeveralMinutes,
          }),
          windowOpensWeeks,
          windowCloses,
          windowClosesUnit,
          mostBlocks,
        }),
    // Only where it says, so a Change of one that leaves it reads as it
    // did before there was a Pro-rate setting.
    ...(proRate !== null && { proRate }),
    ...(protectedBy.length > 0 && {
      // By id, as they're read back, so the same ones write nothing.
      protectedBy: protectedBy
        .map(({ typeId, expiryMonths }) => ({ typeId, expiryMonths }))
        .sort((a, b) => (a.typeId < b.typeId ? -1 : 1)),
    }),
  };
}

/** The fields every Policy Change compares, beside the Types it touched. */
const policyChangeFields = ({
  id,
  version,
  country,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  holidays,
  holidaysTypeId,
  timesheet,
  timesheetFrom,
  standardDayMinutes,
  fullTimeWeekDays,
  fullTimeWeekMinutes,
  removed,
}: PolicyRow) => ({
  id,
  version,
  country,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  holidays: holidaysOf({ holidays, holidaysTypeId }),
  timesheet: timesheetOf({ timesheet, timesheetFrom }),
  standardDay: standardDayMinutes,
  // Only where it's set, so a Change that leaves it reads as it did before.
  ...(fullTimeWeekDays !== null && {
    fullTimeWeek: { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes },
  }),
  removed,
});

/**
 * Time's Types and Policies, read and written as `author`, whom writes
 * record as their Author. Each write to a Type adds its Event to the
 * outbox in its own transaction, and drains the outbox to `publisher` once
 * it commits (ADR 0044): an Event it can't publish stays for the next drain
 * or `TimeOutboxSweep`. Policies are never announced.
 */
export function createPoliciesData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): PoliciesData {
  const updatedBy = {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };

  /** The Policy with `id` as its page shows it, read in `trx`. */
  async function readPolicy(trx: Kysely<DB>, id: string): Promise<Policy> {
    const row = await trx
      .selectFrom("policies")
      .select(policyColumns)
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const types = await trx
      .selectFrom("policyTypes")
      .selectAll()
      .where("policyId", "=", id)
      .execute();
    const protectors = await trx
      .selectFrom("policyTypeProtectors")
      .selectAll()
      .where("policyId", "=", id)
      .execute();
    return policyOf(row, types, protectors);
  }

  /**
   * The Policy with `id`'s row, locked until `trx` ends, or none if there's
   * no such Policy in use: a removed one is written to only by adding it
   * again.
   */
  const lockedPolicy = (trx: Transaction<DB>, id: string) =>
    ulid.test(id)
      ? trx
          .selectFrom("policies")
          .select(policyColumns)
          .where("id", "=", id)
          .where("removed", "=", false)
          .forUpdate()
          .executeTakeFirst()
      : Promise.resolve(undefined);

  /** What the Policy with `policyId` says of the Type with `typeId`, in `trx`. */
  const entryIn = async (
    trx: Transaction<DB>,
    policyId: string,
    typeId: string,
  ) => {
    const row = await trx
      .selectFrom("policyTypes")
      .selectAll()
      .where("policyId", "=", policyId)
      .where("typeId", "=", typeId)
      .executeTakeFirst();
    if (!row) return undefined;
    const protectors = await trx
      .selectFrom("policyTypeProtectors")
      .selectAll()
      .where("policyId", "=", policyId)
      .where("typeId", "=", typeId)
      .execute();
    return entryOf(row, protectors);
  };

  /**
   * Bumps `current`'s version, by the User, and records one Edited Change
   * of it, from `before` to `after`, beside its own fields.
   */
  async function recordPolicyEdit(
    trx: Transaction<DB>,
    current: PolicyRow,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    set: {
      leaveYearMonth?: number | null;
      leaveYearDay?: number | null;
      holidays?: HolidaysKind | null;
      holidaysTypeId?: string | null;
      timesheet?: TimesheetState | null;
      timesheetFrom?: string | null;
      standardDayMinutes?: number | null;
      fullTimeWeekDays?: number | null;
      fullTimeWeekMinutes?: number | null;
      removed?: boolean;
    } = {},
  ) {
    const row = await trx
      .updateTable("policies")
      .set({ ...set, ...updatedBy })
      .where("id", "=", current.id)
      .returning(policyColumns)
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: "policy",
      kind: "edited",
      by: author,
      before: { ...policyChangeFields(current), ...before },
      after: { ...policyChangeFields(row), ...after },
    });
  }

  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if another
   * Type has `name`, ignoring case.
   */
  async function refusingTakenName<T>(
    name: string,
    write: () => Promise<T>,
  ): Promise<T | NameTaken> {
    try {
      return await write();
    } catch (error) {
      if (!violates(error, "types_name_key")) throw error;
      const holder = await db
        .selectFrom("types")
        .select(["name", "archived"])
        .where(sql`lower(name)`, "=", sql`lower(${name})`)
        .executeTakeFirstOrThrow();
      return { ok: false, failure: "nameTaken", holder };
    }
  }

  /** The Type with `id`'s row, locked until `trx` ends, with its version. */
  const lockedType = (trx: Transaction<DB>, id: string) =>
    trx
      .selectFrom("types")
      .select(writtenTypeColumns)
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();

  /**
   * Runs `write` in one transaction, in which its `record` adds a Type's
   * Change to the History and its Event to the outbox, carrying the whole
   * Type and the Change's `before` (ADR 0044); then, if it recorded one,
   * drains the outbox to `publisher` once it commits (`drainAfterWrite`,
   * which never throws). A write that changes nothing, or is refused,
   * records nothing, and one that rolls back takes its Event with it.
   */
  async function announcingType<R>(
    write: (
      trx: Transaction<DB>,
      record: (
        kind: keyof typeof typeEventKinds,
        before: WrittenType | null,
        after: WrittenType,
      ) => Promise<void>,
    ) => Promise<R>,
  ): Promise<R> {
    let announced = false;
    const result = await db.transaction().execute((trx) =>
      write(trx, async (kind, before, after) => {
        const changed = await addChange(trx, {
          record: "type",
          kind,
          by: author,
          before: before && typeChangeFields(before),
          after: typeChangeFields(after),
        });
        await addToOutbox(trx, {
          source: timeSource,
          detailType: timeTypeDetailTypes[typeEventKinds[kind]],
          detail: {
            id: newId(),
            by: author,
            type: typeRecordOf(after),
            ...(changed && { before: changed }),
          },
        } satisfies TimeTypeEvent);
        announced = true;
      }),
    );
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  }

  /**
   * The id of the Policy at `country`'s layer, or `accountId`'s in it, in
   * use: as it is, revived from removed by the User with an Edited Change,
   * or added, empty, with its Added Change. Locked until `trx` ends.
   */
  async function policyInUse(
    trx: Transaction<DB>,
    country: Country,
    accountId: string | null,
  ): Promise<string> {
    const current = await trx
      .selectFrom("policies")
      .select(policyColumns)
      .where("country", "=", country)
      .where("accountId", accountId === null ? "is" : "=", accountId)
      .forUpdate()
      .executeTakeFirst();
    if (current) {
      if (current.removed) {
        await recordPolicyEdit(trx, current, {}, {}, { removed: false });
      }
      return current.id;
    }
    const row = await trx
      .insertInto("policies")
      .values({
        id: newId(),
        country,
        accountId,
        createdBy: author,
        updatedBy: author,
      })
      .returning(policyColumns)
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: "policy",
      kind: "added",
      by: author,
      before: null,
      after: policyChangeFields(row),
    });
    return row.id;
  }

  /**
   * Sets what the Policy with `policyId` says of the Type with `typeId` to
   * `entry`, its settings or `withdrawn`, by the User, as `setPolicyType`
   * says. Only a Country Policy withdraws.
   */
  function writeEntry(
    policyId: string,
    typeId: string,
    entry: PolicyEntry,
  ): Promise<WithdrawPolicyTypeResult> {
    return db
      .transaction()
      .execute((trx) => writeEntryIn(trx, policyId, typeId, entry));
  }

  /** Whether `accountId` is an Account Time holds a Copy of, or none is named. */
  async function accountKnown(accountId: string | null) {
    if (accountId === null) return true;
    if (!ulid.test(accountId)) return false;
    const account = await db
      .selectFrom("accountCopies")
      .select("id")
      .where("id", "=", accountId)
      .executeTakeFirst();
    return account !== undefined;
  }

  /** What `writeEntry` writes, in `trx`. */
  async function writeEntryIn(
    trx: Transaction<DB>,
    policyId: string,
    typeId: string,
    entry: PolicyEntry,
  ): Promise<WithdrawPolicyTypeResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (
      entry === "withdrawn" &&
      (current.country === null || current.accountId !== null)
    ) {
      return { ok: false, failure: "notCountryPolicy" };
    }
    // Share-locked, so an Archive waits for this write, and this for
    // an Archive.
    const type = ulid.test(typeId)
      ? await trx
          .selectFrom("types")
          .select("archived")
          .where("id", "=", typeId)
          .forShare()
          .executeTakeFirst()
      : undefined;
    if (!type) return { ok: false, failure: "typeNotFound" };
    if (type.archived) return { ok: false, failure: "typeArchived" };
    const protectors = entry === "withdrawn" ? [] : protectorsIn(entry);
    if (!(await allTypes(trx, protectors))) {
      return { ok: false, failure: "typeNotFound" };
    }
    const before = await readPoliciesInUse(trx);
    const inherited = unitAbove(before, current, typeId);
    const was = changeValueOf(await entryIn(trx, policyId, typeId), inherited);
    const now = changeValueOf(entry, inherited);
    if (JSON.stringify(was) !== JSON.stringify(now)) {
      const refusal = await entryRefusal(trx, before, current, typeId, entry);
      if (refusal) return refusal;
      const stored =
        entry === "withdrawn" ? withdrawnRow : storedSettings(entry, inherited);
      await trx
        .insertInto("policyTypes")
        .values({ policyId, typeId, ...stored })
        .onConflict((oc) =>
          oc.columns(["policyId", "typeId"]).doUpdateSet(stored),
        )
        .execute();
      await trx
        .deleteFrom("policyTypeProtectors")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      if (protectors.length > 0) {
        await trx
          .insertInto("policyTypeProtectors")
          .values(
            protectors.map(({ typeId: protectorTypeId, expiryMonths }) => ({
              policyId,
              typeId,
              protectorTypeId,
              expiryMonths,
            })),
          )
          .execute();
      }
      await recordPolicyEdit(
        trx,
        current,
        { [typeId]: was },
        { [typeId]: now },
      );
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /** What `setLeaveYear` writes, in `trx`. */
  async function setLeaveYearIn(
    trx: Transaction<DB>,
    policyId: string,
    leaveYear: LeaveYear | null,
  ): Promise<SetLeaveYearResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (leaveYear === null && current.country === null) {
      return { ok: false, failure: "leaveYearRequired" };
    }
    const set = {
      leaveYearMonth: leaveYear?.month ?? null,
      leaveYearDay: leaveYear?.day ?? null,
    };
    if (
      set.leaveYearMonth !== current.leaveYearMonth ||
      set.leaveYearDay !== current.leaveYearDay
    ) {
      await recordPolicyEdit(trx, current, {}, {}, set);
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /**
   * What `setHolidays` writes, in `trx`, and how many Workers' Time off it
   * Recounted, so the outbox is drained once it commits.
   */
  async function setHolidaysIn(
    trx: Transaction<DB>,
    policyId: string,
    holidays: Holidays | null,
    today: string,
  ): Promise<[SetHolidaysResult, number]> {
    let recounted = 0;
    const current = await lockedPolicy(trx, policyId);
    if (!current) return [{ ok: false, failure: "notFound" }, 0];
    if (holidays?.kind === "floating") {
      const refused = await floatingRefusal(trx, current, holidays.typeId);
      if (refused) return [{ ok: false, failure: refused }, 0];
    }
    const set = {
      holidays: holidays?.kind ?? null,
      holidaysTypeId: holidays?.kind === "floating" ? holidays.typeId : null,
    };
    if (
      set.holidays !== current.holidays ||
      set.holidaysTypeId !== current.holidaysTypeId
    ) {
      const switched = await workersSwitched(trx, current, set);
      await beforeCalendarChange(trx, switched, today);
      await recordPolicyEdit(trx, current, {}, {}, set);
      recounted = await recount(
        trx,
        switched,
        today,
        systemCauses.holidaysSwitched,
      );
    }
    return [{ ok: true, value: await readPolicy(trx, policyId) }, recounted];
  }

  /** What `setTimesheet` writes, in `trx`. */
  async function setTimesheetIn(
    trx: Transaction<DB>,
    policyId: string,
    timesheet: Timesheet | null,
  ): Promise<SetTimesheetResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (timesheet === null && current.country === null) {
      return { ok: false, failure: "timesheetRequired" };
    }
    if (timesheet !== null && current.accountId !== null) {
      const above = stackOf(
        await readPoliciesInUse(trx, current.country as Country),
        { country: current.country!, accountId: null },
      );
      if (timesheetLower(timesheet, resolveTimesheet(above).timesheet)) {
        return { ok: false, failure: "belowCountry" };
      }
    }
    const set = {
      timesheet: timesheet?.state ?? null,
      timesheetFrom: timesheet?.state === "required" ? timesheet.from : null,
    };
    if (
      set.timesheet !== current.timesheet ||
      set.timesheetFrom !== current.timesheetFrom
    ) {
      await recordPolicyEdit(trx, current, {}, {}, set);
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /**
   * What `setStandardDay` writes, in `trx`, and how many Workers' Time off
   * it Recounted, so the outbox is drained once it commits.
   */
  async function setStandardDayIn(
    trx: Transaction<DB>,
    policyId: string,
    minutes: number | null,
    today: string,
  ): Promise<[SetStandardDayResult, number]> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return [{ ok: false, failure: "notFound" }, 0];
    if (minutes === null && current.country === null) {
      return [{ ok: false, failure: "standardDayRequired" }, 0];
    }
    if (minutes !== null && !isStandardDay(minutes)) {
      return [{ ok: false, failure: "standardDayOutOfRange" }, 0];
    }
    if (minutes === current.standardDayMinutes) {
      return [{ ok: true, value: await readPolicy(trx, policyId) }, 0];
    }
    const changed = await workersWhoseStandardDayChanges(trx, current, minutes);
    await beforeCalendarChange(
      trx,
      changed.map(({ id }) => id),
      today,
    );
    await recordPolicyEdit(
      trx,
      current,
      {},
      {},
      { standardDayMinutes: minutes },
    );
    let recounted = 0;
    for (const { id, typeIds } of changed) {
      if (typeIds.length === 0) continue;
      recounted += await recount(
        trx,
        [id],
        today,
        systemCauses.standardDayChanged,
        typeIds,
      );
    }
    return [{ ok: true, value: await readPolicy(trx, policyId) }, recounted];
  }

  /** Whether each of `protectors` is a Type, Archived or not, read in `trx`. */
  async function allTypes(
    trx: Transaction<DB>,
    protectors: readonly Protector[],
  ) {
    const ids = protectors.map(({ typeId }) => typeId);
    if (ids.length === 0) return true;
    if (!ids.every((id) => ulid.test(id))) return false;
    const found = await trx
      .selectFrom("types")
      .select("id")
      .where("id", "in", ids)
      .execute();
    return found.length === new Set(ids).size;
  }

  /**
   * Why `policy`'s Holidays can't float into the Type with `typeId`, read
   * in `trx`: there's no such Type, it's Archived, or it doesn't count
   * against an Entitlement in `policy`'s own stack (`ownStack`). Nothing
   * when they can. The Type is locked, so an Archive, or a write that
   * would stop it counting, waits for this write.
   */
  async function floatingRefusal(
    trx: Transaction<DB>,
    policy: PolicyRow,
    typeId: string,
  ) {
    const type = ulid.test(typeId)
      ? await trx
          .selectFrom("types")
          .select("archived")
          .where("id", "=", typeId)
          .forUpdate()
          .executeTakeFirst()
      : undefined;
    if (!type) return "typeNotFound" as const;
    if (type.archived) return "typeArchived" as const;
    const policies = await readPoliciesInUse(trx, countryOf(policy));
    return countsPerLeaveYearIn(ownStack(policies, policy), typeId)
      ? undefined
      : ("typeNotCounting" as const);
  }

  /**
   * The refusal naming `floating`, Policies in use whose Holidays float
   * into a Type, or nothing when there are none, their Accounts' names read
   * in `trx`.
   */
  async function floatIntoRefusal(
    trx: Transaction<DB>,
    floating: Pick<Policy, "country" | "accountId">[],
  ): Promise<HolidaysFloatInto | undefined> {
    if (floating.length === 0) return undefined;
    return {
      ok: false,
      failure: "holidaysFloatInto",
      policies: await policyNames(trx, floating),
    };
  }

  /**
   * The names of `policies`, the Default first, then by Country and
   * Account, their Accounts' names read in `trx`.
   */
  async function policyNames(
    trx: Transaction<DB>,
    floating: Pick<Policy, "country" | "accountId">[],
  ) {
    const accountIds = floating.flatMap(({ accountId }) =>
      accountId === null ? [] : [accountId],
    );
    const accounts = new Map(
      accountIds.length === 0
        ? []
        : (
            await trx
              .selectFrom("accountCopies")
              .select(["id", "name"])
              .where("id", "in", accountIds)
              .execute()
          ).map(({ id, name }) => [id, name]),
    );
    const accountOf = ({ accountId }: { accountId: string | null }) =>
      accountId === null ? null : (accounts.get(accountId) ?? null);
    const sorted = [...floating].sort(
      (a, b) =>
        Number(a.country !== null) - Number(b.country !== null) ||
        (a.country !== null && b.country !== null
          ? byCountryName(a.country, b.country)
          : 0) ||
        Number(a.accountId !== null) - Number(b.accountId !== null) ||
        (accountOf(a) ?? "").localeCompare(accountOf(b) ?? ""),
    );
    return sorted.map((policy) => policyName(policy, accountOf(policy)));
  }

  /**
   * Why writing `entry`, or nothing to clear it, for the Type with
   * `typeId` in `policy` is refused, given the Policies in use `before`,
   * read in `trx`: the Policies whose Holidays float into it where it would
   * stop counting against an Entitlement in their own stacks, where it
   * counted before; else the Policies below that leave its unit to the
   * layers above, whose unit it would change. Nothing when it's neither.
   */
  async function entryRefusal(
    trx: Transaction<DB>,
    before: readonly Policy[],
    policy: Pick<Policy, "id">,
    typeId: string,
    entry: PolicyEntry | undefined,
  ): Promise<HolidaysFloatInto | UnitInherited | undefined> {
    const after = before.map((other) =>
      other.id === policy.id
        ? {
            ...other,
            entries: Object.fromEntries([
              ...Object.entries(other.entries).filter(([id]) => id !== typeId),
              ...(entry === undefined ? [] : [[typeId, entry] as const]),
            ]),
          }
        : other,
    );
    const floating = await floatIntoRefusal(
      trx,
      before.filter(
        (other) =>
          floatsInto(other, typeId) &&
          countsPerLeaveYearIn(ownStack(before, other), typeId) &&
          !countsPerLeaveYearIn(ownStack(after, other), typeId),
      ),
    );
    if (floating) return floating;
    const inheriting = before.filter(
      (other) =>
        other.id !== policy.id &&
        inheritsAmountsUnit(other.entries[typeId]) &&
        unitAbove(before, other, typeId) !== unitAbove(after, other, typeId),
    );
    return inheriting.length === 0
      ? undefined
      : {
          ok: false,
          failure: "unitInherited",
          policies: await policyNames(trx, inheriting),
        };
  }

  const typeOf = ({ id, name, family, archived }: Type): Type => ({
    id,
    name,
    family,
    archived,
  });

  return {
    async listTypes() {
      return db
        .selectFrom("types")
        .select(typeColumns)
        .orderBy(sql`family = 'absence'`)
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async defaultPolicy() {
      const { id } = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "is", null)
        .executeTakeFirstOrThrow();
      return readPolicy(db, id);
    },

    policiesInUse() {
      return readPoliciesInUse(db);
    },

    async policyAt(country, accountId) {
      const row = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "=", country)
        .where("accountId", accountId === null ? "is" : "=", accountId)
        .where("removed", "=", false)
        .executeTakeFirst();
      return row && readPolicy(db, row.id);
    },

    async listPolicies() {
      const rows = await db
        .selectFrom("policies")
        .leftJoin("accountCopies", "accountCopies.id", "policies.accountId")
        .select((eb) => [
          "policies.id",
          "policies.country",
          "policies.accountId",
          "accountCopies.name as accountName",
          eb.fn
            .coalesce("accountCopies.archived", eb.val(false))
            .as("accountArchived"),
          eb
            .selectFrom("workerCopies")
            .select((count) => count.fn.countAll<string>().as("count"))
            .where("workerCopies.archived", "=", false)
            .where((worker) =>
              worker.or([
                worker("policies.country", "is", null),
                worker.and([
                  worker(
                    "workerCopies.country",
                    "=",
                    worker.ref("policies.country"),
                  ),
                  worker.or([
                    worker("policies.accountId", "is", null),
                    worker.and([
                      worker(
                        "workerCopies.accountId",
                        "=",
                        worker.ref("policies.accountId"),
                      ),
                      worker("accountCopies.archived", "=", false),
                    ]),
                  ]),
                ]),
              ]),
            )
            .as("workers"),
        ])
        .where("policies.removed", "=", false)
        .execute();
      const listed = rows.map((row) => ({
        ...row,
        country: row.country as Country | null,
        accountArchived: Boolean(row.accountArchived),
        workers: Number(row.workers),
      }));
      const byName = (a: ListedPolicy, b: ListedPolicy) =>
        (a.accountName ?? "").localeCompare(b.accountName ?? "") ||
        a.id.localeCompare(b.id);
      const countries = listed
        .filter((policy) => policy.country !== null && !policy.accountId)
        .sort((a, b) => byCountryName(a.country!, b.country!));
      return [
        ...listed.filter((policy) => policy.country === null),
        ...countries.flatMap((country) => [
          country,
          ...listed
            .filter(
              (policy) =>
                policy.country === country.country && policy.accountId,
            )
            .sort(byName),
        ]),
      ];
    },

    async workersUnder(
      { country, accountId },
      { page = 1, size = pageSize } = {},
    ) {
      let found = db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .where("workerCopies.archived", "=", false);
      if (country !== null) {
        found = found.where("workerCopies.country", "=", country);
      }
      if (accountId !== null) {
        found = found
          .where("workerCopies.accountId", "=", accountId)
          .where("accountCopies.archived", "=", false);
      }
      const { count } = await found
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const workers = await found
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.leavingDate",
          "accountCopies.name as accountName",
          eb.fn
            .coalesce("accountCopies.archived", eb.val(false))
            .as("accountArchived"),
        ])
        .orderBy(sql`lower(worker_copies.name)`)
        .orderBy("workerCopies.id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages, total };
    },

    async listAccounts() {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async policyChanges(id, page = 1) {
      const types = await db.selectFrom("types").select("id").execute();
      return readHistory(db, {
        records: [
          { record: "policy", id },
          ...types.map((type) => ({ record: "type", id: type.id })),
        ],
        page,
      });
    },

    async addPolicy(country, accountId) {
      if (!(await accountKnown(accountId))) {
        return { ok: false, failure: "accountNotFound" };
      }
      return db.transaction().execute(async (trx): Promise<AddPolicyResult> => {
        // An Account Policy sits under its Country's, added if need be.
        const countryId = await policyInUse(trx, country, null);
        const id =
          accountId === null
            ? countryId
            : await policyInUse(trx, country, accountId);
        return { ok: true, value: await readPolicy(trx, id) };
      });
    },

    async addPolicyWith(country, accountId, setup, today) {
      if (!(await accountKnown(accountId))) {
        return { ok: false, failure: "accountNotFound" };
      }
      let recounted = 0;
      try {
        const added = await db
          .transaction()
          .execute(async (trx): Promise<AddPolicyWithResult> => {
            const inUse = await trx
              .selectFrom("policies")
              .select("id")
              .where("country", "=", country)
              .where("accountId", accountId === null ? "is" : "=", accountId)
              .where("removed", "=", false)
              .executeTakeFirst();
            if (inUse) return { ok: false, failure: "inUse" };
            const countryId = await policyInUse(trx, country, null);
            const id =
              accountId === null
                ? countryId
                : await policyInUse(trx, country, accountId);
            const refuse = (part: SetupPart, refusal: SetupRefusal) => {
              throw new SetupRefused({
                ok: false,
                failure: "refused",
                part,
                refusal,
              });
            };
            for (const [typeId, entry] of Object.entries(setup.entries)) {
              const set = await writeEntryIn(trx, id, typeId, entry);
              if (!set.ok) refuse(typeId, set);
            }
            if (setup.leaveYear) {
              const set = await setLeaveYearIn(trx, id, setup.leaveYear);
              if (!set.ok) refuse("leaveYear", set);
            }
            if (setup.timesheet) {
              const set = await setTimesheetIn(trx, id, setup.timesheet);
              if (!set.ok) refuse("timesheet", set);
            }
            if (setup.holidays) {
              const [set, workers] = await setHolidaysIn(
                trx,
                id,
                setup.holidays,
                today,
              );
              if (!set.ok) refuse("holidays", set);
              recounted = workers;
            }
            return { ok: true, value: await readPolicy(trx, id) };
          });
        if (recounted > 0) await drainAfterWrite(db, publisher);
        return added;
      } catch (error) {
        if (error instanceof SetupRefused) return error.result;
        throw error;
      }
    },

    removePolicy(id) {
      return db
        .transaction()
        .execute(async (trx): Promise<RemovePolicyResult> => {
          const current = await lockedPolicy(trx, id);
          if (!current) return { ok: false, failure: "notFound" };
          const setsType = await trx
            .selectFrom("policyTypes")
            .select("typeId")
            .where("policyId", "=", id)
            .executeTakeFirst();
          const accountsUnder =
            current.country !== null && current.accountId === null
              ? await trx
                  .selectFrom("policies")
                  .select("id")
                  .where("country", "=", current.country)
                  .where("accountId", "is not", null)
                  .where("removed", "=", false)
                  .executeTakeFirst()
              : undefined;
          if (
            current.country === null ||
            current.leaveYearMonth !== null ||
            current.holidays !== null ||
            current.timesheet !== null ||
            current.standardDayMinutes !== null ||
            current.fullTimeWeekDays !== null ||
            setsType ||
            accountsUnder
          ) {
            return { ok: false, failure: "notEmpty" };
          }
          await recordPolicyEdit(trx, current, {}, {}, { removed: true });
          return { ok: true, value: undefined };
        });
    },

    addType({ name, family }) {
      return refusingTakenName(name, () =>
        announcingType(async (trx, record) => {
          const row = await trx
            .insertInto("types")
            .values({
              id: newId(),
              name,
              family,
              createdBy: author,
              updatedBy: author,
            })
            .returning(writtenTypeColumns)
            .executeTakeFirstOrThrow();
          await record("added", null, row);
          return { ok: true as const, value: typeOf(row) };
        }),
      );
    },

    async renameType(id, name) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenName(name, () =>
        announcingType(async (trx, record): Promise<RenameTypeResult> => {
          const current = await lockedType(trx, id);
          if (!current) return { ok: false, failure: "notFound" };
          if (current.name === name) {
            return { ok: true, value: typeOf(current) };
          }
          const row = await trx
            .updateTable("types")
            .set({ name, ...updatedBy })
            .where("id", "=", id)
            .returning(writtenTypeColumns)
            .executeTakeFirstOrThrow();
          await record("edited", current, row);
          return { ok: true, value: typeOf(row) };
        }),
      );
    },

    async setTypeArchived(id, archived) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return announcingType(async (trx, record): Promise<ArchiveTypeResult> => {
        const current = await lockedType(trx, id);
        if (!current) return { ok: false, failure: "notFound" };
        if (current.archived === archived) {
          return { ok: true, value: typeOf(current) };
        }
        const refusal =
          archived &&
          (await floatIntoRefusal(
            trx,
            (await readPoliciesInUse(trx)).filter((policy) =>
              floatsInto(policy, id),
            ),
          ));
        if (refusal) return refusal;
        const row = await trx
          .updateTable("types")
          .set({ archived, ...updatedBy })
          .where("id", "=", id)
          .returning(writtenTypeColumns)
          .executeTakeFirstOrThrow();
        await record(archived ? "archived" : "restored", current, row);
        return { ok: true, value: typeOf(row) };
      });
    },

    setPolicyType(policyId, typeId, settings) {
      // Settings are never a withdrawal, so never refused as one.
      return writeEntry(
        policyId,
        typeId,
        settings,
      ) as Promise<SetPolicyTypeResult>;
    },

    async withdrawPolicyType(policyId, typeId) {
      return writeEntry(policyId, typeId, "withdrawn");
    },

    clearPolicyType(policyId, typeId) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetPolicyTypeResult> => {
          const current = await lockedPolicy(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" };
          if (!ulid.test(typeId)) return { ok: false, failure: "typeNotFound" };
          const was = await entryIn(trx, policyId, typeId);
          if (was !== undefined) {
            // Share-locked, as a write of it is, so this and a Policy's
            // Holidays floating into it wait for each other.
            await trx
              .selectFrom("types")
              .select("id")
              .where("id", "=", typeId)
              .forShare()
              .execute();
            const refusal = await entryRefusal(
              trx,
              await readPoliciesInUse(trx),
              current,
              typeId,
              undefined,
            );
            if (refusal) return refusal;
            await trx
              .deleteFrom("policyTypes")
              .where("policyId", "=", policyId)
              .where("typeId", "=", typeId)
              .execute();
            await recordPolicyEdit(
              trx,
              current,
              {
                [typeId]: changeValueOf(
                  was,
                  unitAbove(await readPoliciesInUse(trx), current, typeId),
                ),
              },
              { [typeId]: null },
            );
          }
          return { ok: true, value: await readPolicy(trx, policyId) };
        });
    },

    setLeaveYear(policyId, leaveYear) {
      return db
        .transaction()
        .execute((trx) => setLeaveYearIn(trx, policyId, leaveYear));
    },

    async setHolidays(policyId, holidays, today) {
      const [result, recounted] = await db
        .transaction()
        .execute((trx) => setHolidaysIn(trx, policyId, holidays, today));
      if (recounted > 0) await drainAfterWrite(db, publisher);
      return result;
    },

    setTimesheet(policyId, timesheet) {
      return db
        .transaction()
        .execute((trx) => setTimesheetIn(trx, policyId, timesheet));
    },

    async setFullTimeWeek(policyId, fullTimeWeek) {
      if (!ulid.test(policyId)) return { ok: false, failure: "notFound" };
      if (fullTimeWeek !== null && !isFullTimeWeek(fullTimeWeek)) {
        return { ok: false, failure: "fullTimeWeekOutOfRange" };
      }
      return db.transaction().execute(async (trx) => {
        const current = await lockedPolicy(trx, policyId);
        if (!current) return { ok: false, failure: "notFound" } as const;
        const set = {
          fullTimeWeekDays: fullTimeWeek?.days ?? null,
          fullTimeWeekMinutes: fullTimeWeek?.minutes ?? null,
        };
        if (
          set.fullTimeWeekDays !== current.fullTimeWeekDays ||
          set.fullTimeWeekMinutes !== current.fullTimeWeekMinutes
        ) {
          await recordPolicyEdit(trx, current, {}, {}, set);
        }
        return { ok: true, value: await readPolicy(trx, policyId) } as const;
      });
    },

    async setStandardDay(policyId, minutes, today) {
      if (!ulid.test(policyId)) return { ok: false, failure: "notFound" };
      const [result, recounted] = await db
        .transaction()
        .execute((trx) => setStandardDayIn(trx, policyId, minutes, today));
      if (recounted > 0) await drainAfterWrite(db, publisher);
      return result;
    },
  };
}

/**
 * The Workers, Archived or not, whose Standard day changes when `policy`'s
 * is made `minutes`, read in `trx` before it's applied: those under it, by
 * Country, whose Effective Policy resolves to another, each with the ids
 * of the Types it counts in hours (`countsInHours`), whose Time off to
 * come a Recount counts again.
 */
async function workersWhoseStandardDayChanges(
  trx: Transaction<DB>,
  policy: PolicyRow,
  minutes: number | null,
): Promise<{ id: string; typeIds: string[] }[]> {
  const before = await readPoliciesInUse(trx, countryOf(policy));
  const after = before.map((row) =>
    row.id === policy.id ? { ...row, standardDay: minutes } : row,
  );
  const workers = await workersUnder(trx, policy);
  return workers.flatMap((worker) => {
    const stack = stackOf(after, worker);
    if (
      resolveStandardDay(stackOf(before, worker)).minutes ===
      resolveStandardDay(stack).minutes
    ) {
      return [];
    }
    const typeIds = [
      ...new Set(stack.flatMap(({ entries }) => Object.keys(entries))),
    ].filter((typeId) => {
      const resolved = resolveType(stack, typeId);
      return resolved !== undefined && countsInHours(resolved.settings);
    });
    return [{ id: worker.id, typeIds }];
  });
}

/**
 * The Workers, Archived or not, under `policy`, by Country (every one under
 * the Default), each as a stack is resolved for them, read in `trx`.
 */
const workersUnder = (
  trx: Transaction<DB>,
  policy: PolicyRow,
): Promise<(StackWorker & { id: string })[]> =>
  trx
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      "workerCopies.country",
      "workerCopies.accountId",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .$if(policy.country !== null, (qb) =>
      qb.where("workerCopies.country", "=", policy.country as Country),
    )
    .execute();

/**
 * The ids of the Workers, Archived or not, whose Holidays switch between
 * Fixed and Floating when `policy`'s are made `set`, read in `trx` before
 * it's applied: those under it, by Country, whose Effective Policy
 * resolves differently with it (`holidaysFloatBy`).
 */
async function workersSwitched(
  trx: Transaction<DB>,
  policy: PolicyRow,
  set: Pick<PolicyRow, "holidays" | "holidaysTypeId">,
): Promise<string[]> {
  const before = await readPoliciesInUse(trx, countryOf(policy));
  const after = before.map((row) =>
    row.id === policy.id ? { ...row, holidays: holidaysOf(set) } : row,
  );
  const workers = await workersUnder(trx, policy);
  return workers
    .filter(
      (worker) =>
        holidaysFloatBy(before, worker) !== holidaysFloatBy(after, worker),
    )
    .map(({ id }) => id);
}

/** A Policy's Country, or nothing for the Default. */
const countryOf = (policy: Pick<PolicyRow, "country">) =>
  (policy.country as Country | null) ?? undefined;

/**
 * `policy`'s own stack among the Policies in use `policies`, as its page
 * shows it: the Default, its Country's, and itself.
 */
const ownStack = <L extends PolicyLayer>(
  policies: readonly L[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
) =>
  policy.country === null
    ? policies.filter(({ country }) => country === null)
    : stackOf(policies, {
        country: policy.country,
        accountId: policy.accountId,
      });

/**
 * The unit the layers above `policy` in `policies` come to for the Type
 * with `typeId`: hours, or days, where they count it in days or offer it
 * nowhere.
 */
const unitAbove = (
  policies: readonly PolicyLayer[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
  typeId: string,
): DayUnit => {
  const depth = ({ country, accountId }: typeof policy) =>
    country === null ? 0 : accountId === null ? 1 : 2;
  const above = ownStack(policies, policy).filter(
    (layer) => depth(layer) < depth(policy),
  );
  const resolved = resolveType(above, typeId);
  return resolved && countsInHours(resolved.settings) ? "hours" : "days";
};

/**
 * Whether `entry` counts per Leave year with its unit left to the layers
 * above, so has amounts in the unit they come to.
 */
const inheritsAmountsUnit = (entry: PolicyEntry | undefined) =>
  entry !== undefined &&
  entry !== "withdrawn" &&
  entry.counting.per === "leaveYear" &&
  entry.counting.unit == null;

/** Whether `policy` makes Holidays float into the Type with `typeId`. */
const floatsInto = (policy: Pick<Policy, "holidays">, typeId: string) =>
  policy.holidays?.kind === "floating" && policy.holidays.typeId === typeId;
