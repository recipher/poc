// The shapes of Events: what Worker and Account announce over EventBridge
// when one of their records changes or gets a Note, or announce again
// again to refill a Copy (ADR 0045), what Holidays, an External App,
// announces when a Sync finishes (ADR 0028), of each Country-year it
// holds, as a snapshot (ADR 0055), and when a Working week changes, as
// Entities did before it (ADR 0122), what Entities, another,
// announces when a Legal Entity or a Pay group changes
// (ADR 0044) or again to refill a Copy (ADR 0045), or a Payroll provider's
// memberships are about to end (ADR 0110), what Worker and Account
// announce to ask Settings for an Email change (ADR 0042), what Settings
// announces when a User's Email change is confirmed (ADR 0031) or when it
// can't start one it was asked for (ADR 0042), what Time, another
// External App, announces when a Type, Time off or a Timesheet day changes
// (ADR 0044), a Carry-over is about to expire (ADR 0074) or a
// Requirement is still not booked, what Files, another, announces of what
// happened to a Transfer or a File request, never what was in it (ADR
// 0117), and what the Shell announces for each Page view (ADR 0037). Shapes only, safe to import anywhere;
// publishing is in `@poc/events/server`.
//
// A shape changes only by adding fields, which receivers treat as optional;
// anything else becomes a new `detail-type`. Parsing strips fields a schema
// doesn't know, so a receiver one deploy behind its publisher still parses.

import { z } from "zod";

/** A ULID, as every record's and Event's id is. */
const ulid = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);

/**
 * The record's Region within its `country`, by its ISO 3166-2 code
 * (`GB-SCT`), or null for none. A publisher from before records had one
 * leaves it out, so receivers read a missing one as none.
 */
const region = z.string().nullish();

/** Who made the change, as the record's `updatedBy` holds it. */
export const author = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
});

/**
 * Columns with a fixed set of values (status, plan, country) are plain
 * strings here: the owning App's check constraints decide them, and a
 * value the owning App adds later mustn't make a receiver one deploy behind
 * refuse the Event.
 */
const audited = {
  archived: z.boolean(),
  /** Bumped by every real change; receivers apply only a higher one. */
  version: z.int().positive(),
  updatedAt: z.iso.datetime(),
  updatedBy: author,
};

/**
 * An Account member (ADR 0062): their email, trimmed and lowercased, and
 * the Account roles they hold, as plain strings (`payroll_manager`,
 * `workforce_manager`), so a role Account adds later doesn't make a
 * receiver one deploy behind refuse the Event.
 */
export const accountMember = z.object({
  email: z.string(),
  roles: z.array(z.string()),
});

/**
 * A Closure (ADR 0063): a date its Party doesn't work, with its name, if
 * it has one (null or missing when it hasn't).
 */
const closure = z.object({
  date: z.iso.date(),
  name: z.string().nullish(),
});

/**
 * A Worked Holiday (ADR 0063): a date its Party works though it's one of
 * its Holidays, kept by date, not by Holiday.
 */
const workedHoliday = z.object({ date: z.iso.date() });

/** An Account after the write: every column but `created_*`. */
export const accountRecord = z.object({
  id: ulid,
  name: z.string(),
  /**
   * The Owner's name, from before Accounts had an Owner email. Account no
   * longer sends it, and no receiver reads it, but an Event announced before
   * may still carry it.
   */
  owner: z.string().optional(),
  /**
   * The Owner: the User the Account belongs to, by email. Account always
   * sends it now, but an Event announced before Accounts had Owner emails
   * may lack it, or carry null.
   */
  ownerEmail: z.string().nullish(),
  country: z.string(),
  region,
  plan: z.string(),
  status: z.string(),
  customerSince: z.iso.date(),
  seats: z.int().nonnegative(),
  /**
   * Its Account members, by email, as the write left them (ADR 0062). An
   * Event announced before Accounts had members lacks it, so receivers
   * read a missing one as none.
   */
  members: z.array(accountMember).optional(),
  /**
   * Its Closures, by date, as the write left them (ADR 0063). An Event
   * announced before Accounts had them lacks it, so receivers read a
   * missing one as none.
   */
  closures: z.array(closure).optional(),
  /** Its Worked Holidays, by date, read as `closures` is. */
  workedHolidays: z.array(workedHoliday).optional(),
  ...audited,
});

/** A Worker after the write: every column but `created_*`. */
export const workerRecord = z.object({
  id: ulid,
  name: z.string(),
  role: z.string(),
  location: z.string(),
  status: z.string(),
  email: z.string(),
  country: z.string(),
  region,
  startDate: z.iso.date(),
  /**
   * The Worker's last day employed, if one is known: never before
   * `startDate`. Missing from a publisher before Workers had one, which
   * receivers read as none.
   */
  leavingDate: z.iso.date().nullish(),
  /**
   * The day the Worker's Length of service counts from, if that is before
   * `startDate`. Missing from a publisher before Workers had one, which
   * receivers read as none.
   */
  serviceDate: z.iso.date().nullish(),
  /** The Account the Worker works for, if any. */
  accountId: ulid.nullable(),
  /**
   * The Pay group the Worker is paid in, if any. Missing from a publisher
   * before Workers had one.
   */
  payGroupId: ulid.nullish(),
  ...audited,
});

/**
 * A Legal Entity after the write: every column but `created_*`. An Internal
 * Legal Entity belongs to no Account, and one without a registration number
 * has none.
 */
export const legalEntityRecord = z.object({
  id: ulid,
  legalName: z.string(),
  country: z.string(),
  region,
  registrationNumber: z.string().nullable(),
  /** The Account it belongs to, fixed when it's added; null when Internal. */
  accountId: ulid.nullable(),
  /**
   * Its Closures, by date, as the write left them (ADRs 0063, 0082), the
   * shape an Account's take. An Event sent before Legal Entities announced
   * them lacks it, so receivers read a missing one as none.
   */
  closures: z.array(closure).optional(),
  /** Its Worked Holidays, by date, read as `closures` is. */
  workedHolidays: z.array(workedHoliday).optional(),
  /**
   * The Operations team that operates its payroll, null for none. Added
   * additively (ADR 0024), so a publisher a deploy behind leaves it out.
   */
  operationsTeamId: ulid.nullish(),
  /** Its Payroll provider, added additively as `operationsTeamId` is. */
  payrollProviderId: ulid.optional(),
  ...audited,
});

/**
 * A Pay group after the write: the columns a Copy keeps. Entities' other
 * columns (its Pay date rule and the rest) stay in Entities.
 */
export const payGroupRecord = z.object({
  id: ulid,
  name: z.string(),
  /** The Legal Entity it belongs to, fixed when it's added. */
  legalEntityId: ulid,
  /**
   * Its own Payroll provider, null when it takes its Legal Entity's. Added
   * additively (ADR 0024), so a publisher a deploy behind leaves it out.
   */
  payrollProviderId: ulid.nullish(),
  /** Its Pay frequency, a plain string, added additively. */
  frequency: z.string().optional(),
  ...audited,
});

/** An Operations team member (ADR 0109): their email, trimmed and lowercased. */
export const operationsTeamMember = z.object({ email: z.string() });

/**
 * A Payroll provider member (ADR 0110): their email, trimmed and
 * lowercased, and the day their membership ends unless it's renewed.
 */
export const payrollProviderMember = z.object({
  email: z.string(),
  endsOn: z.iso.date(),
});

/**
 * A Payroll provider's Overseas basis (ADR 0118), as other Apps may know
 * it: the Country it was judged for, and its review date, the last day, in
 * UK time, it's in force. Its reference and note stay in Entities: give
 * them no field here, nor in an Event's `before`.
 */
export const overseasBasis = z.object({
  country: z.string(),
  reviewDate: z.iso.date(),
});

/**
 * An Operations team after the write: one of our own teams that operates
 * Legal Entities, with its Country and Region.
 */
export const operationsTeamRecord = z.object({
  id: ulid,
  name: z.string(),
  country: z.string(),
  region,
  /**
   * Its members, by email, as the write left them; those before a change to
   * them are the Event's `before.members`. Added additively (ADR 0024), so
   * a publisher a deploy behind leaves it out.
   */
  members: z.array(operationsTeamMember).optional(),
  ...audited,
});

/**
 * A Payroll provider after the write: who runs the payroll, its `kind` a
 * plain string, as a fixed set of values is here, with its Country and
 * Region.
 */
export const payrollProviderRecord = z.object({
  id: ulid,
  name: z.string(),
  kind: z.string(),
  country: z.string(),
  region,
  /** Its members, added additively as an Operations team's are. */
  members: z.array(payrollProviderMember).optional(),
  /**
   * Its Overseas basis, in force or past its review date, null for none.
   * Added additively: missing from a publisher a deploy behind, which
   * receivers read as none.
   */
  overseasBasis: overseasBasis.nullish(),
  ...audited,
});

/**
 * A Supplementary cycle after the write: the columns a Copy keeps, its
 * Pay group and its Pay frequency, a plain string. Its Pay date rule and
 * the rest stay in Entities.
 */
export const supplementaryCycleRecord = z.object({
  id: ulid,
  /** The Pay group it belongs to, fixed when it's added. */
  payGroupId: ulid,
  name: z.string(),
  frequency: z.string(),
  ...audited,
});

/**
 * An Off-cycle after the write: the columns a Copy keeps. Its Pay date and
 * Milestone set stay in Entities: its Schedule carries what it plans.
 */
export const offCycleRecord = z.object({
  id: ulid,
  /** The Pay group it belongs to, fixed when it's added. */
  payGroupId: ulid,
  name: z.string(),
  ...audited,
});

/**
 * One Milestone of a Live Schedule, as approved: its place in the order,
 * its name, its side of the Pay date (a plain string: `pay-date` for the
 * Pay date's own), its planned date, its Milestone role, null for none,
 * and the parties to it, as plain strings.
 */
export const scheduleMilestone = z.object({
  position: z.int().nonnegative(),
  name: z.string(),
  side: z.string(),
  plannedDate: z.iso.date(),
  role: z.string().nullable(),
  parties: z.array(z.string()),
});

/**
 * A Live Schedule, as Entities approved it: its Pay group's, for a Regular
 * cycle, or a Supplementary cycle's or an Off-cycle's when it names one;
 * its Pay period, null for an Off-cycle, and Pay date; `number`, its
 * Schedule version, and the earlier Live Schedule it supersedes, null for
 * the first; the Milestone set version it was planned from; who approved
 * it and when; and its Milestones, in order. A Live Schedule never
 * changes, so it has no `version`: receivers dedupe on its `id`.
 */
export const scheduleRecord = z.object({
  id: ulid,
  payGroupId: ulid,
  supplementaryCycleId: ulid.nullable(),
  offCycleId: ulid.nullable(),
  periodFirstDay: z.iso.date().nullable(),
  periodLastDay: z.iso.date().nullable(),
  payDate: z.iso.date(),
  number: z.int().positive(),
  supersededScheduleId: ulid.nullable(),
  milestoneSetVersionId: ulid,
  approvedAt: z.iso.datetime(),
  approvedBy: author,
  milestones: z.array(scheduleMilestone),
});

/**
 * A Country's Working week after the write (ADR 0122): its days, by ISO
 * weekday (Monday 1 to Sunday 7), and whether it's been removed from
 * Holidays' list, when its days are Monday to Friday. It has no
 * `archived`: a removed one is `removed`.
 */
export const workingWeekRecord = z.object({
  id: ulid,
  country: z.string(),
  days: z.array(z.int().min(1).max(7)).min(1),
  removed: z.boolean(),
  /** Bumped by every real change; receivers apply only a higher one. */
  version: z.int().positive(),
  updatedAt: z.iso.datetime(),
  updatedBy: author,
});

/**
 * A Type of Time off after the write (ADR 0070), as Time keeps it: its
 * name, its Family (`leave` or `absence`, a plain string, as a fixed set of
 * values is here), and whether it's Archived.
 */
export const timeTypeRecord = z.object({
  id: ulid,
  name: z.string(),
  family: z.string(),
  ...audited,
});

/**
 * Time off after the write, as Time keeps it: the Worker's, of a Type, in
 * a state (a plain string: `requested`, `approved`, `declined`,
 * `cancelled` or `recorded`), from its first day to its last, null for one
 * with no end date (Open Absence), with its Half days at its ends, and the
 * Working days it counts, in whole and half days, null while it's Open,
 * and the minutes it counts, null while it's Open, which Time sends
 * whatever its Type's unit (ADR 0086), added additively, so a publisher a
 * deploy behind leaves them out. It has no `archived`: it's never Archived.
 */
export const timeOffRecord = z.object({
  id: ulid,
  workerId: ulid,
  typeId: ulid,
  state: z.string(),
  firstDay: z.iso.date(),
  lastDay: z.iso.date().nullable(),
  /** Whether its first day starts in the afternoon. */
  startsAfternoon: z.boolean(),
  /** Whether its last day ends after the morning. */
  endsMorning: z.boolean(),
  days: z.number().nonnegative().multipleOf(0.5).nullable(),
  minutes: z.int().nonnegative().nullable().optional(),
  /** Bumped by every real change; receivers apply only a higher one. */
  version: z.int().positive(),
  updatedAt: z.iso.datetime(),
  updatedBy: author,
});

/** A Working pattern's fields, unchecked against each other. */
export const workingPatternFields = z.object({
  id: ulid,
  workerId: ulid,
  from: z.iso.date(),
  weeks: z.int().min(1).max(4),
  minutes: z.array(z.int().min(0).max(1440)),
});

/**
 * A Worker's Working pattern after the write, as Time keeps it: in force
 * from a date until the next one's, a cycle of one to four weeks, Monday
 * to Sunday, week 1 the week containing `from`, and each day's length in
 * minutes, net of breaks, Monday first, zero for a day not worked. Time
 * checks that at least one day is worked; here only the shape is.
 */
export const workingPatternRecord = workingPatternFields.refine(
  ({ weeks, minutes }) => minutes.length === weeks * 7,
  {
    message: "Seven days a week of the cycle",
    path: ["minutes"],
  },
);

/**
 * The fields a write changed, with their values before it, keyed as the
 * record's fields, exactly as its Change's `before` holds them (ADR 0019).
 * An `added` Event has none, nor has one from a publisher a deploy behind
 * or an outbox row written before Events carried it, so receivers treat it
 * as optional. Copies ignore it.
 */
export const before = z.record(z.string(), z.unknown());

/**
 * An Account Event's `detail`: its own id, its Author, the Account, and,
 * for a change to one, the changed fields' `before`.
 */
export const accountDetail = z.object({
  id: ulid,
  by: author,
  account: accountRecord,
  before: before.optional(),
});

/**
 * A Worker Event's `detail`: its own id, its Author, the Worker, and, for a
 * change to one, the changed fields' `before`.
 */
export const workerDetail = z.object({
  id: ulid,
  by: author,
  worker: workerRecord,
  before: before.optional(),
});

/**
 * A Legal Entity Event's `detail`: its own id, its Author, the Legal
 * Entity, and, for a change to one, the changed fields' `before`.
 */
export const legalEntityDetail = z.object({
  id: ulid,
  by: author,
  legalEntity: legalEntityRecord,
  before: before.optional(),
});

/**
 * A Pay group Event's `detail`: its own id, its Author, the Pay group, and,
 * for a change to one, the changed fields' `before`.
 */
export const payGroupDetail = z.object({
  id: ulid,
  by: author,
  payGroup: payGroupRecord,
  before: before.optional(),
});

/**
 * An Operations team Event's `detail`: its own id, its Author, the
 * Operations team, and, for a change to one, the changed fields' `before`.
 */
export const operationsTeamDetail = z.object({
  id: ulid,
  by: author,
  operationsTeam: operationsTeamRecord,
  before: before.optional(),
});

/** A Payroll provider Event's `detail`, as an Operations team's. */
export const payrollProviderDetail = z.object({
  id: ulid,
  by: author,
  payrollProvider: payrollProviderRecord,
  before: before.optional(),
});

/**
 * A `Payroll provider memberships ending` Event's `detail` (ADR 0110): its
 * own id, its Author (always System), the Payroll provider's id and its
 * name at the time, which the Inbox words its Notification with, and each
 * member whose membership is about to end, with the day it does, at least
 * one. Not a record Event: nothing keeps a Copy of a reminder.
 */
export const payrollProviderMembershipsEndingDetail = z.object({
  id: ulid,
  by: author,
  payrollProviderId: ulid,
  payrollProviderName: z.string(),
  members: z.array(payrollProviderMember).min(1),
});

/**
 * An `Overseas basis review due` Event's `detail` (ADR 0118): its own id,
 * its Author (always System), the Payroll provider's id and its name at the
 * time, which the Inbox words its Notification with, and the Overseas basis
 * whose review date is near. As in every Event, no reference or note. Not a
 * record Event: nothing keeps a Copy of a reminder.
 */
export const overseasBasisReviewDueDetail = z.object({
  id: ulid,
  by: author,
  payrollProviderId: ulid,
  payrollProviderName: z.string(),
  overseasBasis,
});

/** A Supplementary cycle Event's `detail`, as an Operations team's. */
export const supplementaryCycleDetail = z.object({
  id: ulid,
  by: author,
  supplementaryCycle: supplementaryCycleRecord,
  before: before.optional(),
});

/** An Off-cycle Event's `detail`, as an Operations team's. */
export const offCycleDetail = z.object({
  id: ulid,
  by: author,
  offCycle: offCycleRecord,
  before: before.optional(),
});

/**
 * A Schedule Event's `detail`: its own id, its Author (System, for one
 * announced again) and the Live Schedule. No `before`: a Live Schedule
 * never changes.
 */
export const scheduleDetail = z.object({
  id: ulid,
  by: author,
  schedule: scheduleRecord,
});

/**
 * A Working week Event's `detail`: its own id, its Author, the Working
 * week, and, for a change to one, the changed fields' `before`.
 */
export const workingWeekDetail = z.object({
  id: ulid,
  by: author,
  workingWeek: workingWeekRecord,
  before: before.optional(),
});

/**
 * A Type Event's `detail`: its own id, its Author, the Type, and, for a
 * change to one, the changed fields' `before`.
 */
export const timeTypeDetail = z.object({
  id: ulid,
  by: author,
  type: timeTypeRecord,
  before: before.optional(),
});

/**
 * A Time off Event's `detail`: its own id, its Author, the Time off, and,
 * for a change to it, the changed fields' `before` (a decision or a
 * cancellation is a change whose `before` holds the old state, ADR 0019)
 * and the Change's `reason`, typed by whoever made it or System's cause,
 * when it has one; and `typeName`, its Type's name at the write, which the
 * Inbox words its Notifications with (ADR 0072), since it keeps no Copy of
 * Types. A publisher from before it had one leaves it out. And `unit`, what
 * the Time off is counted in: `weeks` (ADR 0084), where its `days` are
 * calendar days, seven to a week; `calendarDays` (ADR 0103), where they're
 * calendar days, each counting one; `days`, Working days; or `hours` (ADR
 * 0086), where its `minutes` are the count. Missing means Working days, as
 * every Event before it; one a receiver doesn't know yet
 * reads as `other`, so that it can word the Event without the figure,
 * never as Working days. It names no Arrival and no Occasion, not even by
 * id, nor does any Event.
 */
export const timeOffDetail = z.object({
  id: ulid,
  by: author,
  timeOff: timeOffRecord,
  before: before.optional(),
  reason: z.string().optional(),
  typeName: z.string().optional(),
  unit: z
    .enum(["weeks", "days", "hours", "calendarDays", "other"])
    .catch("other")
    .optional(),
});

/** A span of days, its first and last, as ISO dates. */
const daySpan = z.object({ firstDay: z.iso.date(), lastDay: z.iso.date() });

/**
 * A `Carry-over expiring` Event's `detail` (ADR 0074): its own id, its
 * Author (always System), the Carry-over's id, its Worker's and Type's ids
 * and the Type's name at the time, which the Inbox words its Notification
 * with, the days that would lapse, in whole and half days, as Time worked
 * them out that day, and `lastDay`, the last day they may be used. For a
 * part of the Carry-over kept as Protected days (ADR 0085), each announced
 * on its own, `protectedBy` is the name of the Type whose Time off protects
 * it; missing for days carried over as usual. Not a record Event: nothing
 * keeps a Copy of a Carry-over. In a Type counted in hours (ADR 0086),
 * `unit` is `hours` and `unusedMinutes` the minutes that would lapse in
 * place of `unusedDays`; in one counted in calendar days (ADR 0119), it's
 * `calendarDays` and `unusedDays` are those; a missing `unit` means Working
 * days, as in every Event before it, all added additively; `other` is one
 * this receiver doesn't know, whose figure it may not have. `carriedFromYear` names the Leave
 * year the days were left in (ADR 0088), by the calendar year it begins
 * in, as Time names it ("carried from 2026"), for every part, Protected
 * or not; missing in every Event before it, added additively (ADR 0024).
 * `carriedFrom` is that Leave year's first and last days, both, as a year
 * cut down can also end on 31 December; missing and added as the year was.
 */
export const carryOverExpiringDetail = z
  .object({
    id: ulid,
    by: author,
    carryOverId: ulid,
    workerId: ulid,
    typeId: ulid,
    typeName: z.string(),
    unusedDays: z.number().positive().multipleOf(0.5).optional(),
    unit: z
      .enum(["days", "hours", "calendarDays", "other"])
      .catch("other")
      .optional(),
    unusedMinutes: z.int().positive().optional(),
    lastDay: z.iso.date(),
    protectedBy: z.string().optional(),
    carriedFromYear: z.int().positive().optional(),
    carriedFrom: daySpan.optional(),
  })
  .refine(
    ({ unit, unusedDays, unusedMinutes }) =>
      unit === "other" ||
      (unit === "hours" ? unusedMinutes : unusedDays) !== undefined,
    { message: "The figure unused in its unit" },
  );

/** A path within an App, from its root: `/my-time-off`. */
const appPath = z.string().startsWith("/");

/**
 * A `Requirement not yet booked` Event's `detail`: its own id, its Author
 * (always System), the Worker's id and name and the Type's id and name at
 * the time, which the Inbox words its Notifications with, the Leave year
 * the Requirement is for, `rule`, its card sentence as Time words it ("3
 * weeks in one go between 1 May and 30 Sep"), the Season's days that year,
 * missing for a Requirement without one, `stillToBook`, only for a
 * Requirement of a total, how much of it isn't booked, as Time words it
 * ("1.5 weeks"), all of it where nothing is, `lastStart`, the last day a
 * Block long enough could still start inside the Season, or for a total
 * the last day what's still to book could start and still fit in the Leave
 * year, and `paths`, where the Worker's
 * Notification opens in Time (My time off) and where their Approvers' do
 * (the Worker's page in Team). Time works out every figure; the Inbox only
 * words them. Not a record Event: nothing keeps a Copy of a reminder.
 */
export const requirementNotYetBookedDetail = z.object({
  id: ulid,
  by: author,
  workerId: ulid,
  workerName: z.string(),
  typeId: ulid,
  typeName: z.string(),
  leaveYear: daySpan,
  rule: z.string().min(1),
  season: daySpan.optional(),
  stillToBook: z.string().min(1).optional(),
  lastStart: z.iso.date(),
  paths: z.object({ worker: appPath, approvers: appPath }),
});

/**
 * A Working pattern Event's `detail`: its own id, its Author, the Working
 * pattern (on `removed`, as it was), for a change to it `before` in the
 * record's shape (the fields the change changed, or all of them), absent
 * on `added`, and `recounted`, how many Time off the change Recounted.
 * Not a record Event: no other App keeps a Copy of a Working pattern.
 */
export const workingPatternDetail = z.object({
  id: ulid,
  by: author,
  workingPattern: workingPatternRecord,
  before: workingPatternFields.partial().optional(),
  recounted: z.int().nonnegative(),
});

/** A time on a wall clock, `HH:MM`, `00:00` to `23:59`, with no zone. */
const clockTime = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/**
 * A Stretch of a Timesheet day (ADR 0077): a start and an end on the
 * Worker's own clock, with no zone. An end at or before its start is on
 * the next day, as a night shift's is.
 */
export const timesheetStretch = z.object({
  start: clockTime,
  end: clockTime,
});

/**
 * A Timesheet day after the save, as Time keeps it: the Worker's, on its
 * date, with its Stretches in order (none when it's Not worked or
 * emptied) and whether it's marked Not worked. It has no id of its own
 * that a receiver needs: the Worker and date name it.
 */
export const timesheetDayRecord = z.object({
  workerId: ulid,
  date: z.iso.date(),
  /** Bumped by every real change; receivers apply only a higher one. */
  version: z.int().positive(),
  stretches: z.array(timesheetStretch),
  notWorked: z.boolean(),
  updatedAt: z.iso.datetime(),
  updatedBy: author,
});

/**
 * A `Timesheet day changed` Event's `detail`: its own id, its Author, the
 * day after the save, and, for a day that had been saved before, the
 * changed fields' `before`, as its Change holds them (ADR 0019); and the
 * Correction's `reason`, when it is one (ADR 0080).
 */
export const timesheetDayChangedDetail = z.object({
  id: ulid,
  by: author,
  timesheetDay: timesheetDayRecord,
  before: before.optional(),
  reason: z.string().optional(),
});

/**
 * A `Timesheet missing` Event's `detail` (ADR 0079): its own id, its
 * Author (always System), the Worker's id and the dates of theirs newly
 * reminded as Missing, oldest first, at least one. Not a record Event:
 * nothing keeps a Copy of a reminder.
 */
export const timesheetMissingDetail = z.object({
  id: ulid,
  by: author,
  workerId: ulid,
  dates: z.array(z.iso.date()).min(1),
});

/**
 * A `Worker note added` Event's `detail`: its id, the Note's ULID; the
 * Note's Author; and the Worker's id. Never the Note's text, which stays in
 * Worker.
 */
export const workerNoteAddedDetail = z.object({
  id: ulid,
  by: author,
  worker: ulid,
});

/**
 * An `Account note added` Event's `detail`: its id, the Note's ULID; the
 * Note's Author; and the Account's id. Never the Note's text, which stays in
 * Account.
 */
export const accountNoteAddedDetail = z.object({
  id: ulid,
  by: author,
  account: ulid,
});

/**
 * One active Milestone of a Pay run, as a Copy keeps it: its id, name,
 * planned date and place in the order, and its Milestone state (a plain
 * string: `pending`, `in-progress`, `blocked`, `completed` or `skipped`).
 */
export const payRunMilestone = z.object({
  id: ulid,
  name: z.string(),
  plannedDate: z.iso.date(),
  state: z.string(),
  position: z.int().nonnegative(),
});

/**
 * A Pay run after the write, as a Copy keeps it: the Pay group and the kind
 * of Cycle it tracks, its Pay date, its Pay run status as Track derives it
 * (a plain string: `not-started`, `in-progress`, `blocked`, `completed` or
 * `cancelled`), and its active Milestones, never one a later Schedule
 * version removed. Every value is the one Track keeps, not its label.
 */
export const payRunRecord = z.object({
  id: ulid,
  payGroupId: ulid,
  cycleKind: z.enum(["regular", "supplementary", "off-cycle"]),
  payDate: z.iso.date(),
  status: z.string(),
  /**
   * Whether its Supplementary cycle or Off-cycle is Archived; never so for a
   * Regular cycle's, whose other parents a Copy knows for itself.
   */
  cycleArchived: z.boolean(),
  milestones: z.array(payRunMilestone),
  /**
   * Bumped by every change to the Pay run, a Milestone of it or whether its
   * cycle is Archived; receivers apply only a higher one.
   */
  version: z.int().positive(),
});

/**
 * A `Pay run added` or `Pay run changed` Event's `detail`: its own id; its
 * Author, System for a Pay run made or superseded from a Schedule, or
 * whose Supplementary cycle or Off-cycle was Archived or Restored; the Pay
 * run's id, Track's own, the same across its Schedule versions; and the Pay
 * run whole, for a Copy, added additively, so missing from a publisher a
 * deploy behind.
 */
export const payRunDetail = z.object({
  id: ulid,
  by: author,
  payRunId: ulid,
  payRun: payRunRecord.optional(),
});

/**
 * A `Milestone changed` Event's `detail`: its own id, the Author who moved
 * the Milestone's state, its Pay run's id, and the Pay run whole, as
 * `payRunDetail` carries it.
 */
export const milestoneChangedDetail = z.object({
  id: ulid,
  by: author,
  payRunId: ulid,
  payRun: payRunRecord.optional(),
});

/**
 * A `Pay run announced` Event's `detail`: a `Pay run added`'s, but always
 * with the Pay run whole, which is all it's for.
 */
export const payRunAnnouncedDetail = payRunDetail.required({ payRun: true });

/**
 * Track's `Note added` Event's `detail`: its id, the Note's ULID; the
 * Note's Author; and the Pay run's id. Never the Note's text, which stays
 * in Track.
 */
export const payRunNoteAddedDetail = z.object({
  id: ulid,
  by: author,
  payRunId: ulid,
});

/** Something a Files Event names: its id, and its name at the time. */
const named = z.object({ id: ulid, name: z.string() });

/**
 * The two sides of a Transfer or a File request, by the names they had: the
 * Counterparty (`type` is a plain string: `worker`, `account` or
 * `payroll_provider`), the Operations team that has it now, null for none,
 * and the Legal Entity it's about, null for none. Never who's on them: the
 * Inbox asks FGA.
 */
const sides = {
  counterparty: named.extend({ type: z.string() }),
  operationsTeam: named.nullable(),
  legalEntity: named.nullable(),
};

/**
 * What a Files Event says of a Transfer (ADR 0117), once what it's about has
 * happened. Never a title, message, file name, File kind, reason or note,
 * nor that it's a Misdelivery: a receiving side is told from this.
 */
export const transferSummary = z.object({
  /** `out` from our Operations team, `in` from the Counterparty. */
  direction: z.string(),
  ...sides,
  /** The File request it answers, or null. */
  fileRequestId: ulid.nullable(),
  /** How many files it has. */
  fileCount: z.int().positive(),
  /** Its Transfer status, a plain string, such as `available`. */
  status: z.string(),
  sentAt: z.iso.datetime(),
  /** The last day it can be downloaded, in UK time. */
  expiresOn: z.iso.date(),
});

/**
 * What a Files Event says of a File request (ADR 0117), once what it's about
 * has happened. Never its title or the File kinds it asks for.
 */
export const fileRequestSummary = z.object({
  ...sides,
  /** Its status, a plain string: `open`, `completed` or `cancelled`. */
  status: z.string(),
  /** The day it's due, or null for none. */
  dueOn: z.iso.date().nullable(),
  askedAt: z.iso.datetime(),
});

/** One person a Files Event is for: their Auth0 id, and their email now. */
export const filesPerson = z.object({ id: z.string(), email: z.string() });

/**
 * The `detail` of an Event about a Transfer for a whole side, or for
 * Administrators: its own id, who acted (System when nobody did), the
 * Transfer's id, and what may be said of it.
 */
export const transferDetail = z.object({
  id: ulid,
  by: author,
  transferId: ulid,
  transfer: transferSummary,
});

/** A `Transfer refused` Event's `detail`: with who sent it, to be told. */
export const transferRefusedDetail = transferDetail.extend({
  sender: filesPerson,
});

/**
 * A `Transfer recalled` Event's `detail`. `sender` is who sent it, when
 * someone else recalled it, and null otherwise. `toldApart` is the emails
 * on its receiving side who get an Event of their own in place of this one,
 * `Copies to delete`: leave them out.
 */
export const transferRecalledDetail = transferDetail.extend({
  sender: filesPerson.nullable(),
  toldApart: z.array(z.string()),
});

/**
 * A `Copies to delete` Event's `detail`: with the one person on the
 * Transfer's receiving side it asks to delete the copies they downloaded.
 */
export const copiesToDeleteDetail = transferDetail.extend({
  person: filesPerson,
});

/**
 * A `Transfer expiring` Event's `detail`: with who sent it, to be reminded
 * beside its receiving side.
 */
export const transferExpiringDetail = transferDetail.extend({
  sender: filesPerson,
});

/**
 * A `Copies unanswered` Event's `detail`: with the one person it reminds, who
 * is still on the Transfer's receiving side.
 */
export const copiesUnansweredDetail = transferDetail.extend({
  person: filesPerson,
});

/** A `Transfer updated` Event's `detail`: which Transfer, and no more. */
export const transferUpdatedDetail = z.object({
  id: ulid,
  by: author,
  transferId: ulid,
});

/** The `detail` of an Event about a File request, for its Counterparty. */
export const fileRequestDetail = z.object({
  id: ulid,
  by: author,
  fileRequestId: ulid,
  fileRequest: fileRequestSummary,
});

/** A `File request edited` Event's `detail`: with whether its date moved. */
export const fileRequestEditedDetail = fileRequestDetail.extend({
  dueOnMoved: z.boolean(),
});

/**
 * A `File request overdue` Event's `detail`: with whether anything its
 * Counterparty sent answers it, in which case they aren't reminded.
 */
export const fileRequestOverdueDetail = fileRequestDetail.extend({
  answered: z.boolean(),
});

/** A `File request updated` Event's `detail`: which one, and no more. */
export const fileRequestUpdatedDetail = z.object({
  id: ulid,
  by: author,
  fileRequestId: ulid,
});

/**
 * How a Sync ended: every Country done, some failed, or stopped. A new
 * outcome can't be added to a receiver one deploy behind, so it's a new
 * `detail-type`.
 */
export const syncOutcomes = [
  "finished",
  "finished-with-failures",
  "failed",
] as const;

/**
 * Why a failed Sync stopped: HolidayAPI refused our licence or the quota ran
 * out, refused our key, or something else. A reason a receiver doesn't know
 * yet reads as `other`, so one can be added without a new `detail-type`.
 */
export const syncFailureReasons = ["licence", "key-refused", "other"] as const;

/**
 * A `Sync finished` Event's `detail` (ADR 0028): the Sync's own ULID, the
 * User who started it, the year, its outcome, the Holidays it added, updated,
 * dropped and kept (left alone as changed by hand), the Countries done,
 * failed and in all, and for a failed one, why it stopped.
 */
export const syncFinishedDetail = z.object({
  id: ulid,
  by: author,
  year: z.int(),
  outcome: z.enum(syncOutcomes),
  counts: z.object({
    added: z.int().nonnegative(),
    updated: z.int().nonnegative(),
    dropped: z.int().nonnegative(),
    kept: z.int().nonnegative(),
  }),
  countries: z.object({
    done: z.int().nonnegative(),
    failed: z.int().nonnegative(),
    total: z.int().nonnegative(),
  }),
  reason: z.enum(syncFailureReasons).catch("other").optional(),
});

/**
 * A Holiday as a Country-year snapshot carries it (ADR 0055): its name, its
 * date, its Observed date, left out when it's taken on its date, and its
 * Regions, by `@poc/ui`'s codes (`GB-SCT`). No Regions means the whole
 * Country.
 */
export const snapshotHoliday = z.object({
  name: z.string(),
  date: z.iso.date(),
  observed: z.iso.date().optional(),
  regions: z.array(z.string()),
});

/**
 * A Country-year snapshot's `detail` (ADR 0055), as `Holidays changed` and
 * `Holidays announced` carry it: its own ULID, the Country, the year, the
 * Country-year's version, and every Holiday that counts in it, which may be
 * none. A receiver replaces what it holds of the Country-year with it when
 * its version is higher.
 */
export const countryYearSnapshotDetail = z.object({
  id: ulid,
  country: z.string(),
  year: z.int(),
  /**
   * Bumped by every write to the Country-year, from 1; receivers apply only
   * a higher one. 0 is a seeded Copy's, as Entities' seed writes, which any
   * real snapshot replaces.
   */
  version: z.int().nonnegative(),
  holidays: z.array(snapshotHoliday),
});

/**
 * An email as a key, as `Email changed` carries it: trimmed and lowercased,
 * as Novu's subscriber id is (ADR 0021).
 */
export function toEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * The emails of an Account Event's Account members before and after, as
 * keys ({@link toEmailKey}), once each: those whose views of the Account the
 * Event may change (ADR 0062). The members before are the Event's `before`,
 * when they changed, else those after; an Event announced before Accounts
 * had members names none, and a `before` it can't read adds none.
 */
export function accountMemberEmails(
  detail: Pick<AccountDetail, "account" | "before">,
): string[] {
  const before = accountMember.array().safeParse(detail.before?.members);
  const members = [
    ...(detail.account.members ?? []),
    ...(before.success ? before.data : []),
  ];
  return [...new Set(members.map(({ email }) => toEmailKey(email)))];
}

/** An email as a key ({@link toEmailKey}), and an email. */
const emailKey = z.string().transform(toEmailKey).pipe(z.email());

/**
 * An `Email changed` Event's `detail` (ADR 0031): the Email change's own
 * ULID, so a receiver can tell a duplicate, the User's Auth0 `user_id`,
 * their old email `from` and new email `to`, each trimmed and lowercased,
 * and when it was confirmed.
 */
export const emailChangedDetail = z.object({
  id: ulid,
  userId: z.string().min(1),
  from: emailKey,
  to: emailKey,
  at: z.iso.datetime(),
});

/** The kinds of record an Email change can be asked for from. */
export const emailChangeRecordKinds = ["worker", "account"] as const;

/**
 * An `Email change requested` Event's `detail` (ADR 0042): its own ULID, so
 * Settings can tell a duplicate; the record it was asked for from, by kind
 * and id; the Owner's email now, `oldEmail`, and the one asked for,
 * `newEmail`, as typed, for Settings to check; and the asker, `by`.
 */
export const emailChangeRequestedDetail = z.object({
  id: ulid,
  record: z.object({ kind: z.enum(emailChangeRecordKinds), id: ulid }),
  oldEmail: z.string(),
  newEmail: z.string(),
  by: author,
});

/**
 * Why Settings couldn't start an Email change it was asked for (ADR 0042):
 * the new email is malformed, or another User has it (`inUse`); no User
 * has the old email (`noUser`), or more than one has (`ambiguous`); or the
 * User has never signed in, so could never confirm it (`neverSignedIn`).
 * One added later is a new `detail-type`, since a receiver a deploy behind
 * would refuse it.
 */
export const emailChangeRefusalReasons = [
  "malformed",
  "inUse",
  "noUser",
  "ambiguous",
  "neverSignedIn",
] as const;

/**
 * An `Email change refused` Event's `detail` (ADR 0042): the id of the
 * `Email change requested` it answers, which is its own, so a receiver can
 * tell a duplicate; the record it was asked for from, both emails, as
 * asked, the asker, `by`, who is told, and why it was refused.
 */
export const emailChangeRefusedDetail = emailChangeRequestedDetail.extend({
  reason: z.enum(emailChangeRefusalReasons),
});

/**
 * How a User got to a Page view (ADR 0037): opening the Shell at it (or
 * reloading it), arriving through an App's Bridge, the Shell's navigation, an
 * App's Navigation request (`link`), the browser's back or forward across
 * Apps (`history`), or moving inside the App (`app`). One added later is a
 * new `detail-type`, since a receiver a deploy behind would refuse it.
 */
export const pageViewVias = [
  "open",
  "bridge",
  "navigation",
  "link",
  "history",
  "app",
] as const;

/**
 * A `Page viewed` Event's `detail` (ADR 0037), one per revision of a Page
 * view: the Page view's own id, made in the browser, and its `revision`, which
 * a title-only change bumps; the Session's `sid`, the User's `sub` (the
 * Impersonated User's, while impersonating) and the Impersonator's `sub` or
 * null, all from the Shell's own Session; the App's slug, the Location (path,
 * search and hash, credentials redacted), the title and `via`; the browser
 * tab's random id; and `time`, the browser's clock, and `received`, the
 * Shell server's. No names or emails, and no Contract level.
 */
export const pageViewedDetail = z.object({
  id: z.uuid(),
  revision: z.int().positive(),
  sid: z.string().min(1),
  user: z.string().min(1),
  impersonator: z.string().min(1).nullable(),
  app: z.string().min(1),
  location: z.string(),
  title: z.string(),
  via: z.enum(pageViewVias),
  tab: z.string().min(1),
  time: z.iso.datetime(),
  received: z.iso.datetime(),
});

/**
 * A `Session ended` Event's `detail` (ADR 0037): the Event's own id, made
 * where it's sent, so a receiver can tell a duplicate; the Session's `sid`;
 * and when it ended, by the sender's clock. It names no User: Service
 * already knows the Session's from its Page views.
 */
export const sessionEndedDetail = z.object({
  id: z.uuid(),
  sid: z.string().min(1),
  at: z.iso.datetime(),
});

export type Author = z.infer<typeof author>;
export type Before = z.infer<typeof before>;
export type AccountRecord = z.infer<typeof accountRecord>;
/** An Account member, as an Account's Events carry them. */
export type AccountMember = z.infer<typeof accountMember>;
/** A Closure, as an Account's and a Legal Entity's Events carry them. */
export type Closure = z.infer<typeof closure>;
/** A Worked Holiday, as an Account's and a Legal Entity's Events carry them. */
export type WorkedHoliday = z.infer<typeof workedHoliday>;
export type WorkerRecord = z.infer<typeof workerRecord>;
export type LegalEntityRecord = z.infer<typeof legalEntityRecord>;
export type PayGroupRecord = z.infer<typeof payGroupRecord>;
export type AccountDetail = z.infer<typeof accountDetail>;
export type WorkerDetail = z.infer<typeof workerDetail>;
export type LegalEntityDetail = z.infer<typeof legalEntityDetail>;
export type PayGroupDetail = z.infer<typeof payGroupDetail>;
export type OperationsTeamMember = z.infer<typeof operationsTeamMember>;
export type PayrollProviderMember = z.infer<typeof payrollProviderMember>;
export type OverseasBasis = z.infer<typeof overseasBasis>;
export type OperationsTeamRecord = z.infer<typeof operationsTeamRecord>;
export type OperationsTeamDetail = z.infer<typeof operationsTeamDetail>;
export type PayrollProviderRecord = z.infer<typeof payrollProviderRecord>;
export type PayrollProviderDetail = z.infer<typeof payrollProviderDetail>;
export type PayrollProviderMembershipsEndingDetail = z.infer<
  typeof payrollProviderMembershipsEndingDetail
>;
export type OverseasBasisReviewDueDetail = z.infer<
  typeof overseasBasisReviewDueDetail
>;
export type SupplementaryCycleRecord = z.infer<typeof supplementaryCycleRecord>;
export type SupplementaryCycleDetail = z.infer<typeof supplementaryCycleDetail>;
export type OffCycleRecord = z.infer<typeof offCycleRecord>;
export type OffCycleDetail = z.infer<typeof offCycleDetail>;
export type ScheduleMilestone = z.infer<typeof scheduleMilestone>;
export type ScheduleRecord = z.infer<typeof scheduleRecord>;
export type ScheduleDetail = z.infer<typeof scheduleDetail>;
export type WorkingWeekRecord = z.infer<typeof workingWeekRecord>;
export type WorkingWeekDetail = z.infer<typeof workingWeekDetail>;
export type TimeTypeRecord = z.infer<typeof timeTypeRecord>;
export type TimeTypeDetail = z.infer<typeof timeTypeDetail>;
export type TimeOffRecord = z.infer<typeof timeOffRecord>;
export type TimeOffDetail = z.infer<typeof timeOffDetail>;
export type CarryOverExpiringDetail = z.infer<typeof carryOverExpiringDetail>;
export type RequirementNotYetBookedDetail = z.infer<
  typeof requirementNotYetBookedDetail
>;
export type WorkingPatternRecord = z.infer<typeof workingPatternRecord>;
export type WorkingPatternDetail = z.infer<typeof workingPatternDetail>;
export type TimesheetStretch = z.infer<typeof timesheetStretch>;
export type TimesheetDayRecord = z.infer<typeof timesheetDayRecord>;
export type TimesheetDayChangedDetail = z.infer<
  typeof timesheetDayChangedDetail
>;
export type TimesheetMissingDetail = z.infer<typeof timesheetMissingDetail>;
export type WorkerNoteAddedDetail = z.infer<typeof workerNoteAddedDetail>;
export type AccountNoteAddedDetail = z.infer<typeof accountNoteAddedDetail>;
export type PayRunMilestone = z.infer<typeof payRunMilestone>;
export type PayRunRecord = z.infer<typeof payRunRecord>;
export type PayRunDetail = z.infer<typeof payRunDetail>;
export type PayRunAnnouncedDetail = z.infer<typeof payRunAnnouncedDetail>;
export type MilestoneChangedDetail = z.infer<typeof milestoneChangedDetail>;
export type PayRunNoteAddedDetail = z.infer<typeof payRunNoteAddedDetail>;
export type TransferSummary = z.infer<typeof transferSummary>;
export type FileRequestSummary = z.infer<typeof fileRequestSummary>;
export type FilesPerson = z.infer<typeof filesPerson>;
export type TransferDetail = z.infer<typeof transferDetail>;
export type TransferRefusedDetail = z.infer<typeof transferRefusedDetail>;
export type TransferRecalledDetail = z.infer<typeof transferRecalledDetail>;
export type CopiesToDeleteDetail = z.infer<typeof copiesToDeleteDetail>;
export type TransferExpiringDetail = z.infer<typeof transferExpiringDetail>;
export type CopiesUnansweredDetail = z.infer<typeof copiesUnansweredDetail>;
export type FileRequestOverdueDetail = z.infer<typeof fileRequestOverdueDetail>;
export type TransferUpdatedDetail = z.infer<typeof transferUpdatedDetail>;
export type FileRequestDetail = z.infer<typeof fileRequestDetail>;
export type FileRequestEditedDetail = z.infer<typeof fileRequestEditedDetail>;
export type FileRequestUpdatedDetail = z.infer<typeof fileRequestUpdatedDetail>;
export type SyncOutcome = (typeof syncOutcomes)[number];
export type SyncFailureReason = (typeof syncFailureReasons)[number];
export type SyncFinishedDetail = z.infer<typeof syncFinishedDetail>;
export type SnapshotHoliday = z.infer<typeof snapshotHoliday>;
export type CountryYearSnapshotDetail = z.infer<
  typeof countryYearSnapshotDetail
>;
export type EmailChangedDetail = z.infer<typeof emailChangedDetail>;
export type EmailChangeRequestedDetail = z.infer<
  typeof emailChangeRequestedDetail
>;
export type EmailChangeRefusalReason =
  (typeof emailChangeRefusalReasons)[number];
export type EmailChangeRefusedDetail = z.infer<typeof emailChangeRefusedDetail>;
export type PageViewVia = (typeof pageViewVias)[number];
export type PageViewedDetail = z.infer<typeof pageViewedDetail>;
export type SessionEndedDetail = z.infer<typeof sessionEndedDetail>;

/**
 * Fields every record has that say nothing about what changed, never
 * labelled as changed.
 */
type Bookkeeping = "id" | keyof typeof audited;

/**
 * A Worker's changeable fields, labelled as its form labels them, in form
 * order. Each App formats the values itself.
 */
export const workerFields = {
  name: "Name",
  role: "Role",
  accountId: "Account",
  payGroupId: "Pay group",
  location: "Location",
  status: "Status",
  country: "Country",
  region: "Region",
  email: "Email",
  startDate: "Start date",
  serviceDate: "Service date",
  leavingDate: "Leaving date",
} as const satisfies Record<Exclude<keyof WorkerRecord, Bookkeeping>, string>;

/**
 * An Account's changeable fields, labelled as its form labels them, in form
 * order, then its Account members, Closures and Worked Holidays, changed
 * on the Account's page rather than its form. Each App formats the values itself. `owner`, the Owner's
 * name from before Accounts had an Owner email, is no longer one.
 */
export const accountFields = {
  name: "Name",
  ownerEmail: "Owner email",
  plan: "Plan",
  status: "Status",
  country: "Country",
  region: "Region",
  customerSince: "Customer since",
  seats: "Seats",
  members: "Account members",
  closures: "Closures",
  workedHolidays: "Worked Holidays",
} as const satisfies Record<
  Exclude<keyof AccountRecord, Bookkeeping | "owner">,
  string
>;

/** Account's Events' `source`. */
export const accountSource = "poc.account";
/** Worker's Events' `source`. */
export const workerSource = "poc.worker";
/** Holidays' Events' `source`. */
export const holidaysSource = "poc.holidays";
/** Entities' Events' `source` (ADR 0044). */
export const entitiesSource = "poc.entities";
/**
 * The `source`s of a Working week's Events: Holidays, which keeps Working
 * weeks, and Entities, which announced them before it did (ADR 0122).
 */
const workingWeekSources = [entitiesSource, holidaysSource] as const;
/** Time's Events' `source` (ADR 0044). */
export const timeSource = "poc.time";
/** Track's Events' `source` (ADR 0044). */
export const trackSource = "poc.track";
/** Files' Events' `source` (ADR 0117). */
export const filesSource = "poc.files";
/** Settings' Events' `source`. */
export const settingsSource = "poc.settings";
/** The Shell's Events' `source`, which Service's subscriber hears (ADR 0037). */
export const shellSource = "poc.shell";

/** A kind of Event: what happened to a record. */
export type EventKind = "added" | "changed" | "archived" | "restored";

/** Account's Events' `detail-type`s, by kind of Event. */
export const accountDetailTypes = {
  added: "Account added",
  changed: "Account changed",
  archived: "Account archived",
  restored: "Account restored",
} as const satisfies Record<EventKind, string>;

/**
 * An Account announced again, whole, at its current `version`, by `npm run
 * announce`, so that a Copy made after it last changed can be filled (ADR
 * 0045). Only the Apps that keep a Copy of Accounts act on it; it isn't one
 * of Account's record Events.
 */
export const accountAnnouncedDetailType = "Account announced";

/** Entities' Events' `detail-type`s, by kind of Event. */
export const legalEntityDetailTypes = {
  added: "Legal Entity added",
  changed: "Legal Entity changed",
  archived: "Legal Entity archived",
  restored: "Legal Entity restored",
} as const satisfies Record<EventKind, string>;

/**
 * A Legal Entity announced again, whole, at its current `version`, by
 * Entities' `npm run announce`, so that a Copy made after it last changed
 * can be filled (ADR 0045). Not one of the four record Events.
 */
export const legalEntityAnnouncedDetailType = "Legal Entity announced";

/** Entities' Events about a Pay group, by kind of Event. */
export const payGroupDetailTypes = {
  added: "Pay group added",
  changed: "Pay group changed",
  archived: "Pay group archived",
  restored: "Pay group restored",
} as const satisfies Record<EventKind, string>;

/**
 * A Pay group announced again, whole, at its current `version`, by
 * Entities' `npm run announce`, as `Legal Entity announced` is (ADR 0045).
 */
export const payGroupAnnouncedDetailType = "Pay group announced";

/**
 * Events about a Country's Working week, by kind of Event, from Holidays,
 * or from Entities, which kept them before (ADR 0122). A Working week is
 * never Archived: removing one is a change that sets `removed`, and adding
 * it back another.
 */
export const workingWeekDetailTypes = {
  added: "Working week added",
  changed: "Working week changed",
} as const satisfies Partial<Record<EventKind, string>>;

/**
 * A Working week announced again, whole, at its current `version`, by its
 * App's `npm run announce`, as `Legal Entity announced` is (ADR 0045).
 */
export const workingWeekAnnouncedDetailType = "Working week announced";

/** Entities' Events about an Operations team, by kind of Event. */
export const operationsTeamDetailTypes = {
  added: "Operations team added",
  changed: "Operations team changed",
  archived: "Operations team archived",
  restored: "Operations team restored",
} as const satisfies Record<EventKind, string>;

/**
 * An Operations team announced again, whole, at its current `version`, by
 * Entities' `npm run announce`, as `Legal Entity announced` is (ADR 0045).
 */
export const operationsTeamAnnouncedDetailType = "Operations team announced";

/** Entities' Events about a Payroll provider, by kind of Event. */
export const payrollProviderDetailTypes = {
  added: "Payroll provider added",
  changed: "Payroll provider changed",
  archived: "Payroll provider archived",
  restored: "Payroll provider restored",
} as const satisfies Record<EventKind, string>;

/** A Payroll provider announced again, as an Operations team is. */
export const payrollProviderAnnouncedDetailType = "Payroll provider announced";

/**
 * Entities' daily job's reminder that some of a Payroll provider's
 * memberships are about to end, one per Payroll provider, each membership
 * reminded once (ADRs 0074, 0110), for the Inbox to tell Administrators.
 */
export const payrollProviderMembershipsEndingDetailType =
  "Payroll provider memberships ending";

/**
 * Entities' daily job's reminder that a Payroll provider's Overseas basis is
 * due for review, once within 30 days of its review date and again within 7
 * (ADRs 0074, 0118), for the Inbox to tell Administrators.
 */
export const overseasBasisReviewDueDetailType = "Overseas basis review due";

/** Entities' Events about a Supplementary cycle, by kind of Event. */
export const supplementaryCycleDetailTypes = {
  added: "Supplementary cycle added",
  changed: "Supplementary cycle changed",
  archived: "Supplementary cycle archived",
  restored: "Supplementary cycle restored",
} as const satisfies Record<EventKind, string>;

/** A Supplementary cycle announced again, as an Operations team is. */
export const supplementaryCycleAnnouncedDetailType =
  "Supplementary cycle announced";

/** Entities' Events about an Off-cycle, by kind of Event. */
export const offCycleDetailTypes = {
  added: "Off-cycle added",
  changed: "Off-cycle changed",
  archived: "Off-cycle archived",
  restored: "Off-cycle restored",
} as const satisfies Record<EventKind, string>;

/** An Off-cycle announced again, as an Operations team is. */
export const offCycleAnnouncedDetailType = "Off-cycle announced";

/**
 * Entities' Events about a Live Schedule: `Schedule approved` when it's
 * approved, superseding the Pay period's or Off-cycle's earlier one if it
 * had one, and `Schedule announced` when Entities' `npm run announce`
 * publishes it again. There's none for a Draft and none for supersession,
 * which the next version's approval is. Not record Events: a Live
 * Schedule has no `version`.
 */
export const scheduleDetailTypes = {
  approved: "Schedule approved",
  announced: "Schedule announced",
} as const;

/** Time's Events about a Type of Time off, by kind of Event. */
export const timeTypeDetailTypes = {
  added: "Type added",
  changed: "Type changed",
  archived: "Type archived",
  restored: "Type restored",
} as const satisfies Record<EventKind, string>;

/**
 * A Type announced again, whole, at its current `version`, by Time's `npm
 * run announce`, as `Legal Entity announced` is (ADR 0045).
 */
export const timeTypeAnnouncedDetailType = "Type announced";

/**
 * Time's Events about Time off, by kind of Event. Time off is never
 * Archived: deciding, cancelling or correcting it is a change.
 */
export const timeOffDetailTypes = {
  added: "Time off added",
  changed: "Time off changed",
} as const satisfies Partial<Record<EventKind, string>>;

/**
 * Time off announced again, whole, at its current `version`, as `Legal
 * Entity announced` is (ADR 0045).
 */
export const timeOffAnnouncedDetailType = "Time off announced";

/**
 * Time's daily job's reminder that days of a Carry-over are about to
 * Lapse, announced once per Carry-over (ADR 0074), for the Inbox to tell
 * its Worker.
 */
export const carryOverExpiringDetailType = "Carry-over expiring";

/**
 * Time's daily job's reminder that a Requirement's Block is still not
 * booked as the last day it could start inside its Season nears, or some
 * of a total as the last day the rest would fit does, announced
 * once per Requirement per Worker per Leave year, for the Inbox to tell the
 * Worker and their Approvers.
 */
export const requirementNotYetBookedDetailType = "Requirement not yet booked";

/**
 * Time's Events about a Worker's Working pattern, by kind of Event, which
 * the Inbox tells the Worker of.
 */
export const workingPatternDetailTypes = {
  added: "Working pattern added",
  changed: "Working pattern changed",
  removed: "Working pattern removed",
} as const;

/**
 * Each real save of a Timesheet day, by its Worker or an Approver
 * (ADR 0077), for pages to be nudged and the Inbox to tell the Worker.
 */
export const timesheetDayChangedDetailType = "Timesheet day changed";

/**
 * Time's daily job's reminder of a Worker's days newly Missing, one per
 * Worker per run, each day reminded once (ADR 0079), for the Inbox to
 * tell the Worker.
 */
export const timesheetMissingDetailType = "Timesheet missing";

/** Worker's Events' `detail-type`s, by kind of Event. */
export const workerDetailTypes = {
  added: "Worker added",
  changed: "Worker changed",
  archived: "Worker archived",
  restored: "Worker restored",
} as const satisfies Record<EventKind, string>;

/**
 * A Worker announced again, whole, at its current `version`, by Worker's
 * `npm run announce`, as `Account announced` is (ADR 0045), so that a Copy
 * made after it last changed, such as Entities' (ADR 0064), can be filled.
 * Not one of Worker's record Events.
 */
export const workerAnnouncedDetailType = "Worker announced";

/**
 * Track's Events, from its outbox, for its pages to be nudged and, all but
 * a Note added, for other Apps to keep a Copy of the Pay run: a Pay run
 * made from a Live Schedule; one changed, by a later Schedule version
 * (supersession), or by its Off-cycle Archived or Restored, which Cancels
 * or resumes it; a Milestone's state or reason moved; and a Note added to a
 * Pay run. Any other Copy update, or a late older Schedule version,
 * announces nothing.
 */
export const trackDetailTypes = {
  payRunAdded: "Pay run added",
  payRunChanged: "Pay run changed",
  milestoneChanged: "Milestone changed",
  noteAdded: "Note added",
} as const;

/**
 * A Pay run announced again, whole, at its current `version`, by Track's
 * `npm run announce`, as `Account announced` is (ADR 0045), so that a Copy
 * made after it last changed can be filled. Apart from `trackDetailTypes`,
 * as it changes no Pay run, so no page is nudged.
 */
export const payRunAnnouncedDetailType = "Pay run announced";

/**
 * Files' Events about a Transfer or its copies, from its outbox, each named
 * for what happened (ADR 0117). All but `Transfer updated` are for the Inbox
 * to tell someone of, and every one nudges Files' own pages. Who hears each
 * is ADR 0116's.
 */
export const transferDetailTypes = {
  /** Its receiving side can download it. */
  available: "Transfer available",
  /** Instead, for one of a Counterparty's that no Operations team has. */
  arrivedWithNoTeam: "Transfer arrived with no team",
  refused: "Transfer refused",
  /** Recalled once it had been Available. */
  recalled: "Transfer recalled",
  /** Erased while it was Available. */
  erased: "Transfer erased",
  reported: "Transfer reported",
  /** Its sending side says it was right. One that agrees isn't announced so. */
  reportAnswered: "Transfer report answered",
  /** For Administrators alone: its receiving side is never told so. */
  misdelivered: "Transfer became a Misdelivery",
  givenToTeam: "Transfer given to a team",
  /** One for each person who downloaded it and is still on that side. */
  copiesToDelete: "Copies to delete",
  /** Someone can't confirm that they deleted theirs, by whom it's `by`. */
  copiesNotConfirmed: "Copies not confirmed",
  /** Anything else, for Files' own open pages alone. */
  updated: "Transfer updated",
} as const;

/** Files' Events about a File request, as `transferDetailTypes`. */
export const fileRequestDetailTypes = {
  made: "File request made",
  edited: "File request edited",
  cancelled: "File request cancelled",
  /**
   * Anything else, for Files' own open pages alone: Completed, its title
   * erased, or a change to a Transfer that answers it.
   */
  updated: "File request updated",
} as const;

/**
 * Files' hourly job's reminders, each announced once (ADRs 0074, 0116), for
 * the Inbox to tell someone of. Apart from the two above, as a reminder
 * changes no record, so no page is nudged.
 */
export const filesReminderDetailTypes = {
  /** Nothing has answered it, and it's due within 2 days. */
  fileRequestDueSoon: "File request due soon",
  /** Still Open after its due date. */
  fileRequestOverdue: "File request overdue",
  /** Not Collected, and within 7 days of its last. */
  transferExpiring: "Transfer expiring",
  /** Reported 24 hours ago. */
  reportUnanswered: "Transfer report unanswered",
  /** One for each person asked 2 days ago who hasn't answered. */
  copiesUnanswered: "Copies unanswered",
} as const;

/**
 * Worker's and Account's Events about a record's Notes, not the record
 * itself: no Copy, Change or Notification comes of them, only a Nudge for
 * the record's open pages.
 */
export const noteDetailTypes = {
  workerNoteAdded: "Worker note added",
  accountNoteAdded: "Account note added",
} as const;

/**
 * Holidays' Events' `detail-type`s: a Sync finished (ADR 0028), and a
 * Country-year's snapshot (ADR 0055), after a write to it (`Holidays
 * changed`) or announced again by `npm run announce` to fill a Copy
 * (`Holidays announced`, ADR 0045).
 */
export const holidaysDetailTypes = {
  syncFinished: "Sync finished",
  holidaysChanged: "Holidays changed",
  holidaysAnnounced: "Holidays announced",
} as const;

/**
 * The `reason` an App's History gives a Change it made for an `Email
 * changed` Event, moving an Owner email by System (ADR 0031).
 */
export const emailChangeReason = "Email change";

/** Settings' Events' `detail-type`s. */
export const settingsDetailTypes = {
  emailChanged: "Email changed",
  emailChangeRefused: "Email change refused",
} as const;

/**
 * The `detail-type`s both owning Apps, Worker and Account, announce, each
 * from its own `source`: asking Settings to start an Email change for a
 * record's Owner (ADR 0042).
 */
export const owningAppDetailTypes = {
  emailChangeRequested: "Email change requested",
} as const;

/**
 * The Shell's Events' `detail-type`s (ADR 0037). Settings sends `Session
 * ended` too, under the Shell's `source`: see {@link SessionEndedEvent}.
 */
export const shellDetailTypes = {
  pageViewed: "Page viewed",
  sessionEnded: "Session ended",
} as const;

export type AccountDetailType =
  (typeof accountDetailTypes)[keyof typeof accountDetailTypes];
export type WorkerDetailType =
  (typeof workerDetailTypes)[keyof typeof workerDetailTypes];
export type LegalEntityDetailType =
  (typeof legalEntityDetailTypes)[keyof typeof legalEntityDetailTypes];
export type PayGroupDetailType =
  (typeof payGroupDetailTypes)[keyof typeof payGroupDetailTypes];
export type WorkingWeekDetailType =
  (typeof workingWeekDetailTypes)[keyof typeof workingWeekDetailTypes];
export type TimeTypeDetailType =
  (typeof timeTypeDetailTypes)[keyof typeof timeTypeDetailTypes];
export type TimeOffDetailType =
  (typeof timeOffDetailTypes)[keyof typeof timeOffDetailTypes];
export type WorkingPatternDetailType =
  (typeof workingPatternDetailTypes)[keyof typeof workingPatternDetailTypes];

/** An Event Account announces. */
export type AccountEvent = {
  source: typeof accountSource;
  detailType: AccountDetailType;
  detail: AccountDetail;
};

/** The Event `npm run announce` publishes for each Account (ADR 0045). */
export type AccountAnnouncedEvent = {
  source: typeof accountSource;
  detailType: typeof accountAnnouncedDetailType;
  detail: AccountDetail;
};

/** An Event Entities announces about a Legal Entity (ADR 0044). */
export type LegalEntityEvent = {
  source: typeof entitiesSource;
  detailType: LegalEntityDetailType;
  detail: LegalEntityDetail;
};

/** The Event Entities' `npm run announce` publishes for each Legal Entity. */
export type LegalEntityAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof legalEntityAnnouncedDetailType;
  detail: LegalEntityDetail;
};

/** An Event Entities announces about a Pay group. */
export type PayGroupEvent = {
  source: typeof entitiesSource;
  detailType: PayGroupDetailType;
  detail: PayGroupDetail;
};

/** The Event Entities' `npm run announce` publishes for each Pay group. */
export type PayGroupAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof payGroupAnnouncedDetailType;
  detail: PayGroupDetail;
};

/** An Event Entities announces about an Operations team. */
export type OperationsTeamEvent = {
  source: typeof entitiesSource;
  detailType: (typeof operationsTeamDetailTypes)[EventKind];
  detail: OperationsTeamDetail;
};

/** The Event Entities' `npm run announce` publishes for each Operations team. */
export type OperationsTeamAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof operationsTeamAnnouncedDetailType;
  detail: OperationsTeamDetail;
};

/** An Event Entities announces about a Payroll provider. */
export type PayrollProviderEvent = {
  source: typeof entitiesSource;
  detailType: (typeof payrollProviderDetailTypes)[EventKind];
  detail: PayrollProviderDetail;
};

/** The Event Entities' `npm run announce` publishes for each Payroll provider. */
export type PayrollProviderAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof payrollProviderAnnouncedDetailType;
  detail: PayrollProviderDetail;
};

/** The Event Entities' daily job announces of memberships about to end (ADR 0110). */
export type PayrollProviderMembershipsEndingEvent = {
  source: typeof entitiesSource;
  detailType: typeof payrollProviderMembershipsEndingDetailType;
  detail: PayrollProviderMembershipsEndingDetail;
};

/** The Event Entities' daily job announces of an Overseas basis due for review (ADR 0118). */
export type OverseasBasisReviewDueEvent = {
  source: typeof entitiesSource;
  detailType: typeof overseasBasisReviewDueDetailType;
  detail: OverseasBasisReviewDueDetail;
};

/** An Event Entities announces about a Supplementary cycle. */
export type SupplementaryCycleEvent = {
  source: typeof entitiesSource;
  detailType: (typeof supplementaryCycleDetailTypes)[EventKind];
  detail: SupplementaryCycleDetail;
};

/** The Event Entities' `npm run announce` publishes for each Supplementary cycle. */
export type SupplementaryCycleAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof supplementaryCycleAnnouncedDetailType;
  detail: SupplementaryCycleDetail;
};

/** An Event Entities announces about an Off-cycle. */
export type OffCycleEvent = {
  source: typeof entitiesSource;
  detailType: (typeof offCycleDetailTypes)[EventKind];
  detail: OffCycleDetail;
};

/** The Event Entities' `npm run announce` publishes for each Off-cycle. */
export type OffCycleAnnouncedEvent = {
  source: typeof entitiesSource;
  detailType: typeof offCycleAnnouncedDetailType;
  detail: OffCycleDetail;
};

/** An Event Entities announces about a Live Schedule. */
export type ScheduleEvent = {
  source: typeof entitiesSource;
  detailType: (typeof scheduleDetailTypes)[keyof typeof scheduleDetailTypes];
  detail: ScheduleDetail;
};

/** An Event Holidays or Entities announces about a Working week (ADR 0122). */
export type WorkingWeekEvent = {
  source: (typeof workingWeekSources)[number];
  detailType: WorkingWeekDetailType;
  detail: WorkingWeekDetail;
};

/** The Event its App's `npm run announce` publishes for each Working week. */
export type WorkingWeekAnnouncedEvent = {
  source: (typeof workingWeekSources)[number];
  detailType: typeof workingWeekAnnouncedDetailType;
  detail: WorkingWeekDetail;
};

/** An Event Time announces about a Type of Time off (ADR 0044). */
export type TimeTypeEvent = {
  source: typeof timeSource;
  detailType: TimeTypeDetailType;
  detail: TimeTypeDetail;
};

/** The Event Time's `npm run announce` publishes for each Type. */
export type TimeTypeAnnouncedEvent = {
  source: typeof timeSource;
  detailType: typeof timeTypeAnnouncedDetailType;
  detail: TimeTypeDetail;
};

/** An Event Time announces about Time off (ADR 0044). */
export type TimeOffEvent = {
  source: typeof timeSource;
  detailType: TimeOffDetailType;
  detail: TimeOffDetail;
};

/** The Event Time publishes for Time off announced again (ADR 0045). */
export type TimeOffAnnouncedEvent = {
  source: typeof timeSource;
  detailType: typeof timeOffAnnouncedDetailType;
  detail: TimeOffDetail;
};

/** The Event Time's daily job announces to remind a Worker (ADR 0074). */
export type CarryOverExpiringEvent = {
  source: typeof timeSource;
  detailType: typeof carryOverExpiringDetailType;
  detail: CarryOverExpiringDetail;
};

/**
 * The Event Time's daily job announces to remind a Worker and their
 * Approvers of a Requirement not yet booked.
 */
export type RequirementNotYetBookedEvent = {
  source: typeof timeSource;
  detailType: typeof requirementNotYetBookedDetailType;
  detail: RequirementNotYetBookedDetail;
};

/**
 * An Event Time announces about a Worker's Working pattern, added, changed
 * or removed, for the Inbox to tell the Worker.
 */
export type WorkingPatternEvent = {
  source: typeof timeSource;
  detailType: WorkingPatternDetailType;
  detail: WorkingPatternDetail;
};

/** The Event Time announces for each real save of a Timesheet day. */
export type TimesheetDayChangedEvent = {
  source: typeof timeSource;
  detailType: typeof timesheetDayChangedDetailType;
  detail: TimesheetDayChangedDetail;
};

/** The Event Time's daily job announces to remind a Worker of Missing days (ADR 0079). */
export type TimesheetMissingEvent = {
  source: typeof timeSource;
  detailType: typeof timesheetMissingDetailType;
  detail: TimesheetMissingDetail;
};

/**
 * Every Event Time announces: about a Type, Time off, a Working pattern
 * or a Timesheet day, or one announced again, or a Carry-over about to
 * expire, or a Requirement not yet booked, or Missing days. None is a record Event
 * (`isRecordEvent`): no App keeps a Copy of them.
 */
export type TimeEvent =
  | TimeTypeEvent
  | TimeTypeAnnouncedEvent
  | TimeOffEvent
  | TimeOffAnnouncedEvent
  | CarryOverExpiringEvent
  | RequirementNotYetBookedEvent
  | WorkingPatternEvent
  | TimesheetDayChangedEvent
  | TimesheetMissingEvent;

/** An Event Worker announces. */
export type WorkerEvent = {
  source: typeof workerSource;
  detailType: WorkerDetailType;
  detail: WorkerDetail;
};

/** The Event Worker's `npm run announce` publishes for each Worker. */
export type WorkerAnnouncedEvent = {
  source: typeof workerSource;
  detailType: typeof workerAnnouncedDetailType;
  detail: WorkerDetail;
};

/** The Event Worker announces when a Note is added to a Worker. */
export type WorkerNoteAddedEvent = {
  source: typeof workerSource;
  detailType: typeof noteDetailTypes.workerNoteAdded;
  detail: WorkerNoteAddedDetail;
};

/** The Event Account announces when a Note is added to an Account. */
export type AccountNoteAddedEvent = {
  source: typeof accountSource;
  detailType: typeof noteDetailTypes.accountNoteAdded;
  detail: AccountNoteAddedDetail;
};

/** A Pay run made, or superseded, by Track. */
export type PayRunEvent = {
  source: typeof trackSource;
  detailType:
    typeof trackDetailTypes.payRunAdded | typeof trackDetailTypes.payRunChanged;
  detail: PayRunDetail;
};

/** The Event Track's `npm run announce` publishes for each Pay run. */
export type PayRunAnnouncedEvent = {
  source: typeof trackSource;
  detailType: typeof payRunAnnouncedDetailType;
  detail: PayRunAnnouncedDetail;
};

/** A Milestone's state moved on a Pay run. */
export type MilestoneChangedEvent = {
  source: typeof trackSource;
  detailType: typeof trackDetailTypes.milestoneChanged;
  detail: MilestoneChangedDetail;
};

/** A Note added to a Pay run. */
export type PayRunNoteAddedEvent = {
  source: typeof trackSource;
  detailType: typeof trackDetailTypes.noteAdded;
  detail: PayRunNoteAddedDetail;
};

/**
 * Every Event Track announces. None is a record Event (`isRecordEvent`),
 * though all but a Note added may carry the Pay run whole, for a Copy.
 */
export type TrackEvent =
  | PayRunEvent
  | PayRunAnnouncedEvent
  | MilestoneChangedEvent
  | PayRunNoteAddedEvent;

/** The names of `transferDetailTypes` whose Events carry `transferDetail`. */
export type TransferHappening = Exclude<
  keyof typeof transferDetailTypes,
  "refused" | "recalled" | "copiesToDelete" | "updated"
>;

/** An Event Files announces about a Transfer or its copies. */
export type TransferEvent = { source: typeof filesSource } & (
  | {
      detailType: (typeof transferDetailTypes)[TransferHappening];
      detail: TransferDetail;
    }
  | {
      detailType: typeof transferDetailTypes.refused;
      detail: TransferRefusedDetail;
    }
  | {
      detailType: typeof transferDetailTypes.recalled;
      detail: TransferRecalledDetail;
    }
  | {
      detailType: typeof transferDetailTypes.copiesToDelete;
      detail: CopiesToDeleteDetail;
    }
  | {
      detailType: typeof transferDetailTypes.updated;
      detail: TransferUpdatedDetail;
    }
);

/** An Event Files announces about a File request. */
export type FileRequestEvent = { source: typeof filesSource } & (
  | {
      detailType:
        | typeof fileRequestDetailTypes.made
        | typeof fileRequestDetailTypes.cancelled;
      detail: FileRequestDetail;
    }
  | {
      detailType: typeof fileRequestDetailTypes.edited;
      detail: FileRequestEditedDetail;
    }
  | {
      detailType: typeof fileRequestDetailTypes.updated;
      detail: FileRequestUpdatedDetail;
    }
);

/** An Event Files' hourly job announces to remind someone (ADR 0074). */
export type FilesReminderEvent = { source: typeof filesSource } & (
  | {
      detailType: typeof filesReminderDetailTypes.fileRequestDueSoon;
      detail: FileRequestDetail;
    }
  | {
      detailType: typeof filesReminderDetailTypes.fileRequestOverdue;
      detail: FileRequestOverdueDetail;
    }
  | {
      detailType: typeof filesReminderDetailTypes.transferExpiring;
      detail: TransferExpiringDetail;
    }
  | {
      detailType: typeof filesReminderDetailTypes.reportUnanswered;
      detail: TransferDetail;
    }
  | {
      detailType: typeof filesReminderDetailTypes.copiesUnanswered;
      detail: CopiesUnansweredDetail;
    }
);

/**
 * Every Event Files announces. None is a record Event (`isRecordEvent`), and
 * none carries enough for a Copy (ADR 0117).
 */
export type FilesEvent = TransferEvent | FileRequestEvent | FilesReminderEvent;

/** An Event about a Note added to a Worker or an Account. */
export type NoteAddedEvent = WorkerNoteAddedEvent | AccountNoteAddedEvent;

/** The Event Holidays announces when a Sync finishes (ADR 0028). */
export type HolidaysEvent = {
  source: typeof holidaysSource;
  detailType: typeof holidaysDetailTypes.syncFinished;
  detail: SyncFinishedDetail;
};

/**
 * A Country-year's snapshot, which Holidays announces from its outbox after
 * every write to the Country-year, or again by `npm run announce`, for
 * Entities to replace its Copy of the Country-year with (ADR 0055). Not a
 * record Event: its grain is the Country-year, not a Holiday.
 */
export type CountryYearSnapshotEvent = {
  source: typeof holidaysSource;
  detailType:
    | typeof holidaysDetailTypes.holidaysChanged
    | typeof holidaysDetailTypes.holidaysAnnounced;
  detail: CountryYearSnapshotDetail;
};

/**
 * The Event Settings announces once a User confirms an Email change, for
 * each App to move what it keys by the old email to the new (ADR 0031).
 */
export type EmailChangedEvent = {
  source: typeof settingsSource;
  detailType: typeof settingsDetailTypes.emailChanged;
  detail: EmailChangedDetail;
};

/**
 * The Event Worker or Account announces, after asking FGA, when whoever
 * may change a record's Owner email says the new one is the Same person's
 * (ADR 0042), for Settings to start an Email change for them. Not a Change.
 */
export type EmailChangeRequestedEvent = {
  source: typeof workerSource | typeof accountSource;
  detailType: typeof owningAppDetailTypes.emailChangeRequested;
  detail: EmailChangeRequestedDetail;
};

/**
 * The Event Settings announces when it can't start an Email change Worker
 * or Account asked for, for the Inbox to tell the asker why (ADR 0042).
 */
export type EmailChangeRefusedEvent = {
  source: typeof settingsSource;
  detailType: typeof settingsDetailTypes.emailChangeRefused;
  detail: EmailChangeRefusedDetail;
};

/**
 * The Event the Shell's server puts on the Bus for each revision of a Page
 * view, for Service to keep in its Trails (ADR 0037).
 */
export type PageViewedEvent = {
  source: typeof shellSource;
  detailType: typeof shellDetailTypes.pageViewed;
  detail: PageViewedDetail;
};

/**
 * The Event put on the Bus, best-effort, when a Session is recorded as
 * ended: by the Shell's server at sign-out, and by Settings when an Email
 * change ends the Session (ADR 0037). Service keeps when, against the
 * `sid`, to tell a signed-out Session from an expired one.
 *
 * It carries the Shell's `source` whoever sends it. The Session is the one
 * the Shell's Trails are keyed by, `detailSchemas` gives each `detail-type`
 * one `source`, and only Service's rule names `poc.shell`: under
 * `poc.settings` it would reach every App that hears `Email changed`.
 */
export type SessionEndedEvent = {
  source: typeof shellSource;
  detailType: typeof shellDetailTypes.sessionEnded;
  detail: SessionEndedDetail;
};

/**
 * Every Event about an owning App's record, an Account or a Worker, told
 * apart by `source`, then `detailType`: those that make Changes Owners are
 * told of. Holidays' and Settings' are apart, as `HolidaysEvent` and
 * `EmailChangedEvent`: no Copy is kept of a Sync or an Email change. So
 * are a record's Notes', as `NoteAddedEvent`: no Copy is kept of a Note.
 */
export type Event = AccountEvent | WorkerEvent;

/**
 * Every Event about a record that a Copy is kept of: an owning App's, and
 * Entities' about a Legal Entity, which Account and Worker keep Copies of
 * (ADR 0044), a Pay group, which Worker keeps a Copy of, or a Working
 * week, which Entities and Time keep Copies of (ADR 0122), but which tell
 * nobody.
 */
export type RecordEvent =
  | Event
  | LegalEntityEvent
  | PayGroupEvent
  | WorkingWeekEvent
  | OperationsTeamEvent
  | PayrollProviderEvent
  | SupplementaryCycleEvent
  | OffCycleEvent;

/**
 * Every Event Entities announces: about one of its records, or one
 * announced again, or a reminder about a Payroll provider: its memberships
 * about to end, or its Overseas basis due for review.
 */
export type EntitiesEvent =
  | LegalEntityEvent
  | LegalEntityAnnouncedEvent
  | PayGroupEvent
  | PayGroupAnnouncedEvent
  | WorkingWeekEvent
  | WorkingWeekAnnouncedEvent
  | OperationsTeamEvent
  | OperationsTeamAnnouncedEvent
  | PayrollProviderEvent
  | PayrollProviderAnnouncedEvent
  | PayrollProviderMembershipsEndingEvent
  | OverseasBasisReviewDueEvent
  | SupplementaryCycleEvent
  | SupplementaryCycleAnnouncedEvent
  | OffCycleEvent
  | OffCycleAnnouncedEvent
  | ScheduleEvent;

/**
 * Every Event an owning App, Worker or Account, announces: about its
 * records, about their Notes, or asking Settings for an Owner's Email
 * change.
 */
export type OwningAppEvent = Event | NoteAddedEvent | EmailChangeRequestedEvent;

/** Every Event anything puts on the platform's Bus. */
export type BusEvent =
  | Event
  | AccountAnnouncedEvent
  | WorkerAnnouncedEvent
  | LegalEntityEvent
  | LegalEntityAnnouncedEvent
  | PayGroupEvent
  | PayGroupAnnouncedEvent
  | WorkingWeekEvent
  | WorkingWeekAnnouncedEvent
  | OperationsTeamEvent
  | OperationsTeamAnnouncedEvent
  | PayrollProviderEvent
  | PayrollProviderAnnouncedEvent
  | PayrollProviderMembershipsEndingEvent
  | OverseasBasisReviewDueEvent
  | SupplementaryCycleEvent
  | SupplementaryCycleAnnouncedEvent
  | OffCycleEvent
  | OffCycleAnnouncedEvent
  | ScheduleEvent
  | TimeEvent
  | TrackEvent
  | FilesEvent
  | NoteAddedEvent
  | HolidaysEvent
  | CountryYearSnapshotEvent
  | EmailChangedEvent
  | EmailChangeRequestedEvent
  | EmailChangeRefusedEvent
  | PageViewedEvent
  | SessionEndedEvent;

/** What happened in `event`, from its `detailType`: `Account archived` → `archived`. */
export function eventKind(event: Event): EventKind {
  const detailTypes: Record<EventKind, string> =
    event.source === accountSource ? accountDetailTypes : workerDetailTypes;
  const kinds = Object.keys(detailTypes) as EventKind[];
  return kinds.find((kind) => detailTypes[kind] === event.detailType)!;
}

/**
 * Each record `source`'s `detail-type`s, one set for each kind of record
 * it announces. Working weeks, which have no `archived` or `restored`, are
 * announced by Entities and Holidays (ADR 0122).
 */
const recordDetailTypes: Record<
  RecordEvent["source"],
  Partial<Record<EventKind, string>>[]
> = {
  [accountSource]: [accountDetailTypes],
  [workerSource]: [workerDetailTypes],
  [entitiesSource]: [
    legalEntityDetailTypes,
    payGroupDetailTypes,
    workingWeekDetailTypes,
    operationsTeamDetailTypes,
    payrollProviderDetailTypes,
    supplementaryCycleDetailTypes,
    offCycleDetailTypes,
  ],
  [holidaysSource]: [workingWeekDetailTypes],
};

/**
 * Whether `event` is about a record, an Account, a Worker, a Legal Entity,
 * a Pay group or a Working week, say: not a Sync, a Country-year's snapshot
 * or an Email change, nor about a record's Note, nor a record announced
 * again.
 */
export function isRecordEvent(event: BusEvent): event is RecordEvent {
  const detailTypes: Partial<Record<EventKind, string>>[] = Object.hasOwn(
    recordDetailTypes,
    event.source,
  )
    ? recordDetailTypes[event.source as RecordEvent["source"]]
    : [];
  return detailTypes.some((each) =>
    Object.values(each).includes(event.detailType),
  );
}

/**
 * Whether `event` is about an owning App's record, an Account or a Worker:
 * a record Event but Entities' and Holidays', which tell no Owner.
 */
export function isOwningAppRecordEvent(event: BusEvent): event is Event {
  return (
    isRecordEvent(event) &&
    (event.source === accountSource || event.source === workerSource)
  );
}

/**
 * Whether `event` is an Account or a Worker announced again (ADR 0045),
 * from its `source` and `detailType` alone: an envelope off the Bus will
 * do. It changes no record, only fills a Copy.
 */
export function isOwningAppAnnouncedEvent(event: {
  source: string;
  detailType: string;
}): event is AccountAnnouncedEvent | WorkerAnnouncedEvent {
  return (
    (event.source === accountSource &&
      event.detailType === accountAnnouncedDetailType) ||
    (event.source === workerSource &&
      event.detailType === workerAnnouncedDetailType)
  );
}

/**
 * Whether `event` is one of Entities' five about a Legal Entity: its four
 * record Events, or `Legal Entity announced`.
 */
export function isLegalEntityEvent(
  event: BusEvent,
): event is LegalEntityEvent | LegalEntityAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    legalEntityDetailTypes,
    legalEntityAnnouncedDetailType,
  );
}

/**
 * Whether `event` is one of Entities' five about a Pay group: its four
 * record Events, or `Pay group announced`.
 */
export function isPayGroupEvent(
  event: BusEvent,
): event is PayGroupEvent | PayGroupAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    payGroupDetailTypes,
    payGroupAnnouncedDetailType,
  );
}

/**
 * Whether `event` is one of the three about a Working week, from Holidays or
 * Entities (ADR 0122): its two record Events, or `Working week announced`.
 */
export function isWorkingWeekEvent(
  event: BusEvent,
): event is WorkingWeekEvent | WorkingWeekAnnouncedEvent {
  return (
    workingWeekSources.some((source) => source === event.source) &&
    [
      workingWeekAnnouncedDetailType,
      ...Object.values<string>(workingWeekDetailTypes),
    ].includes(event.detailType)
  );
}

/**
 * Whether `event` is one of Entities' five about an Operations team: its
 * four record Events, or `Operations team announced`.
 */
export function isOperationsTeamEvent(
  event: BusEvent,
): event is OperationsTeamEvent | OperationsTeamAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    operationsTeamDetailTypes,
    operationsTeamAnnouncedDetailType,
  );
}

/** Whether `event` is one of Entities' five about a Payroll provider. */
export function isPayrollProviderEvent(
  event: BusEvent,
): event is PayrollProviderEvent | PayrollProviderAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    payrollProviderDetailTypes,
    payrollProviderAnnouncedDetailType,
  );
}

/** Whether `event` is one of Entities' five about a Supplementary cycle. */
export function isSupplementaryCycleEvent(
  event: BusEvent,
): event is SupplementaryCycleEvent | SupplementaryCycleAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    supplementaryCycleDetailTypes,
    supplementaryCycleAnnouncedDetailType,
  );
}

/** Whether `event` is one of Entities' five about an Off-cycle. */
export function isOffCycleEvent(
  event: BusEvent,
): event is OffCycleEvent | OffCycleAnnouncedEvent {
  return isEntitiesEventOf(
    event,
    offCycleDetailTypes,
    offCycleAnnouncedDetailType,
  );
}

/** Whether `event` is `Schedule approved` or `Schedule announced`. */
export function isScheduleEvent(event: BusEvent): event is ScheduleEvent {
  return (
    event.source === entitiesSource &&
    Object.values<string>(scheduleDetailTypes).includes(event.detailType)
  );
}

/**
 * Whether `event` is one of Track's about a Pay run itself, which a Copy
 * can be kept of: `Pay run added`, `Pay run changed`, `Milestone changed` or
 * `Pay run announced`, but never a Note added to one.
 */
export function isPayRunEvent(
  event: BusEvent,
): event is PayRunEvent | MilestoneChangedEvent | PayRunAnnouncedEvent {
  return (
    event.source === trackSource &&
    event.detailType !== trackDetailTypes.noteAdded
  );
}

/**
 * Whether `event` is Entities' and has one of a record's `detailTypes` or
 * its `announced` one.
 */
function isEntitiesEventOf(
  event: BusEvent,
  detailTypes: Record<string, string>,
  announced: string,
) {
  return (
    event.source === entitiesSource &&
    [announced, ...Object.values(detailTypes)].includes(event.detailType)
  );
}

/**
 * Whether `event` is about a Note added to a Worker or an Account, from its
 * `source` and `detailType` alone: an envelope off the Bus will do.
 */
export function isNoteAddedEvent(event: {
  source: string;
  detailType: string;
}): event is NoteAddedEvent {
  return (
    (event.source === workerSource &&
      event.detailType === noteDetailTypes.workerNoteAdded) ||
    (event.source === accountSource &&
      event.detailType === noteDetailTypes.accountNoteAdded)
  );
}

/** Files' part of `detailSchemas`. */
const filesSchemas = {
  [transferDetailTypes.available]: ofFiles(transferDetail),
  [transferDetailTypes.arrivedWithNoTeam]: ofFiles(transferDetail),
  [transferDetailTypes.refused]: ofFiles(transferRefusedDetail),
  [transferDetailTypes.recalled]: ofFiles(transferRecalledDetail),
  [transferDetailTypes.erased]: ofFiles(transferDetail),
  [transferDetailTypes.reported]: ofFiles(transferDetail),
  [transferDetailTypes.reportAnswered]: ofFiles(transferDetail),
  [transferDetailTypes.misdelivered]: ofFiles(transferDetail),
  [transferDetailTypes.givenToTeam]: ofFiles(transferDetail),
  [transferDetailTypes.copiesToDelete]: ofFiles(copiesToDeleteDetail),
  [transferDetailTypes.copiesNotConfirmed]: ofFiles(transferDetail),
  [transferDetailTypes.updated]: ofFiles(transferUpdatedDetail),
  [fileRequestDetailTypes.made]: ofFiles(fileRequestDetail),
  [fileRequestDetailTypes.edited]: ofFiles(fileRequestEditedDetail),
  [fileRequestDetailTypes.cancelled]: ofFiles(fileRequestDetail),
  [fileRequestDetailTypes.updated]: ofFiles(fileRequestUpdatedDetail),
  [filesReminderDetailTypes.fileRequestDueSoon]: ofFiles(fileRequestDetail),
  [filesReminderDetailTypes.fileRequestOverdue]: ofFiles(
    fileRequestOverdueDetail,
  ),
  [filesReminderDetailTypes.transferExpiring]: ofFiles(transferExpiringDetail),
  [filesReminderDetailTypes.reportUnanswered]: ofFiles(transferDetail),
  [filesReminderDetailTypes.copiesUnanswered]: ofFiles(copiesUnansweredDetail),
};

function ofFiles<Schema extends z.ZodType>(schema: Schema) {
  return { source: filesSource, schema };
}

/**
 * Each known `detail-type`'s `source`, or `source`s for one more than one
 * App announces, and the schema its `detail` must pass, for a receiver to
 * validate what arrives.
 */
export const detailSchemas = {
  ...forEach(accountDetailTypes, accountSource, accountDetail),
  ...forEach(workerDetailTypes, workerSource, workerDetail),
  ...forEach(legalEntityDetailTypes, entitiesSource, legalEntityDetail),
  ...forEach(payGroupDetailTypes, entitiesSource, payGroupDetail),
  ...forEach(workingWeekDetailTypes, workingWeekSources, workingWeekDetail),
  [accountAnnouncedDetailType]: {
    source: accountSource,
    schema: accountDetail,
  },
  [workerAnnouncedDetailType]: {
    source: workerSource,
    schema: workerDetail,
  },
  [legalEntityAnnouncedDetailType]: {
    source: entitiesSource,
    schema: legalEntityDetail,
  },
  [payGroupAnnouncedDetailType]: {
    source: entitiesSource,
    schema: payGroupDetail,
  },
  [workingWeekAnnouncedDetailType]: {
    source: workingWeekSources,
    schema: workingWeekDetail,
  },
  ...forEach(operationsTeamDetailTypes, entitiesSource, operationsTeamDetail),
  [operationsTeamAnnouncedDetailType]: {
    source: entitiesSource,
    schema: operationsTeamDetail,
  },
  ...forEach(payrollProviderDetailTypes, entitiesSource, payrollProviderDetail),
  [payrollProviderAnnouncedDetailType]: {
    source: entitiesSource,
    schema: payrollProviderDetail,
  },
  [payrollProviderMembershipsEndingDetailType]: {
    source: entitiesSource,
    schema: payrollProviderMembershipsEndingDetail,
  },
  [overseasBasisReviewDueDetailType]: {
    source: entitiesSource,
    schema: overseasBasisReviewDueDetail,
  },
  ...forEach(
    supplementaryCycleDetailTypes,
    entitiesSource,
    supplementaryCycleDetail,
  ),
  [supplementaryCycleAnnouncedDetailType]: {
    source: entitiesSource,
    schema: supplementaryCycleDetail,
  },
  ...forEach(offCycleDetailTypes, entitiesSource, offCycleDetail),
  [offCycleAnnouncedDetailType]: {
    source: entitiesSource,
    schema: offCycleDetail,
  },
  ...Object.fromEntries(
    Object.values(scheduleDetailTypes).map((detailType) => [
      detailType,
      { source: entitiesSource, schema: scheduleDetail },
    ]),
  ),
  ...forEach(timeTypeDetailTypes, timeSource, timeTypeDetail),
  [timeTypeAnnouncedDetailType]: {
    source: timeSource,
    schema: timeTypeDetail,
  },
  ...forEach(timeOffDetailTypes, timeSource, timeOffDetail),
  [timeOffAnnouncedDetailType]: {
    source: timeSource,
    schema: timeOffDetail,
  },
  [carryOverExpiringDetailType]: {
    source: timeSource,
    schema: carryOverExpiringDetail,
  },
  [requirementNotYetBookedDetailType]: {
    source: timeSource,
    schema: requirementNotYetBookedDetail,
  },
  ...Object.fromEntries(
    Object.values(workingPatternDetailTypes).map((detailType) => [
      detailType,
      { source: timeSource, schema: workingPatternDetail },
    ]),
  ),
  [timesheetDayChangedDetailType]: {
    source: timeSource,
    schema: timesheetDayChangedDetail,
  },
  [timesheetMissingDetailType]: {
    source: timeSource,
    schema: timesheetMissingDetail,
  },
  [trackDetailTypes.payRunAdded]: {
    source: trackSource,
    schema: payRunDetail,
  },
  [trackDetailTypes.payRunChanged]: {
    source: trackSource,
    schema: payRunDetail,
  },
  [payRunAnnouncedDetailType]: {
    source: trackSource,
    schema: payRunAnnouncedDetail,
  },
  [trackDetailTypes.milestoneChanged]: {
    source: trackSource,
    schema: milestoneChangedDetail,
  },
  [trackDetailTypes.noteAdded]: {
    source: trackSource,
    schema: payRunNoteAddedDetail,
  },
  ...filesSchemas,
  [noteDetailTypes.workerNoteAdded]: {
    source: workerSource,
    schema: workerNoteAddedDetail,
  },
  [noteDetailTypes.accountNoteAdded]: {
    source: accountSource,
    schema: accountNoteAddedDetail,
  },
  [holidaysDetailTypes.syncFinished]: {
    source: holidaysSource,
    schema: syncFinishedDetail,
  },
  [holidaysDetailTypes.holidaysChanged]: {
    source: holidaysSource,
    schema: countryYearSnapshotDetail,
  },
  [holidaysDetailTypes.holidaysAnnounced]: {
    source: holidaysSource,
    schema: countryYearSnapshotDetail,
  },
  [settingsDetailTypes.emailChanged]: {
    source: settingsSource,
    schema: emailChangedDetail,
  },
  [owningAppDetailTypes.emailChangeRequested]: {
    source: [workerSource, accountSource] as const,
    schema: emailChangeRequestedDetail,
  },
  [settingsDetailTypes.emailChangeRefused]: {
    source: settingsSource,
    schema: emailChangeRefusedDetail,
  },
  [shellDetailTypes.pageViewed]: {
    source: shellSource,
    schema: pageViewedDetail,
  },
  [shellDetailTypes.sessionEnded]: {
    source: shellSource,
    schema: sessionEndedDetail,
  },
} as typeof filesSchemas & {
  [T in typeof accountAnnouncedDetailType]: {
    source: typeof accountSource;
    schema: typeof accountDetail;
  };
} & {
  [T in typeof workerAnnouncedDetailType]: {
    source: typeof workerSource;
    schema: typeof workerDetail;
  };
} & {
  [T in LegalEntityDetailType | typeof legalEntityAnnouncedDetailType]: {
    source: typeof entitiesSource;
    schema: typeof legalEntityDetail;
  };
} & {
  [T in PayGroupDetailType | typeof payGroupAnnouncedDetailType]: {
    source: typeof entitiesSource;
    schema: typeof payGroupDetail;
  };
} & {
  [T in WorkingWeekDetailType | typeof workingWeekAnnouncedDetailType]: {
    source: typeof workingWeekSources;
    schema: typeof workingWeekDetail;
  };
} & {
  [
    T in
      | OperationsTeamEvent["detailType"]
      | typeof operationsTeamAnnouncedDetailType
  ]: {
    source: typeof entitiesSource;
    schema: typeof operationsTeamDetail;
  };
} & {
  [
    T in
      | PayrollProviderEvent["detailType"]
      | typeof payrollProviderAnnouncedDetailType
  ]: {
    source: typeof entitiesSource;
    schema: typeof payrollProviderDetail;
  };
} & {
  [T in typeof payrollProviderMembershipsEndingDetailType]: {
    source: typeof entitiesSource;
    schema: typeof payrollProviderMembershipsEndingDetail;
  };
} & {
  [T in typeof overseasBasisReviewDueDetailType]: {
    source: typeof entitiesSource;
    schema: typeof overseasBasisReviewDueDetail;
  };
} & {
  [
    T in
      | SupplementaryCycleEvent["detailType"]
      | typeof supplementaryCycleAnnouncedDetailType
  ]: {
    source: typeof entitiesSource;
    schema: typeof supplementaryCycleDetail;
  };
} & {
  [T in OffCycleEvent["detailType"] | typeof offCycleAnnouncedDetailType]: {
    source: typeof entitiesSource;
    schema: typeof offCycleDetail;
  };
} & {
  [T in ScheduleEvent["detailType"]]: {
    source: typeof entitiesSource;
    schema: typeof scheduleDetail;
  };
} & {
  [T in TimeTypeDetailType | typeof timeTypeAnnouncedDetailType]: {
    source: typeof timeSource;
    schema: typeof timeTypeDetail;
  };
} & {
  [T in TimeOffDetailType | typeof timeOffAnnouncedDetailType]: {
    source: typeof timeSource;
    schema: typeof timeOffDetail;
  };
} & {
  [T in typeof carryOverExpiringDetailType]: {
    source: typeof timeSource;
    schema: typeof carryOverExpiringDetail;
  };
} & {
  [T in typeof requirementNotYetBookedDetailType]: {
    source: typeof timeSource;
    schema: typeof requirementNotYetBookedDetail;
  };
} & {
  [T in WorkingPatternDetailType]: {
    source: typeof timeSource;
    schema: typeof workingPatternDetail;
  };
} & {
  [T in typeof timesheetDayChangedDetailType]: {
    source: typeof timeSource;
    schema: typeof timesheetDayChangedDetail;
  };
} & {
  [T in typeof timesheetMissingDetailType]: {
    source: typeof timeSource;
    schema: typeof timesheetMissingDetail;
  };
} & {
  [T in PayRunEvent["detailType"]]: {
    source: typeof trackSource;
    schema: typeof payRunDetail;
  };
} & {
  [T in typeof payRunAnnouncedDetailType]: {
    source: typeof trackSource;
    schema: typeof payRunAnnouncedDetail;
  };
} & {
  [T in typeof trackDetailTypes.milestoneChanged]: {
    source: typeof trackSource;
    schema: typeof milestoneChangedDetail;
  };
} & {
  [T in typeof trackDetailTypes.noteAdded]: {
    source: typeof trackSource;
    schema: typeof payRunNoteAddedDetail;
  };
} & {
  [T in typeof noteDetailTypes.workerNoteAdded]: {
    source: typeof workerSource;
    schema: typeof workerNoteAddedDetail;
  };
} & {
  [T in typeof noteDetailTypes.accountNoteAdded]: {
    source: typeof accountSource;
    schema: typeof accountNoteAddedDetail;
  };
} & {
  [T in typeof shellDetailTypes.sessionEnded]: {
    source: typeof shellSource;
    schema: typeof sessionEndedDetail;
  };
} & {
  [T in typeof shellDetailTypes.pageViewed]: {
    source: typeof shellSource;
    schema: typeof pageViewedDetail;
  };
} & {
  [T in typeof settingsDetailTypes.emailChanged]: {
    source: typeof settingsSource;
    schema: typeof emailChangedDetail;
  };
} & {
  [T in typeof owningAppDetailTypes.emailChangeRequested]: {
    source: readonly [typeof workerSource, typeof accountSource];
    schema: typeof emailChangeRequestedDetail;
  };
} & {
  [T in typeof settingsDetailTypes.emailChangeRefused]: {
    source: typeof settingsSource;
    schema: typeof emailChangeRefusedDetail;
  };
} & {
  [T in typeof holidaysDetailTypes.syncFinished]: {
    source: typeof holidaysSource;
    schema: typeof syncFinishedDetail;
  };
} & {
  [T in CountryYearSnapshotEvent["detailType"]]: {
    source: typeof holidaysSource;
    schema: typeof countryYearSnapshotDetail;
  };
} & {
  [T in AccountDetailType]: {
    source: typeof accountSource;
    schema: typeof accountDetail;
  };
} & {
  [T in WorkerDetailType]: {
    source: typeof workerSource;
    schema: typeof workerDetail;
  };
};

function forEach<Source extends string | readonly string[], Schema>(
  detailTypes: Partial<Record<EventKind, string>>,
  source: Source,
  schema: Schema,
) {
  return Object.fromEntries(
    Object.values(detailTypes).map((detailType) => [
      detailType,
      { source, schema },
    ]),
  );
}
