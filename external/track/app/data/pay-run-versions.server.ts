// A Pay run's Superseded snapshots (`pay_run_versions`), as its Versions tab
// and its Changes tab read them. Who may read them is `createTrackData`'s to
// decide: these only read.
import type { Kysely, Selectable } from "kysely";

import type { DB, PayRunVersions } from "../../db/types.ts";
import type { VersionMilestone } from "../lib/pay-runs.ts";
import { supersessionReason } from "./pay-run-history.server.ts";

/** A Superseded snapshot of a Pay run, as its Versions tab lists it. */
export interface PayRunVersionListing {
  /** Its Schedule version number. */
  number: number;
  payDate: string;
  /**
   * Whether it holds its plan alone: an older version that arrived after
   * the Pay run had moved past it.
   */
  plannedOnly: boolean;
  /** When Track kept it. */
  recordedAt: Date;
}

/** A Superseded snapshot of a Pay run, read-only, as its page shows it. */
export interface PayRunVersion extends PayRunVersionListing {
  periodFirstDay: string | null;
  periodLastDay: string | null;
  /** Its Milestones in order, as they stood when it was superseded. */
  milestones: VersionMilestone[];
  /** Whether the User is an Administrator, who alone sees reasons and Authors. */
  administrator: boolean;
}

const versionListingColumns = [
  "scheduleNumber",
  "payDate",
  "plannedOnly",
  "recordedAt",
] as const;

/** A Superseded snapshot as the Versions tab lists it, from its row. */
function toVersionListing({
  scheduleNumber,
  payDate,
  plannedOnly,
  recordedAt,
}: Pick<
  Selectable<PayRunVersions>,
  (typeof versionListingColumns)[number]
>): PayRunVersionListing {
  return { number: scheduleNumber, payDate, plannedOnly, recordedAt };
}

/** Whether Track keeps any Superseded snapshot of the Pay run `id`. */
export async function hasVersions(db: Kysely<DB>, id: string) {
  return Boolean(
    await db
      .selectFrom("payRunVersions")
      .select("id")
      .where("payRunId", "=", id)
      .limit(1)
      .executeTakeFirst(),
  );
}

/** The Pay run `id`'s Superseded snapshots, newest first. */
export async function listVersions(
  db: Kysely<DB>,
  id: string,
): Promise<PayRunVersionListing[]> {
  const rows = await db
    .selectFrom("payRunVersions")
    .select(versionListingColumns)
    .where("payRunId", "=", id)
    .orderBy("scheduleNumber", "desc")
    .execute();
  return rows.map(toVersionListing);
}

/** The Pay run `id`'s Superseded snapshot at Schedule version `number`. */
export async function readVersion(
  db: Kysely<DB>,
  id: string,
  number: number,
): Promise<Omit<PayRunVersion, "administrator"> | undefined> {
  const row = await db
    .selectFrom("payRunVersions")
    .select([
      ...versionListingColumns,
      "periodFirstDay",
      "periodLastDay",
      "milestones",
    ])
    .where("payRunId", "=", id)
    .where("scheduleNumber", "=", number)
    .executeTakeFirst();
  if (!row) return undefined;
  const { periodFirstDay, periodLastDay, milestones } = row;
  return {
    ...toVersionListing(row),
    periodFirstDay,
    periodLastDay,
    milestones,
  };
}

/**
 * The Schedule versions the Pay run `id` held before its current one,
 * by the reason of the supersession that superseded each: version N's
 * supersession superseded the highest version it held below N.
 */
export async function supersededBy(db: Kysely<DB>, id: string) {
  const payRun = await db
    .selectFrom("payRuns")
    .select("scheduleNumber")
    .where("id", "=", id)
    .executeTakeFirst();
  const versions = await db
    .selectFrom("payRunVersions")
    .select("scheduleNumber")
    .where("payRunId", "=", id)
    .where("plannedOnly", "=", false)
    .orderBy("scheduleNumber")
    .execute();
  const numbers = versions.map(({ scheduleNumber }) => scheduleNumber);
  const by = new Map<string, number>();
  numbers.forEach((number, index) => {
    const next = numbers[index + 1] ?? payRun?.scheduleNumber;
    if (next !== undefined) by.set(supersessionReason(next), number);
  });
  return by;
}
