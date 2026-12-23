// Hand-made Events, as Account and Entities publish them, for the
// receiver's tests and the route tests that fill Track through it. Each
// builder takes the record's fields to change; ids come from `testId`.
import type {
  AccountAnnouncedEvent,
  AccountEvent,
  AccountRecord,
  LegalEntityAnnouncedEvent,
  LegalEntityEvent,
  LegalEntityRecord,
  OffCycleAnnouncedEvent,
  OffCycleEvent,
  OffCycleRecord,
  PayGroupAnnouncedEvent,
  PayGroupEvent,
  PayGroupRecord,
  ScheduleEvent,
  ScheduleMilestone,
  ScheduleRecord,
  SupplementaryCycleAnnouncedEvent,
  SupplementaryCycleEvent,
  SupplementaryCycleRecord,
} from "@poc/events";

/** Who made a hand-made Event's record. */
export const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

let made = 0;

/**
 * A fresh ULID, `prefix` (up to 4 of Crockford's base 32 letters, never
 * I, L, O or U) then a counter, unique within the test file.
 */
export function testId(prefix = "T"): string {
  made += 1;
  const tail = `${prefix}${String(made).padStart(6, "0")}`;
  return `01KH${tail.padStart(22, "0")}`;
}

const audited = {
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

/** An Account, as Account's Events carry it. */
export function accountRecord(changes: Partial<AccountRecord> = {}) {
  return {
    id: testId("A"),
    name: "Acme Construction",
    ownerEmail: "owner@example.com",
    country: "GB",
    plan: "Team",
    status: "Active",
    customerSince: "2021-03-14",
    seats: 3,
    ...audited,
    ...changes,
  } satisfies AccountRecord;
}

/** An Account Event of `detailType` carrying `account`. */
export function accountEvent(
  detailType: (AccountEvent | AccountAnnouncedEvent)["detailType"],
  account: AccountRecord,
): AccountEvent | AccountAnnouncedEvent {
  return {
    source: "poc.account",
    detailType,
    detail: { id: testId("E"), by, account },
  } as AccountEvent | AccountAnnouncedEvent;
}

/** A Legal Entity, as Entities' Events carry it. */
export function legalEntityRecord(changes: Partial<LegalEntityRecord> = {}) {
  return {
    id: testId("N"),
    legalName: "Acme Payroll Ltd",
    country: "GB",
    region: "GB-ENG",
    registrationNumber: "01234567",
    accountId: null,
    ...audited,
    ...changes,
  } satisfies LegalEntityRecord;
}

/** A Legal Entity Event of `detailType` carrying `legalEntity`. */
export function legalEntityEvent(
  detailType: (LegalEntityEvent | LegalEntityAnnouncedEvent)["detailType"],
  legalEntity: LegalEntityRecord,
): LegalEntityEvent | LegalEntityAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, legalEntity },
  } as LegalEntityEvent | LegalEntityAnnouncedEvent;
}

/** A Pay group, as Entities' Events carry it. */
export function payGroupRecord(
  changes: Partial<PayGroupRecord> & { legalEntityId: string },
) {
  return {
    id: testId("P"),
    name: "Monthly",
    // Following its Legal Entity's Payroll provider.
    payrollProviderId: null,
    frequency: "monthly",
    ...audited,
    ...changes,
  } satisfies PayGroupRecord;
}

/** A Pay group Event of `detailType` carrying `payGroup`. */
export function payGroupEvent(
  detailType: (PayGroupEvent | PayGroupAnnouncedEvent)["detailType"],
  payGroup: PayGroupRecord,
): PayGroupEvent | PayGroupAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, payGroup },
  } as PayGroupEvent | PayGroupAnnouncedEvent;
}

/** Three Milestones, in order, the last the Pay date's own. */
export const milestones: ScheduleMilestone[] = [
  {
    position: 0,
    name: "Inputs due",
    side: "before",
    plannedDate: "2027-01-18",
    role: "inputs",
    parties: ["client"],
  },
  {
    position: 1,
    name: "Payroll approved",
    side: "before",
    plannedDate: "2027-01-25",
    role: null,
    parties: ["client", "provider"],
  },
  {
    position: 2,
    name: "Pay date",
    side: "pay-date",
    plannedDate: "2027-01-29",
    role: null,
    // As Entities ticks the Pay date's own.
    parties: ["legalEntity"],
  },
];

/**
 * A Live Schedule of the Pay group `payGroupId`, a Regular cycle's for
 * January 2027 unless `changes` names a Supplementary cycle or Off-cycle,
 * at Schedule version 1, with `milestones`.
 */
export function scheduleRecord(
  changes: Partial<ScheduleRecord> & { payGroupId: string },
) {
  return {
    id: testId("S"),
    supplementaryCycleId: null,
    offCycleId: null,
    periodFirstDay: "2027-01-01",
    periodLastDay: "2027-01-31",
    payDate: "2027-01-29",
    number: 1,
    supersededScheduleId: null,
    milestoneSetVersionId: testId("M"),
    approvedAt: "2026-12-20T09:00:00.000Z",
    approvedBy: by,
    milestones,
    ...changes,
  } satisfies ScheduleRecord;
}

/** `Schedule approved`, or `Schedule announced`, carrying `schedule`. */
export function scheduleEvent(
  schedule: ScheduleRecord,
  detailType: ScheduleEvent["detailType"] = "Schedule approved",
): ScheduleEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, schedule },
  };
}

/** A Supplementary cycle of the Pay group `payGroupId`, as Entities' Events carry it. */
export function supplementaryCycleRecord(
  changes: Partial<SupplementaryCycleRecord> & { payGroupId: string },
) {
  return {
    id: testId("Q"),
    name: "Bonus",
    frequency: "quarterly",
    ...audited,
    ...changes,
  } satisfies SupplementaryCycleRecord;
}

/** A Supplementary cycle Event of `detailType` carrying `supplementaryCycle`. */
export function supplementaryCycleEvent(
  detailType: (
    SupplementaryCycleEvent | SupplementaryCycleAnnouncedEvent
  )["detailType"],
  supplementaryCycle: SupplementaryCycleRecord,
): SupplementaryCycleEvent | SupplementaryCycleAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, supplementaryCycle },
  } as SupplementaryCycleEvent | SupplementaryCycleAnnouncedEvent;
}

/** An Off-cycle of the Pay group `payGroupId`, as Entities' Events carry it. */
export function offCycleRecord(
  changes: Partial<OffCycleRecord> & { payGroupId: string },
) {
  return {
    id: testId("R"),
    name: "Correction run",
    ...audited,
    ...changes,
  } satisfies OffCycleRecord;
}

/** An Off-cycle Event of `detailType` carrying `offCycle`. */
export function offCycleEvent(
  detailType: (OffCycleEvent | OffCycleAnnouncedEvent)["detailType"],
  offCycle: OffCycleRecord,
): OffCycleEvent | OffCycleAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, offCycle },
  } as OffCycleEvent | OffCycleAnnouncedEvent;
}
