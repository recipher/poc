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
  OperationsTeamAnnouncedEvent,
  OperationsTeamEvent,
  OperationsTeamRecord,
  PayGroupAnnouncedEvent,
  PayGroupEvent,
  PayGroupRecord,
  PayrollProviderAnnouncedEvent,
  PayrollProviderEvent,
  PayrollProviderRecord,
  ScheduleEvent,
  ScheduleMilestone,
  ScheduleRecord,
  SupplementaryCycleAnnouncedEvent,
  SupplementaryCycleEvent,
  SupplementaryCycleRecord,
  WorkerAnnouncedEvent,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";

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

export function workerRecord(
  changes: Partial<WorkerRecord> & {
    accountId: string | null;
    payGroupId: string | null;
  },
) {
  return {
    id: testId("W"),
    name: "Wendy Park",
    role: "Engineer",
    location: "Lisbon",
    status: "Active",
    email: "wendy@example.com",
    country: "PT",
    startDate: "2025-01-06",
    ...audited,
    ...changes,
  } satisfies WorkerRecord;
}

export function workerEvent(
  detailType: (WorkerEvent | WorkerAnnouncedEvent)["detailType"],
  worker: WorkerRecord,
): WorkerEvent | WorkerAnnouncedEvent {
  return {
    source: "poc.worker",
    detailType,
    detail: { id: testId("E"), by, worker },
  } as WorkerEvent | WorkerAnnouncedEvent;
}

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

export function operationsTeamRecord(
  changes: Partial<OperationsTeamRecord> = {},
) {
  return {
    id: testId("T"),
    name: "UK Payroll",
    country: "GB",
    region: "GB-SCT",
    ...audited,
    ...changes,
  } satisfies OperationsTeamRecord;
}

export function operationsTeamEvent(
  detailType: (
    OperationsTeamEvent | OperationsTeamAnnouncedEvent
  )["detailType"],
  operationsTeam: OperationsTeamRecord,
): OperationsTeamEvent | OperationsTeamAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, operationsTeam },
  } as OperationsTeamEvent | OperationsTeamAnnouncedEvent;
}

export function payrollProviderRecord(
  changes: Partial<PayrollProviderRecord> = {},
) {
  return {
    id: testId("V"),
    name: "PayCo",
    kind: "partner",
    country: "GB",
    region: null,
    ...audited,
    ...changes,
  } satisfies PayrollProviderRecord;
}

export function payrollProviderEvent(
  detailType: (
    PayrollProviderEvent | PayrollProviderAnnouncedEvent
  )["detailType"],
  payrollProvider: PayrollProviderRecord,
): PayrollProviderEvent | PayrollProviderAnnouncedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: testId("E"), by, payrollProvider },
  } as PayrollProviderEvent | PayrollProviderAnnouncedEvent;
}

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
