import type {
  AccountAnnouncedEvent,
  AccountEvent,
  AccountRecord,
  EmailChangedDetail,
  EmailChangedEvent,
  LegalEntityAnnouncedEvent,
  LegalEntityEvent,
  LegalEntityRecord,
  OperationsTeamAnnouncedEvent,
  OperationsTeamEvent,
  OperationsTeamRecord,
  PayGroupAnnouncedEvent,
  PayGroupEvent,
  PayGroupRecord,
  PayrollProviderAnnouncedEvent,
  PayrollProviderEvent,
  PayrollProviderRecord,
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

export function emailChanged(
  detail: Pick<EmailChangedDetail, "userId" | "from" | "to" | "at">,
): EmailChangedEvent {
  return {
    source: "poc.settings",
    detailType: "Email changed",
    detail: { id: testId("E"), ...detail },
  };
}
