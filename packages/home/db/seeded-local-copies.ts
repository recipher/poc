import type { PayRunMilestone, PayRunRecord } from "@poc/events";
import { workers } from "@poc/worker/seed";
import { legalEntities, payGroups } from "@poc/worker/seeded-entities";
import { accounts } from "@poc/account/seed";
import type { Insertable } from "kysely";

import type {
  AccountCopies,
  LegalEntityCopies,
  PayGroupCopies,
  WorkerCopies,
} from "./types.ts";

// What Home's Copies hold locally beyond what the owning Apps seed
// (`localSeed`), so its dashboard has something of each kind to show. Never
// on a deployed stage: Worker, Account, Entities and Track don't have it.

/** The `date`, `YYYY-MM-DD`, `days` later. */
function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** The id of the one seeded record of `rows` that `is` picks. */
function idOf<T extends { id: string }>(
  rows: readonly T[],
  what: string,
  is: (row: T) => boolean,
): string {
  const row = rows.find(is);
  if (!row) throw new Error(`Nothing seeds ${what}`);
  return row.id;
}

const acme = idOf(
  accounts,
  "Acme Construction",
  ({ name }) => name === "Acme Construction",
);

/** The seeded Pay group `name` of the Legal Entity `legalName`. */
function payGroup(legalName: string, name: string): string {
  const legalEntityId = idOf(
    legalEntities,
    legalName,
    (each) => each.legalName === legalName,
  );
  return idOf(
    payGroups,
    `${legalName}'s ${name}`,
    (each) => each.legalEntityId === legalEntityId && each.name === name,
  );
}

/** An Archived Legal Entity of Acme Construction's, and its one Pay group. */
export const archivedLegalEntity = {
  id: "01M9H0ME0000000000000HE001",
  legalName: "Acme Construction (Wales) Ltd",
  country: "GB",
  accountId: acme,
  archived: true,
  version: 1,
} satisfies Insertable<LegalEntityCopies>;
export const archivedPayGroup = {
  id: "01M9H0ME0000000000000PG001",
  name: "Monthly",
  legalEntityId: archivedLegalEntity.id,
  archived: true,
  version: 1,
} satisfies Insertable<PayGroupCopies>;

export const archivedAccount = {
  id: "01M9H0ME0000000000000AC001",
  name: "Ivy Court Lettings",
  status: "Churned",
  ownerEmail: "tomhughes@recipher.co.uk",
  memberEmails: [],
  archived: true,
  version: 1,
} satisfies Insertable<AccountCopies>;

export const archivedWorker = {
  id: "01M9H0ME0000000000000WK001",
  name: "Gwen Howells",
  status: "Inactive",
  email: "gwenhowells@recipher.co.uk",
  country: "GB",
  accountId: acme,
  payGroupId: null,
  startDate: "2020-04-06",
  leavingDate: "2026-06-30",
  archived: true,
  version: 1,
} satisfies Insertable<WorkerCopies>;

/** What a seeded Worker has in Home's Copy alone. */
interface LocalWorker {
  name: string;
  payGroupId?: string;
  /** Days from today to their Start date, or their Leaving date. */
  starts?: number;
  leaves?: number;
}

/**
 * Seeded Workers given a Pay group, or a Start date or Leaving date near
 * today. They're Worker's own Workers, so their links open, but Worker's page
 * shows its own dates. Sanne Visser and Emily Carter are paid by Recipher,
 * their Employer of record. Callum Reid, in another Country than his Legal
 * Entity, and Hannah Price, in no Account, are Misassigned.
 */
const localWorkers: LocalWorker[] = [
  { name: "Sanne Visser", payGroupId: payGroup("Recipher B.V.", "Monthly") },
  {
    name: "Emily Carter",
    payGroupId: payGroup("Recipher Ltd", "Monthly salaried"),
  },
  {
    name: "Oliver Bennett",
    payGroupId: payGroup("Acme Construction Ltd", "Monthly"),
  },
  {
    name: "Aoife Byrne",
    payGroupId: payGroup("Acme Construction Ireland Ltd", "Weekly"),
  },
  {
    name: "Inês Carvalho",
    payGroupId: payGroup("Harbour Property Group Portugal, Lda.", "Monthly"),
  },
  {
    name: "Callum Reid",
    payGroupId: payGroup("Brightside Homes, Inc.", "Semi-monthly"),
  },
  {
    name: "Hannah Price",
    payGroupId: payGroup("Acme Construction Ltd", "Monthly"),
    starts: 20,
  },
  { name: "José Alvarado", starts: 0 },
  { name: "Priyanka Nair", starts: 5 },
  { name: "Maja Nyström", starts: 12 },
  { name: "Sione Taufa", leaves: 3 },
  { name: "Nguyễn Thị Lan", leaves: 9 },
  { name: "Jonas Weber", leaves: 25 },
  // Outside the 30 days Home looks ahead.
  { name: "Thomas Dubois", leaves: 45 },
];

/** Each of `localWorkers`' id, and what it changes in Home's Copy. */
export const localWorkerFields = (today: string) =>
  localWorkers.map(({ name, payGroupId, starts, leaves }) => ({
    id: idOf(workers, name, (worker) => worker.name === name),
    fields: {
      ...(payGroupId && { payGroupId }),
      ...(starts !== undefined && { startDate: addDays(today, starts) }),
      ...(leaves !== undefined && { leavingDate: addDays(today, leaves) }),
    } satisfies Partial<Insertable<WorkerCopies>>,
  }));

/** Each Milestone's name, and its days from the Pay date. */
const milestones = [
  ["Input cutoff", -7],
  ["Payroll run", -4],
  ["Payroll approval", -2],
  ["Pay date", 0],
  ["Journal posted", 2],
] as const;

/** A Pay run: days from today to its Pay date, and its Milestones' states. */
interface LocalPayRun {
  payGroupId: string;
  cycleKind?: PayRunRecord["cycleKind"];
  pays: number;
  status: string;
  /** The first Milestones' states; the rest are `pending`. */
  states?: string[];
}

const recipherMonthly = payGroup("Recipher Ltd", "Monthly salaried");
const acmeMonthly = payGroup("Acme Construction Ltd", "Monthly");
const brightside = payGroup("Brightside Homes, Inc.", "Semi-monthly");

const localPayRuns: LocalPayRun[] = [
  // Overdue: a Milestone still open whose planned date has passed.
  {
    payGroupId: acmeMonthly,
    pays: 3,
    status: "in-progress",
    states: ["completed"],
  },
  {
    payGroupId: payGroup("Harbour Property Group Ltda.", "Monthly"),
    pays: 6,
    status: "not-started",
  },
  // Blocked, the first of them Overdue too.
  {
    payGroupId: payGroup("Acme Construction Ireland Ltd", "Weekly"),
    pays: 1,
    status: "blocked",
    states: ["completed", "completed", "blocked"],
  },
  { payGroupId: brightside, pays: 8, status: "blocked", states: ["blocked"] },
  // On track, the first two on an Employer of record.
  {
    payGroupId: recipherMonthly,
    pays: 4,
    status: "in-progress",
    states: ["completed", "in-progress"],
  },
  {
    payGroupId: payGroup("Recipher B.V.", "Monthly"),
    pays: 20,
    status: "not-started",
  },
  {
    payGroupId: payGroup("Granite & Co Pty Ltd", "Fortnightly"),
    cycleKind: "supplementary",
    pays: 35,
    status: "not-started",
  },
  {
    payGroupId: recipherMonthly,
    cycleKind: "off-cycle",
    pays: 30,
    status: "not-started",
  },
  // Not started, further off than the 60 days Home looks ahead.
  {
    payGroupId: payGroup("Dunmore Estates (Pty) Ltd", "Monthly"),
    pays: 90,
    status: "not-started",
  },
  // Still active on a Pay group and a Legal Entity that are Archived.
  {
    payGroupId: archivedPayGroup.id,
    pays: 2,
    status: "in-progress",
    states: ["completed", "completed", "in-progress"],
  },
  // Over.
  {
    payGroupId: acmeMonthly,
    pays: -28,
    status: "completed",
    states: milestones.map(() => "completed"),
  },
  {
    payGroupId: brightside,
    cycleKind: "off-cycle",
    pays: 45,
    status: "cancelled",
  },
];

/**
 * Pay runs as Track would announce them, dated from `today`, with fixed ids
 * Track doesn't have, so their links open none. Track seeds no Pay runs: it
 * makes them from Entities' Live Schedules.
 */
export const payRuns = (today: string): PayRunRecord[] =>
  localPayRuns.map(
    ({ payGroupId, cycleKind = "regular", pays, status, states }, index) => {
      const number = String(index + 1).padStart(2, "0");
      const payDate = addDays(today, pays);
      return {
        id: `01M9H0ME0000000000000PR0${number}`,
        payGroupId,
        cycleKind,
        payDate,
        status,
        // The Cancelled one's Off-cycle is.
        cycleArchived: status === "cancelled",
        milestones: milestones.map(
          ([name, days], position): PayRunMilestone => ({
            id: `01M9H0ME0000000000000MS${number}${position}`,
            name,
            plannedDate: addDays(payDate, days),
            state: states?.[position] ?? "pending",
            position,
          }),
        ),
        version: 1,
      };
    },
  );
