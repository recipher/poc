import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { effectivePayrollProviderId } from "../lib/pay-groups.ts";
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

/** A Legal Entity, as a Payroll provider's Used by tab names it. */
export interface LegalEntityUser {
  id: string;
  legalName: string;
  archived: boolean;
}

/** A Pay group a Payroll provider runs, as its Used by tab lists it. */
export interface PayGroupUser {
  id: string;
  name: string;
  archived: boolean;
}

/**
 * A Legal Entity a Payroll provider runs, with those of its Pay groups the
 * provider runs: the ones that follow it, and any that name it themselves.
 */
export interface PayrollProviderUser extends LegalEntityUser {
  /** Open ones first, then Archived ones, each by name, ignoring case, then id. */
  payGroups: PayGroupUser[];
}

/**
 * A Pay group that names a Payroll provider while its Legal Entity's is
 * another, with its Legal Entity.
 */
export interface PayrollProviderOverride extends PayGroupUser {
  legalEntity: LegalEntityUser;
}

/**
 * What uses a Payroll provider: the Legal Entities it runs, with their
 * Pay groups it runs, then the Pay groups of other Legal Entities that
 * name it (`overrides`).
 */
export interface PayrollProviderUsedBy {
  /** By legal name, then id. */
  legalEntities: PayrollProviderUser[];
  /** By their Legal Entity's legal name and id, then as `payGroups`. */
  overrides: PayrollProviderOverride[];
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
   * What the Payroll provider with `id` runs: the Legal Entities whose
   * provider it is, by legal name, then id, each with its Pay groups whose
   * effective provider it is (`effectivePayrollProviderId`), then, as
   * overrides, the Pay groups that name it while their Legal Entity's is
   * another. The open ones, or, with `archived`, the Archived ones too, a
   * Pay group of an Archived Legal Entity counting as Archived. None for
   * an unknown or malformed id.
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
      if (id === undefined || !ulid.test(id)) {
        return { legalEntities: [], overrides: [] };
      }
      const [legalEntities, payGroups] = await Promise.all([
        db
          .selectFrom("legalEntities")
          .select(["id", "legalName", "archived"])
          .where("payrollProviderId", "=", id)
          .$if(!archived, (qb) => qb.where("archived", "=", false))
          .orderBy("legalName")
          .orderBy("id")
          .execute(),
        // Every Pay group it might run, its own or its Legal Entity's,
        // for `effectivePayrollProviderId` to decide.
        db
          .selectFrom("payGroups")
          .innerJoin(
            "legalEntities",
            "legalEntities.id",
            "payGroups.legalEntityId",
          )
          .select([
            "payGroups.id",
            "payGroups.name",
            "payGroups.archived",
            "payGroups.payrollProviderId",
            "legalEntities.id as legalEntityId",
            "legalEntities.legalName",
            "legalEntities.archived as legalEntityArchived",
            "legalEntities.payrollProviderId as legalEntityPayrollProviderId",
          ])
          .where((eb) =>
            eb.or([
              eb("payGroups.payrollProviderId", "=", id),
              eb("legalEntities.payrollProviderId", "=", id),
            ]),
          )
          .$if(!archived, (qb) =>
            qb
              .where("payGroups.archived", "=", false)
              .where("legalEntities.archived", "=", false),
          )
          .orderBy("legalEntities.legalName")
          .orderBy("legalEntities.id")
          .orderBy("payGroups.archived")
          .orderBy(sql`lower(pay_groups.name)`)
          .orderBy("payGroups.id")
          .execute(),
      ]);
      const run = payGroups.filter(
        (payGroup) =>
          effectivePayrollProviderId(payGroup, {
            payrollProviderId: payGroup.legalEntityPayrollProviderId,
          }) === id,
      );
      const userOf = ({ id, name, archived }: (typeof run)[number]) => ({
        id,
        name,
        archived,
      });
      return {
        legalEntities: legalEntities.map((legalEntity) => ({
          ...legalEntity,
          payGroups: run
            .filter(({ legalEntityId }) => legalEntityId === legalEntity.id)
            .map(userOf),
        })),
        overrides: run
          .filter(
            ({ legalEntityPayrollProviderId }) =>
              legalEntityPayrollProviderId !== id,
          )
          .map((payGroup) => ({
            ...userOf(payGroup),
            legalEntity: {
              id: payGroup.legalEntityId,
              legalName: payGroup.legalName,
              archived: payGroup.legalEntityArchived,
            },
          })),
      };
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
