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
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import type { Part } from "../lib/type-settings/parts.ts";
import type { Fields } from "../lib/type-settings/setting.ts";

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

/** Why a part of a Type's settings isn't put into those that stand. */
export type PartRefused =
  | { ok: false; failure: "changed" | "malformed" }
  | { ok: false; failure: "invalid"; errors: Partial<Record<string, string>> };

/**
 * What setting or clearing a Type in a Policy did: gave the Policy as it is
 * now, or refused it because there's no such Policy (`notFound`), no such
 * Type (`typeNotFound`), the Type is Archived (`typeArchived`), which no
 * Policy newly sets, or it would stop counting in the own stack of a
 * Policy in use whose Holidays float into it (`holidaysFloatInto`), named,
 * or change the unit of a Policy below that inherits it
 * (`unitInherited`), named, or its Scheduling rules hold a second Limit
 * of a kind or a malformed length (`schedulingRulesRefused`), or its
 * Steps aren't each more than the one before (`stepsRefused`, as
 * `stepsProblem` says), or it gives
 * joiners the whole first Leave year while it's earned monthly
 * (`wholeFirstYearMonthly`). Where it comes into or out of calendar days, or
 * counts others of them, its Time off is counted again (`countingAgain`).
 */
export type SetPolicyTypeResult =
  | Result<
      Policy,
      | "notFound"
      | "typeNotFound"
      | "typeArchived"
      | "schedulingRulesRefused"
      | "stepsRefused"
      | "wholeFirstYearMonthly"
    >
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
 * because only a Country's or a Region's Policy withdraws a Type (`notCountryPolicy`).
 */
export type WithdrawPolicyTypeResult =
  SetPolicyTypeResult | { ok: false; failure: "notCountryPolicy" };

/**
 * What adding a Policy did: gave it, new, revived or already there, or
 * refused it for an Account Time holds no Copy of (`accountNotFound`), or a
 * Region that isn't one of the Country's (`regionNotFound`).
 */
export type AddPolicyResult = Result<
  Policy,
  "accountNotFound" | "regionNotFound"
>;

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
  /**
   * The unit the amounts of each Type that leaves its unit to the layers
   * above are in, by Type id: what those layers came to as it was set up.
   */
  inheritedUnits: Record<string, LeaveYearUnit>;
  /**
   * Types to add with it, each with the id the setup names it by: only those
   * it does name, and one whose name another Type has by then, ignoring
   * case, is that Type instead.
   */
  newTypes?: readonly NewType[];
  /** The template it was started from, whatever was changed since. */
  template?: TemplateOrigin;
}

/** A Type a Policy setup adds, with the id it's to have. */
export type NewType = Omit<Type, "archived">;

/**
 * The template a Policy was adopted from (ADR 0120): its Country's or Region's
 * code, and
 * which version of it.
 */
export interface TemplateOrigin {
  code: string;
  version: number;
}

/** The layers above count the Type in `unit`, not the one a setup's amounts are in. */
export interface UnitChanged {
  ok: false;
  failure: "unitChanged";
  unit: LeaveYearUnit;
}

/** One of a Policy setup's parts: a Type's id, or one of the Policy's own settings. */
export type SetupPart = "leaveYear" | "holidays" | "timesheet" | (string & {});

/**
 * Why setting one part of a Policy setup was refused: as setting it alone
 * would be, or for amounts in a unit the layers above don't count in.
 */
export type SetupRefusal = Exclude<
  | WithdrawPolicyTypeResult
  | SetLeaveYearResult
  | SetHolidaysResult
  | SetTimesheetResult
  | UnitChanged,
  { ok: true }
>;

/**
 * What adding a Policy set up in one go did: gave it, or refused it, adding
 * nothing, for an Account Time holds no Copy of (`accountNotFound`), a
 * Region that isn't one of the Country's (`regionNotFound`), a Policy already in use there (`inUse`), or a part of its setup refused
 * (`refused`), named, with why.
 */
export type AddPolicyWithResult =
  | Result<Policy, "accountNotFound" | "regionNotFound" | "inUse">
  | { ok: false; failure: "refused"; part: SetupPart; refusal: SetupRefusal };

/**
 * What removing a Policy did, or why it refused: there's no such Policy in
 * use (`notFound`), or it isn't empty (`notEmpty`): it sets a Type, a
 * Leave year, its Holidays, its Timesheet, its Standard day or its
 * Full-time week, is a Country's with a Region's or an Account's under it, or
 * is the Default.
 */
export type RemovePolicyResult = Result<undefined, "notFound" | "notEmpty">;

/**
 * What marking a version of a Policy's template as dealt with did, or why it
 * refused: there's no such Policy in use (`notFound`), or its template, if
 * it's from one, has no such version (`noSuchVersion`).
 */
export type DealWithTemplateResult = Result<
  Policy,
  "notFound" | "noSuchVersion"
>;

/** A Policy as its page shows it: its layer, its Leave year and the Types it sets. */
export interface Policy {
  id: string;
  version: number;
  /** Its Country, or `null` for the Default. */
  country: Country | null;
  /** Its Region there, by its ISO 3166-2 code, or `null` for all of it. */
  region: string | null;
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
  /** The template it was adopted from, or `null` for one that wasn't. */
  template: TemplateOrigin | null;
  /**
   * The newest version of that template an Administrator has dealt with
   * since, or `null` for none.
   */
  templateDealtWith: number | null;
}

/**
 * Where a Policy is: the Default, a Country, one of its Regions, or an
 * Account in either.
 */
export type PolicyPlace = Pick<Policy, "country" | "region" | "accountId">;

/** A Policy as the list of Policies shows it. */
export interface ListedPolicy {
  id: string;
  country: Country | null;
  /** Its Region there, by its ISO 3166-2 code, or `null` for all of it. */
  region: string | null;
  accountId: string | null;
  /** Its Account's name, from the Copy, or `null` if it doesn't hold it. */
  accountName: string | null;
  /** Whether its Account is Archived, so it applies to nobody while it is. */
  accountArchived: boolean;
  /** How many Workers, Archived ones aside, it's a layer of. */
  workers: number;
  /** The Types it sets or withdraws, by name, Archived ones aside. */
  types: Pick<Type, "id" | "name">[];
  /** Whether its template has a version newer than it was adopted from or has dealt with. */
  newerTemplate: boolean;
  /** Whether it sets nothing, so it can be set up as if there were none. */
  empty: boolean;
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
  /** Their Region, by its ISO 3166-2 code, or `null` for none. */
  region: string | null;
  accountId: string | null;
  accountName: string | null;
  /** Whether their Account is Archived, so plays no part in their Effective Policy. */
  accountArchived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate: string | null;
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
   * Account's in it, or with `region`, one of its Regions', either's for
   * that Region alone. None for a layer with no Policy, or a removed one.
   */
  policyAt(
    country: Country,
    accountId: string | null,
    region?: string | null,
  ): Promise<Policy | undefined>;
  /**
   * The Policies in use as their list shows them: the Default, then each
   * Country Policy by its Country's name, its Account Policies after it by
   * the Account's name, each with that Account's for its Regions after it,
   * then its Region Policies by name, each with how many Workers it's a layer
   * of and the Types it sets.
   */
  listPolicies(): Promise<ListedPolicy[]>;
  /**
   * Page `page` (`size` to a page) of the Workers, Archived ones aside,
   * `policy` is a layer of, by name: every one for the Default, those in its
   * Country for a Country Policy, those in its Region for a Region Policy,
   * and its Account's in either for an Account Policy, none while the Account
   * is Archived. A page past the end gives
   * the last; `total` counts them all.
   */
  workersUnder(
    policy: PolicyPlace,
    paging?: { page?: number; size?: number },
  ): Promise<WorkersUnderPage>;
  /**
   * Page `page` (`size` to a page) of the Workers with no Region, Archived
   * ones aside, in a Country with a Region Policy in use, or where their own
   * Account has a Policy for a Region, by name: none of those Policies
   * reaches them (ADR 0121). Paged as `workersUnder` is.
   */
  workersWithoutRegion(paging?: {
    page?: number;
    size?: number;
  }): Promise<WorkersUnderPage>;
  /**
   * What it would do on `today` to have the Policy at `layer`, in use or
   * not yet added, count a Type another way, hand it back to the layers
   * above, or withdraw it, in numbers of the Workers it reaches, as
   * `countingEffects` has it. Writes nothing.
   */
  countingEffects(
    layer: PolicyPlace,
    change: CountingWay & { typeId: string },
    today: string,
  ): Promise<CountingEffects>;
  /**
   * What it would do on `today` to have the Policy at `layer`, in use or not
   * yet added, say `entry` of a Type, or nothing, where that brings it into or
   * out of calendar days or counts others of them, as `switchEffect` has it.
   * Writes nothing.
   */
  switchEffect(
    layer: PolicyPlace,
    change: { typeId: string; entry: PolicyEntry | undefined },
    today: string,
  ): Promise<SwitchEffect | undefined>;
  /**
   * `switchEffect` of adding the Policy at `layer`, not in use, with `setup`,
   * as `addPolicyWith` would, over all the Types it sets. Writes nothing.
   */
  setupEffect(
    layer: PolicyPlace & { country: Country },
    setup: PolicySetup,
    today: string,
  ): Promise<SetupEffect | undefined>;
  /**
   * How many Workers' Leave years would move on `today` were the Policy at
   * `layer`, in use or not yet added, to start them as `leaveYear` says,
   * as `leaveYearsMoving` has it. Writes nothing.
   */
  leaveYearsMoving(
    layer: PolicyPlace,
    leaveYear: LeaveYear,
    today: string,
  ): Promise<number>;
  /** Every Account Time holds a Copy of, by name, for adding a Policy. */
  listAccounts(): Promise<PolicyAccount[]>;
  /**
   * Page `page` of the Policy with `id`'s History and every Type's, as one
   * list, newest first.
   */
  policyChanges(id: string, page?: number): Promise<RecordChangesPage>;
  /**
   * Adds `country`'s Policy, or with `accountId` that Account's in it, or
   * with `region` either's for that Region, and its Country's first if
   * there's none, by the User. An Account's for a Region needs neither the
   * Region's nor the Account's for the whole Country. A new one starts
   * empty, with its Added Change; a removed one is revived under its id,
   * with an Edited Change; one in use is given as it is.
   */
  addPolicy(
    country: Country,
    accountId: string | null,
    region?: string | null,
  ): Promise<AddPolicyResult>;
  /**
   * Adds the Policy at a layer, `country`'s, `accountId`'s in it, or either's
   * for its `region`, as `addPolicy` does, set up as `setup` says, in one transaction: its Types
   * first, so its Holidays may float into one it sets counting, then its
   * Leave year, Timesheet and Holidays, each as its own setter writes it,
   * a Change apiece, on `today`. One there that sets nothing is
   * set up as if there were none. Refused, adding nothing, for one that sets
   * something, for any part its own setter would refuse, or
   * where the layers above no longer count a Type in its `inheritedUnits`
   * unit. Its `newTypes` are added in the same transaction, each with its
   * Change and Event, and the Policy keeps the `template` it was started
   * from, which its Added Change says, or an Edited one where it was there.
   */
  addPolicyWith(
    country: Country,
    accountId: string | null,
    setup: PolicySetup,
    today: string,
    region?: string | null,
  ): Promise<AddPolicyWithResult>;
  /**
   * Removes the empty Policy with `id`, by the User, with an Edited Change:
   * one that sets no Type, Leave year or Holidays and, for a Country Policy, has
   * no Region's or Account's in use under it. Adding it again revives it.
   */
  removePolicy(id: string): Promise<RemovePolicyResult>;
  /**
   * Marks `version` of the template the Policy with `id` was adopted from as
   * dealt with, by the User, with an Edited Change, so nobody is told of it
   * again until there's a newer one. It changes nothing else. A version no
   * newer than it was adopted from or has dealt with writes nothing.
   */
  dealWithTemplate(
    id: string,
    version: number,
  ): Promise<DealWithTemplateResult>;
  /**
   * Withdraws the Type with `typeId` in the Country Policy or Region Policy
   * with `policyId`, by the User, as `setPolicyType` sets one: its Workers
   * aren't offered it unless a layer below sets it. No Account's withdraws.
   */
  withdrawPolicyType(
    policyId: string,
    typeId: string,
    today: string,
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
   * of it, for when it's restored, and one restored counts from `today`. One
   * already as asked writes nothing. Archiving is refused while a Policy in
   * use floats its Holidays into it.
   */
  setTypeArchived(
    id: string,
    archived: boolean,
    today: string,
  ): Promise<ArchiveTypeResult>;
  /**
   * Sets all of the Type with `typeId`'s settings in the Policy with
   * `policyId`, replacing any it had, by the User: one Edited Change on the
   * Policy, holding the Type's whole set keyed by its id, and the Policy a
   * version on. The settings it has already write nothing. Settings that
   * leave the unit to the layers above have their amounts in the unit
   * they come to: `inheritedUnit`, where it's given, or it's refused
   * (`changed`). Refused where it would change the unit of a Policy
   * below that leaves it to them (`unitInherited`).
   */
  setPolicyType(
    policyId: string,
    typeId: string,
    settings: TypeSettings,
    today: string,
    inheritedUnit?: LeaveYearUnit,
  ): Promise<SetPolicyTypeResult | { ok: false; failure: "changed" }>;
  /**
   * As `setPolicyType`, of one `part` of the settings, the form's fields
   * `sent` for it: the rest stay as they stand when it's written, the
   * Policy locked, or where it sets none, as the layers above come to then.
   * Refused, writing nothing, where the part no longer fits them
   * (`changed`), a field is wrong (`invalid`), or the Type would protect or
   * pause itself, which no form offers (`malformed`).
   */
  setPolicyTypePart(
    policyId: string,
    typeId: string,
    part: Part,
    sent: Fields,
    today: string,
  ): Promise<SetPolicyTypeResult | PartRefused>;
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
    today: string,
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
