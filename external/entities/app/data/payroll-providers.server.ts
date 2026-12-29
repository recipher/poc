import { contains, newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  PayrollProvider,
  PayrollProviderKind,
} from "../lib/payroll-providers.ts";
import { todayInUk } from "../lib/uk-days.ts";
import { ulid } from "../lib/ulid.ts";
import type { MemberOptions } from "./member-writes.server.ts";
import {
  createOverseasBasisData,
  noOverseasBasis,
  overseasBasisIn,
  type OverseasBasisData,
} from "./overseas-basis.server.ts";
import { pageOfMatches } from "./paging.server.ts";
import type { PayrollProviderInput } from "./payroll-provider-input.server.ts";
import {
  createPayrollProviderMembersData,
  endPayrollProviderMemberships,
  membershipIn,
  type PayrollProviderMembersData,
} from "./payroll-provider-members.server.ts";
import {
  announcingRecord,
  pickColumns,
  refusingTakenName,
  setArchived,
  updatedBy,
  type NameTaken,
} from "./writes.server.ts";

export interface PayrollProvidersPage {
  payrollProviders: PayrollProvider[];
  page: number;
  pages: number;
}

export type AddPayrollProviderResult = Result<PayrollProvider> | NameTaken;

export type EditPayrollProviderResult =
  | Result<PayrollProvider, "notFound" | "archived">
  | { ok: false; failure: "hasMembers"; members: number }
  | NameTaken;

export interface PayrollProvidersData
  extends PayrollProviderMembersData, OverseasBasisData {
  searchPayrollProviders(
    query: string,
    options?: {
      country?: Country;
      kind?: PayrollProviderKind;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<PayrollProvidersPage>;
  listPayrollProviders(): Promise<PayrollProvider[]>;
  listPayrollProviderCountries(): Promise<Country[]>;
  findPayrollProvider(
    id: string | undefined,
  ): Promise<PayrollProvider | undefined>;
  addPayrollProvider(
    input: PayrollProviderInput,
  ): Promise<AddPayrollProviderResult>;
  editPayrollProvider(
    id: string,
    input: PayrollProviderInput,
  ): Promise<EditPayrollProviderResult>;
  archivePayrollProvider(
    id: string,
  ): Promise<Result<PayrollProvider, "notFound">>;
  restorePayrollProvider(
    id: string,
  ): Promise<Result<PayrollProvider, "notFound">>;
  listPayrollProviderChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

export const payrollProviderColumns = [
  "id",
  "name",
  "kind",
  "country",
  "region",
  "archived",
] as const;

export function payrollProviderChangeFields({
  id,
  version,
  name,
  kind,
  country,
  region,
  archived,
}: PayrollProvider & { version: number }) {
  return { id, version, name, kind, country, region, archived };
}

export function createPayrollProvidersData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
  members: MemberOptions = { ownDomains: [] },
): PayrollProvidersData {
  const updatedByAuthor = updatedBy(author);
  const { writer, today = todayInUk } = members;

  const refusingTakenNameOf = <T>(
    input: PayrollProviderInput,
    write: () => Promise<T>,
  ) =>
    refusingTakenName("payroll_providers_name_key", write, () =>
      db
        .selectFrom("payrollProviders")
        .select(["name", "archived"])
        .where("country", "=", input.country)
        .where(sql`lower(name)`, "=", sql`lower(${input.name})`)
        .executeTakeFirstOrThrow(),
    );

  return {
    ...createPayrollProviderMembersData(db, author, publisher, members),
    ...createOverseasBasisData(db, author, publisher, members),

    async searchPayrollProviders(
      query,
      { country, kind, archived = false, page, size } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("payrollProviders")
        .where("archived", "=", archived)
        .$if(country !== undefined, (qb) => qb.where("country", "=", country!))
        .$if(kind !== undefined, (qb) => qb.where("kind", "=", kind!))
        .$if(pattern !== undefined, (qb) =>
          qb.where("name", "ilike", pattern!),
        );
      const { paged, limit, offset } = await pageOfMatches(matching, {
        page,
        size,
      });
      const payrollProviders = await matching
        .select(payrollProviderColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("country")
        .orderBy("id")
        .limit(limit)
        .offset(offset)
        .execute();
      return { payrollProviders, page: paged.page, pages: paged.pages };
    },

    async listPayrollProviders() {
      return db
        .selectFrom("payrollProviders")
        .select(payrollProviderColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("country")
        .orderBy("id")
        .execute();
    },

    async listPayrollProviderCountries() {
      const rows = await db
        .selectFrom("payrollProviders")
        .select("country")
        .distinct()
        .execute();
      return rows.map(({ country }) => country);
    },

    async findPayrollProvider(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      return db
        .selectFrom("payrollProviders")
        .select(payrollProviderColumns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addPayrollProvider(input) {
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce) => {
            const row = await trx
              .insertInto("payrollProviders")
              .values({
                id: newId(),
                ...input,
                createdBy: author,
                updatedBy: author,
              })
              .returning([...payrollProviderColumns, "version"])
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "payroll-provider",
              kind: "added",
              by: author,
              before: null,
              after: payrollProviderChangeFields(row),
            });
            await announce("payrollProviders", "added", row.id, null);
            return {
              ok: true as const,
              value: pickColumns(row, payrollProviderColumns),
            };
          },
          { writer },
        ),
      );
    },

    async editPayrollProvider(id, input) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce): Promise<EditPayrollProviderResult> => {
            const current = await trx
              .selectFrom("payrollProviders")
              .select([...payrollProviderColumns, "version", "domains"])
              .where("id", "=", id)
              // Locked, so an Archive waits for the save, and the save for it.
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { ok: false, failure: "notFound" };
            if (current.archived) return { ok: false, failure: "archived" };
            if (
              current.name === input.name &&
              current.kind === input.kind &&
              current.country === input.country &&
              current.region === input.region
            ) {
              return {
                ok: true,
                value: pickColumns(current, payrollProviderColumns),
              };
            }
            if (current.kind !== input.kind) {
              const { members } = await membershipIn(trx, id);
              if (members.length > 0) {
                return {
                  ok: false,
                  failure: "hasMembers",
                  members: members.length,
                };
              }
            }
            const { overseasBasis } = await overseasBasisIn(trx, id);
            const moved = current.country !== input.country;
            const row = await trx
              .updateTable("payrollProviders")
              .set({
                ...input,
                ...(input.kind === "internal" && { domains: [] }),
                ...(moved && noOverseasBasis),
                ...updatedByAuthor,
              })
              .where("id", "=", id)
              .returning([...payrollProviderColumns, "version", "domains"])
              .executeTakeFirstOrThrow();
            const before = await addChange(trx, {
              record: "payroll-provider",
              kind: "edited",
              by: author,
              before: {
                ...payrollProviderChangeFields(current),
                domains: current.domains,
                overseasBasis,
              },
              after: {
                ...payrollProviderChangeFields(row),
                domains: row.domains,
                overseasBasis: moved ? null : overseasBasis,
              },
            });
            await announce("payrollProviders", "changed", id, before);
            return {
              ok: true,
              value: pickColumns(row, payrollProviderColumns),
            };
          },
        ),
      );
    },

    async listPayrollProviderChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "payroll-provider", id }],
        page,
        size,
      });
    },

    async archivePayrollProvider(id) {
      return setArchivedTo(id, true);
    },

    async restorePayrollProvider(id) {
      if (ulid.test(id)) {
        // The daily job may not have reached them yet.
        await endPayrollProviderMemberships(
          db,
          { publisher, writer },
          today(),
          id,
        );
      }
      return setArchivedTo(id, false);
    },
  };

  /**
   * Archives or restores the Payroll provider with `id`, as `archived`
   * says, with its Archived or Restored Change, unless it already is.
   */
  function setArchivedTo(id: string, archived: boolean) {
    return setArchived(db, author, "payrollProviders", id, {
      archived,
      publisher,
      writer,
      read: (trx) =>
        trx
          .selectFrom("payrollProviders")
          .select(payrollProviderColumns)
          .where("id", "=", id)
          .executeTakeFirstOrThrow(),
    });
  }
}
