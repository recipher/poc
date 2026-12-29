// What Entities announces of the records Track keeps Copies of: its
// Operations teams, Payroll providers, Supplementary cycles and Off-cycles, each whole, as its Events carry it, from every write that
// changes it (through the outbox, ADR 0044) and from `npm run announce`
// (ADR 0045).
import { newId, type Author } from "@poc/db";
import {
  entitiesSource,
  offCycleAnnouncedDetailType,
  offCycleDetailTypes,
  operationsTeamAnnouncedDetailType,
  operationsTeamDetailTypes,
  overseasBasis,
  payrollProviderAnnouncedDetailType,
  payrollProviderDetailTypes,
  supplementaryCycleAnnouncedDetailType,
  supplementaryCycleDetailTypes,
  type EventKind,
  type OffCycleAnnouncedEvent,
  type OffCycleEvent,
  type OffCycleRecord,
  type OperationsTeamAnnouncedEvent,
  type OperationsTeamEvent,
  type OperationsTeamRecord,
  type PayrollProviderAnnouncedEvent,
  type PayrollProviderEvent,
  type PayrollProviderRecord,
  type SupplementaryCycleAnnouncedEvent,
  type SupplementaryCycleEvent,
  type SupplementaryCycleRecord,
} from "@poc/events";
import type { ChangeFields } from "@poc/history";
import type { Kysely } from "kysely";
import { jsonArrayFrom, jsonBuildObject } from "kysely/helpers/postgres";

import type { DB } from "../../db/types.ts";

const audited = ["archived", "version", "updatedAt", "updatedBy"] as const;

interface SupportingRecords {
  operationsTeams: OperationsTeamRecord;
  payrollProviders: PayrollProviderRecord;
  supplementaryCycles: SupplementaryCycleRecord;
  offCycles: OffCycleRecord;
}

export type SupportingTable = keyof SupportingRecords;

export type SupportingEvent =
  | OperationsTeamEvent
  | PayrollProviderEvent
  | SupplementaryCycleEvent
  | OffCycleEvent;

export type SupportingAnnouncedEvent =
  | OperationsTeamAnnouncedEvent
  | PayrollProviderAnnouncedEvent
  | SupplementaryCycleAnnouncedEvent
  | OffCycleAnnouncedEvent;

const ownColumns = {
  operationsTeams: ["id", "name", "kind", "country", "region"],
  payrollProviders: ["id", "name", "kind", "country", "region"],
  supplementaryCycles: ["id", "payGroupId", "name", "frequency"],
  offCycles: ["id", "payGroupId", "name"],
} as const;

const ownParts: Partial<Record<SupportingTable, readonly string[]>> = {
  operationsTeams: ["members"],
  payrollProviders: ["members", "overseasBasis"],
};

export async function supportingRecordsIn<Table extends SupportingTable>(
  db: Kysely<DB>,
  table: Table,
  ids?: readonly string[],
): Promise<SupportingRecords[Table][]> {
  if (ids?.length === 0) return [];
  const read = {
    operationsTeams: () =>
      db
        .selectFrom("operationsTeams")
        .select([...ownColumns.operationsTeams, ...audited])
        .select((eb) =>
          jsonArrayFrom(
            eb
              .selectFrom("operationsTeamMembers")
              .select("email")
              .whereRef("operationsTeamId", "=", "operationsTeams.id")
              .where("removed", "=", false)
              .orderBy("email"),
          ).as("members"),
        )
        .$if(ids !== undefined, (qb) => qb.where("id", "in", ids!))
        .orderBy("id")
        .execute(),
    payrollProviders: () =>
      db
        .selectFrom("payrollProviders")
        .select([...ownColumns.payrollProviders, ...audited])
        .select((eb) =>
          jsonArrayFrom(
            eb
              .selectFrom("payrollProviderMembers")
              .select(["email", "endsOn"])
              .whereRef("payrollProviderId", "=", "payrollProviders.id")
              .where("removed", "=", false)
              .orderBy("email"),
          ).as("members"),
        )
        // Its Overseas basis (ADR 0118), without the reference and note,
        // which never leave Entities, or none for one judged for another
        // Country.
        .select((eb) =>
          eb
            .case()
            .whenRef("overseasBasisCountry", "=", "country")
            .then(
              jsonBuildObject({
                country: eb.ref("overseasBasisCountry"),
                reviewDate: eb.ref("overseasBasisReviewDate"),
              }),
            )
            .else(null)
            .end()
            .as("overseasBasis"),
        )
        .$if(ids !== undefined, (qb) => qb.where("id", "in", ids!))
        .orderBy("id")
        .execute(),
    supplementaryCycles: () =>
      db
        .selectFrom("supplementaryCycles")
        .select([...ownColumns.supplementaryCycles, ...audited])
        .$if(ids !== undefined, (qb) => qb.where("id", "in", ids!))
        .orderBy("id")
        .execute(),
    offCycles: () =>
      db
        .selectFrom("offCycles")
        .select([...ownColumns.offCycles, ...audited])
        .$if(ids !== undefined, (qb) => qb.where("id", "in", ids!))
        .orderBy("id")
        .execute(),
  } satisfies Record<SupportingTable, () => Promise<{ updatedAt: Date }[]>>;
  const rows: { updatedAt: Date }[] = await read[table]();
  return rows.map(
    (row) =>
      ({
        ...row,
        updatedAt: row.updatedAt.toISOString(),
      }) as unknown as SupportingRecords[Table],
  );
}

/**
 * Of a Change's `before`, only the fields of `table` its Events carry, or
 * none if that leaves none. Of an Overseas basis, only what `@poc/events`
 * gives a field: a Change holds its reference and note, which `before`,
 * having no schema of its own, would let out (ADR 0118).
 */
function carriedBefore(table: SupportingTable, before: ChangeFields | null) {
  const carried: readonly string[] = [
    ...ownColumns[table],
    ...(ownParts[table] ?? []),
    "archived",
  ];
  const kept = Object.fromEntries(
    Object.entries(before ?? {})
      .filter(([field]) => carried.includes(field))
      .map(([field, value]) => [
        field,
        field === "overseasBasis"
          ? overseasBasis.nullable().parse(value)
          : value,
      ]),
  );
  return Object.keys(kept).length > 0 ? { before: kept } : {};
}

/**
 * The Event of a `kind` write by `by` that left a record of `table` as
 * `record`, with, of its Change's `before`, only the fields the Event
 * carries, and none if that leaves none: a write to only fields it doesn't
 * carry (an Off-cycle's Pay date, a Supplementary cycle's Pay date rule)
 * still announces it, so a Copy's `version` keeps up.
 */
export function supportingEventOf<Table extends SupportingTable>(
  table: Table,
  kind: EventKind,
  by: Author,
  record: SupportingRecords[Table],
  before: ChangeFields | null,
): SupportingEvent {
  const detail = { id: newId(), by, ...carriedBefore(table, before) };
  const source = entitiesSource;
  switch (table) {
    case "operationsTeams":
      return {
        source,
        detailType: operationsTeamDetailTypes[kind],
        detail: { ...detail, operationsTeam: record as OperationsTeamRecord },
      };
    case "payrollProviders":
      return {
        source,
        detailType: payrollProviderDetailTypes[kind],
        detail: {
          ...detail,
          payrollProvider: record as PayrollProviderRecord,
        },
      };
    case "supplementaryCycles":
      return {
        source,
        detailType: supplementaryCycleDetailTypes[kind],
        detail: {
          ...detail,
          supplementaryCycle: record as SupplementaryCycleRecord,
        },
      };
    default:
      return {
        source,
        detailType: offCycleDetailTypes[kind],
        detail: { ...detail, offCycle: record as OffCycleRecord },
      };
  }
}

export async function supportingAnnouncedEventsIn(
  db: Kysely<DB>,
  table: SupportingTable,
  by: Author,
): Promise<SupportingAnnouncedEvent[]> {
  const source = entitiesSource;
  const detail = () => ({ id: newId(), by });
  switch (table) {
    case "operationsTeams":
      return (await supportingRecordsIn(db, table)).map((operationsTeam) => ({
        source,
        detailType: operationsTeamAnnouncedDetailType,
        detail: { ...detail(), operationsTeam },
      }));
    case "payrollProviders":
      return (await supportingRecordsIn(db, table)).map((payrollProvider) => ({
        source,
        detailType: payrollProviderAnnouncedDetailType,
        detail: { ...detail(), payrollProvider },
      }));
    case "supplementaryCycles":
      return (await supportingRecordsIn(db, table)).map(
        (supplementaryCycle) => ({
          source,
          detailType: supplementaryCycleAnnouncedDetailType,
          detail: { ...detail(), supplementaryCycle },
        }),
      );
    case "offCycles":
      return (await supportingRecordsIn(db, table)).map((offCycle) => ({
        source,
        detailType: offCycleAnnouncedDetailType,
        detail: { ...detail(), offCycle },
      }));
  }
}
