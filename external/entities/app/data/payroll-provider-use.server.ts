import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { PayrollProvider } from "../lib/payroll-providers.ts";
import { payrollProviderColumns } from "./payroll-providers.server.ts";

/**
 * A record's Payroll provider, as the pages name it: its id, its name, and
 * whether it's Archived, as a Legal Entity's header shows it.
 */
export interface PayrollProviderListing {
  id: string;
  name: string;
  archived: boolean;
}

/** A Legal Entity a Payroll provider runs, as its Used by tab lists it. */
export interface PayrollProviderUser {
  id: string;
  legalName: string;
  archived: boolean;
}

/** What uses a Payroll provider: the Legal Entities it runs. */
export interface PayrollProviderUsedBy {
  /** By legal name, then id. */
  legalEntities: PayrollProviderUser[];
}

/**
 * Why a record can't newly choose the Payroll provider it names: it's
 * Archived (`payrollProviderArchived`), or there's no such Payroll provider
 * (`payrollProviderUnavailable`).
 */
export type PayrollProviderRefusal =
  "payrollProviderArchived" | "payrollProviderUnavailable";

/**
 * What Entities' loaders read of how its Payroll providers are used, for
 * the pickers that choose one and a Payroll provider's Used by tab.
 */
export interface PayrollProviderUseData {
  /**
   * Every Payroll provider, Archived ones too, by name, ignoring case, then
   * Country and id: for a picker, which offers the open ones and a record's
   * current one, and to name the ones a History records by id.
   */
  listPayrollProviders(): Promise<PayrollProvider[]>;
  /**
   * The Legal Entities the Payroll provider with `id` runs, by legal name,
   * then id: the open ones, or, with `archived`, the Archived ones too.
   * None for an unknown or malformed id.
   */
  listPayrollProviderUsedBy(
    id: string | undefined,
    options?: { archived?: boolean },
  ): Promise<PayrollProviderUsedBy>;
}

/** A ULID, as every Payroll provider's id is. */
const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** How Entities' Payroll providers are used, read from `db`. */
export function createPayrollProviderUseData(
  db: Kysely<DB>,
): PayrollProviderUseData {
  return {
    async listPayrollProviders() {
      return db
        .selectFrom("payrollProviders")
        .select(payrollProviderColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("country")
        .orderBy("id")
        .execute();
    },

    async listPayrollProviderUsedBy(id, { archived = false } = {}) {
      if (id === undefined || !ulid.test(id)) return { legalEntities: [] };
      const legalEntities = await db
        .selectFrom("legalEntities")
        .select(["id", "legalName", "archived"])
        .where("payrollProviderId", "=", id)
        .$if(!archived, (qb) => qb.where("archived", "=", false))
        .orderBy("legalName")
        .orderBy("id")
        .execute();
      return { legalEntities };
    },
  };
}

/**
 * Why a write, in `trx`, can't newly choose the Payroll provider with `id`,
 * read as it is now, or `undefined` if it's open. Its row is shared-locked,
 * so it can't be Archived until the write commits. Only for a newly chosen
 * one: a record may keep the one it has, Archived or not.
 */
export async function refusePayrollProvider(
  trx: Kysely<DB>,
  id: string,
): Promise<PayrollProviderRefusal | undefined> {
  if (!ulid.test(id)) return "payrollProviderUnavailable";
  const provider = await trx
    .selectFrom("payrollProviders")
    .select("archived")
    .where("id", "=", id)
    .forShare()
    .executeTakeFirst();
  if (!provider) return "payrollProviderUnavailable";
  return provider.archived ? "payrollProviderArchived" : undefined;
}
