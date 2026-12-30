import type { Result } from "@poc/db";
import type { RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";

import type {
  CountingEffects,
  CountingWay,
  SetupEffect,
  SwitchEffect,
} from "../lib/counting-change.ts";
import type {
  LeaveYearUnit,
  Family,
  FullTimeWeek,
  Holidays,
  PolicyEntry,
  Timesheet,
  Type,
  TypeSettings,
} from "../lib/policies.ts";
import type { LayerAddress } from "../lib/effective-policy.ts";
import type { LeaversEffect } from "../lib/leavers-effect.ts";
import type { TakenEffect } from "../lib/taken-effect.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import type { Part } from "../lib/type-settings/parts.ts";
import type { Fields } from "../lib/type-settings/setting.ts";

export interface NameTaken {
  ok: false;
  failure: "nameTaken";
  holder: { name: string; archived: boolean };
}

export type AddTypeResult = Result<Type> | NameTaken;

export type RenameTypeResult = Result<Type, "notFound"> | NameTaken;

export interface HolidaysFloatInto {
  ok: false;
  failure: "holidaysFloatInto";
  policies: string[];
}

export type ArchiveTypeResult = Result<Type, "notFound"> | HolidaysFloatInto;

export type PartRefused =
  | { ok: false; failure: "changed" | "malformed" }
  | { ok: false; failure: "invalid"; errors: Partial<Record<string, string>> };

export type SetPolicyTypeResult =
  | Result<
      Policy,
      | "notFound"
      | "typeNotFound"
      | "typeArchived"
      | "schedulingRulesRefused"
      | "stepsRefused"
      | "wholeFirstYearMonthly"
      | "wholeLastYearMonthly"
    >
  | CarryOverTooSmall
  | HolidaysFloatInto
  | UnitInherited;

/**
 * A refusal of a Carry-over too small for leave taken only from the next Leave
 * year (ADR 0125): in the Policy written, or in those `policies` below, named,
 * that leave one of the two to the layers above.
 */
export interface CarryOverTooSmall {
  ok: false;
  failure: "carryOverTooSmall";
  policies: string[];
}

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

export type SetLeaveYearResult = Result<
  Policy,
  "notFound" | "leaveYearRequired"
>;

export type SetHolidaysResult = Result<
  Policy,
  "notFound" | "typeNotFound" | "typeArchived" | "typeNotCounting"
>;

export type SetTimesheetResult = Result<
  Policy,
  "notFound" | "timesheetRequired" | "belowCountry"
>;

export type SetStandardDayResult = Result<
  Policy,
  "notFound" | "standardDayRequired" | "standardDayOutOfRange"
>;

export type SetFullTimeWeekResult = Result<
  Policy,
  "notFound" | "fullTimeWeekOutOfRange"
>;

export type WithdrawPolicyTypeResult =
  SetPolicyTypeResult | { ok: false; failure: "notCountryPolicy" };

export type AddPolicyResult = Result<
  Policy,
  "accountNotFound" | "regionNotFound"
>;

export interface PolicySetup {
  leaveYear: LeaveYear | null;
  holidays: Holidays | null;
  timesheet: Timesheet | null;
  entries: Record<string, PolicyEntry>;
  inheritedUnits: Record<string, LeaveYearUnit>;
  newTypes?: readonly NewType[];
  template?: TemplateOrigin;
}

export type NewType = Omit<Type, "archived">;

export interface TemplateOrigin {
  code: string;
  version: number;
}

export interface UnitChanged {
  ok: false;
  failure: "unitChanged";
  unit: LeaveYearUnit;
}

export type SetupPart = "leaveYear" | "holidays" | "timesheet" | (string & {});

export type SetupRefusal = Exclude<
  | WithdrawPolicyTypeResult
  | SetLeaveYearResult
  | SetHolidaysResult
  | SetTimesheetResult
  | UnitChanged,
  { ok: true }
>;

export type AddPolicyWithResult =
  | Result<Policy, "accountNotFound" | "regionNotFound" | "inUse">
  | { ok: false; failure: "refused"; part: SetupPart; refusal: SetupRefusal };

export type RemovePolicyResult = Result<undefined, "notFound" | "notEmpty">;

export type DealWithTemplateResult = Result<
  Policy,
  "notFound" | "noSuchVersion"
>;

export interface Policy {
  id: string;
  version: number;
  country: Country | null;
  /** Its Region there, by its ISO 3166-2 code, or `null` for all of it. */
  region: string | null;
  accountId: string | null;
  leaveYear: LeaveYear | null;
  entries: Record<string, PolicyEntry>;
  holidays: Holidays | null;
  timesheet: Timesheet | null;
  /**
   * How long it makes each Working day of a Worker with no Working
   * pattern, in minutes, or `null` to leave it to the layer above. The
   * Default always has one.
   */
  standardDay: number | null;
  fullTimeWeek: FullTimeWeek | null;
  template: TemplateOrigin | null;
  templateDealtWith: number | null;
}

export interface ListedPolicy {
  id: string;
  country: Country | null;
  /** Its Region there, by its ISO 3166-2 code, or `null` for all of it. */
  region: string | null;
  accountId: string | null;
  accountName: string | null;
  accountArchived: boolean;
  workers: number;
  types: Pick<Type, "id" | "name">[];
  newerTemplate: boolean;
  empty: boolean;
}

export interface WorkersUnderPage {
  workers: WorkerUnder[];
  page: number;
  pages: number;
  total: number;
}

export interface WorkerUnder {
  id: string;
  name: string;
  country: Country;
  /** Their Region, by its ISO 3166-2 code, or `null` for none. */
  region: string | null;
  accountId: string | null;
  accountName: string | null;
  accountArchived: boolean;
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
}

export interface PolicyAccount {
  id: string;
  name: string;
  archived: boolean;
}

export interface PoliciesData {
  listTypes(): Promise<Type[]>;
  defaultPolicy(): Promise<Policy>;
  policiesInUse(): Promise<Policy[]>;
  policyAt(layer: LayerAddress<Country>): Promise<Policy | undefined>;
  listPolicies(): Promise<ListedPolicy[]>;
  workersUnder(
    policy: LayerAddress<Country | null>,
    paging?: { page?: number; size?: number },
  ): Promise<WorkersUnderPage>;
  workersWithoutRegion(paging?: {
    page?: number;
    size?: number;
  }): Promise<WorkersUnderPage>;
  countingEffects(
    layer: LayerAddress<Country | null>,
    change: CountingWay & { typeId: string },
    today: string,
  ): Promise<CountingEffects>;
  switchEffect(
    layer: LayerAddress<Country | null>,
    change: { typeId: string; entry: PolicyEntry | undefined },
    today: string,
  ): Promise<SwitchEffect | undefined>;
  setupEffect(
    layer: LayerAddress<Country>,
    setup: PolicySetup,
    today: string,
  ): Promise<SetupEffect | undefined>;
  /**
   * Whose Entitlement the change would change by giving leavers the whole last
   * Leave year, or no longer: nothing for nobody. It writes nothing.
   */
  leaversEffect(
    layer: LayerAddress<Country | null>,
    change: { typeId: string; entry: PolicyEntry | undefined },
    today: string,
  ): Promise<LeaversEffect | undefined>;
  /** The same of each Type of a whole Policy, those it does so for. */
  setupLeaversEffects(
    layer: LayerAddress<Country>,
    setup: PolicySetup,
    today: string,
  ): Promise<LeaversEffect[]>;
  /**
   * Whose Balance the change would change by when the leave can be taken (ADR
   * 0125): nothing for nobody. It writes nothing.
   */
  takenEffect(
    layer: LayerAddress<Country | null>,
    change: { typeId: string; entry: PolicyEntry | undefined },
    today: string,
  ): Promise<TakenEffect | undefined>;
  /** The same of each Type of a whole Policy, those it does so for. */
  setupTakenEffects(
    layer: LayerAddress<Country>,
    setup: PolicySetup,
    today: string,
  ): Promise<TakenEffect[]>;
  leaveYearsMoving(
    layer: LayerAddress<Country | null>,
    leaveYear: LeaveYear,
    today: string,
  ): Promise<number>;
  listAccounts(): Promise<PolicyAccount[]>;
  policyChanges(id: string, page?: number): Promise<RecordChangesPage>;
  addPolicy(layer: LayerAddress<Country>): Promise<AddPolicyResult>;
  addPolicyWith(
    layer: LayerAddress<Country>,
    setup: PolicySetup,
    today: string,
  ): Promise<AddPolicyWithResult>;
  removePolicy(id: string): Promise<RemovePolicyResult>;
  dealWithTemplate(
    id: string,
    version: number,
  ): Promise<DealWithTemplateResult>;
  withdrawPolicyType(
    policyId: string,
    typeId: string,
    today: string,
  ): Promise<WithdrawPolicyTypeResult>;
  addType(input: { name: string; family: Family }): Promise<AddTypeResult>;
  renameType(id: string, name: string): Promise<RenameTypeResult>;
  setTypeArchived(
    id: string,
    archived: boolean,
    today: string,
  ): Promise<ArchiveTypeResult>;
  setPolicyType(
    policyId: string,
    typeId: string,
    settings: TypeSettings,
    today: string,
    inheritedUnit?: LeaveYearUnit,
  ): Promise<SetPolicyTypeResult | { ok: false; failure: "changed" }>;
  setPolicyTypePart(
    policyId: string,
    typeId: string,
    part: Part,
    sent: Fields,
    today: string,
  ): Promise<SetPolicyTypeResult | PartRefused>;
  clearPolicyType(
    policyId: string,
    typeId: string,
    today: string,
  ): Promise<SetPolicyTypeResult>;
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
