import { expressionBuilder, sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { LegalEntityUser } from "../lib/legal-entity-users.ts";
import { effectivePayrollProviderId } from "../lib/pay-groups.ts";
import type { PayrollProviderRefusal } from "../lib/payroll-provider-refusals.ts";
import { ulid } from "../lib/ulid.ts";
import type { Within } from "./legal-entity-access.server.ts";

import { refuseNewChoice } from "./writes.server.ts";

export interface PayrollProviderListing {
  id: string;
  name: string;
  archived: boolean;
}

export interface PayGroupUser {
  id: string;
  name: string;
  archived: boolean;
  override: boolean;
}

export interface PayrollProviderUser extends LegalEntityUser {
  payGroups: PayGroupUser[];
}

export interface PayrollProviderUsedBy {
  legalEntities: PayrollProviderUser[];
}

export interface PayrollProviderUseData {
  listPayrollProviderUsedBy(
    id: string | undefined,
    options?: { archived?: boolean },
  ): Promise<PayrollProviderUsedBy>;
  payrollProvidersRunning(within: Within): Promise<string[]>;
  payGroupsRunBy(
    legalEntityId: string,
    payrollProviderIds: readonly string[],
  ): Promise<string[]>;
}

/**
 * The id of the Payroll provider that runs the outer query's `pay_groups`
 * row, its `legal_entities` row beside it: `effectivePayrollProviderId`, in
 * SQL (ADR 0050).
 */
const effectiveId = () => {
  const eb = expressionBuilder<DB, "payGroups" | "legalEntities">();
  return eb.fn.coalesce(
    "payGroups.payrollProviderId",
    "legalEntities.payrollProviderId",
  );
};

export function payGroupRunBy(payrollProviderIds: readonly string[]) {
  const eb = expressionBuilder<DB, "payGroups" | "legalEntities">();
  if (payrollProviderIds.length === 0) return eb.lit(false);
  return eb(
    effectiveId(),
    "=",
    sql<string>`any(${payrollProviderIds}::text[])`,
  );
}

/**
 * Whether the outer query's `legal_entities` row has a Pay group, Archived
 * ones too, that one of the Payroll providers `payrollProviderIds` runs now.
 */
export function hasPayGroupRunBy(payrollProviderIds: readonly string[]) {
  const eb = expressionBuilder<DB, "legalEntities">();
  if (payrollProviderIds.length === 0) return eb.lit(false);
  return eb.exists(
    eb
      .selectFrom("payGroups")
      .whereRef("payGroups.legalEntityId", "=", "legalEntities.id")
      .where(payGroupRunBy(payrollProviderIds))
      .select(sql`1`.as("one")),
  );
}

/**
 * Whether the outer query's `legal_entities` row is one that members of the
 * Payroll providers `payrollProviderIds` see (ADR 0110): it names one of
 * them, or has a Pay group one of them runs.
 */
export function legalEntityRunBy(payrollProviderIds: readonly string[]) {
  const eb = expressionBuilder<DB, "legalEntities">();
  if (payrollProviderIds.length === 0) return eb.lit(false);
  return eb.or([
    eb(
      "legalEntities.payrollProviderId",
      "=",
      sql<string>`any(${payrollProviderIds}::text[])`,
    ),
    hasPayGroupRunBy(payrollProviderIds),
  ]);
}

/** How Entities' Payroll providers are used, read from `db`. */
export function createPayrollProviderUseData(
  db: Kysely<DB>,
): PayrollProviderUseData {
  return {
    async listPayrollProviderUsedBy(id, { archived = false } = {}) {
      if (id === undefined || !ulid.test(id)) {
        return { legalEntities: [] };
      }
      const [legalEntities, payGroups] = await Promise.all([
        db
          .selectFrom("legalEntities")
          .select(["id", "legalName", "country", "archived"])
          .where((eb) =>
            eb.or([
              eb("payrollProviderId", "=", id),
              // One a Pay group's override brings in.
              eb.exists(
                eb
                  .selectFrom("payGroups")
                  .select("payGroups.id")
                  .whereRef("payGroups.legalEntityId", "=", "legalEntities.id")
                  .where("payGroups.payrollProviderId", "=", id)
                  .$if(!archived, (qb) =>
                    qb.where("payGroups.archived", "=", false),
                  ),
              ),
            ]),
          )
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
      const payGroupsRun = payGroups.filter(
        (payGroup) =>
          effectivePayrollProviderId(
            payGroup,
            payGroup.legalEntityPayrollProviderId,
          ) === id,
      );
      return {
        legalEntities: legalEntities.map((legalEntity) => ({
          ...legalEntity,
          payGroups: payGroupsRun
            .filter(({ legalEntityId }) => legalEntityId === legalEntity.id)
            .map((payGroup) => ({
              id: payGroup.id,
              name: payGroup.name,
              archived: payGroup.archived,
              override: payGroup.legalEntityPayrollProviderId !== id,
            })),
        })),
      };
    },

    async payrollProvidersRunning(within) {
      const rows =
        within.by === "payGroup"
          ? await db
              .selectFrom("payGroups")
              .innerJoin(
                "legalEntities",
                "legalEntities.id",
                "payGroups.legalEntityId",
              )
              .select(effectiveId().as("id"))
              .where("payGroups.id", "=", within.payGroupId)
              .execute()
          : await db
              .selectFrom("legalEntities")
              .select("payrollProviderId as id")
              .where("id", "=", within.legalEntityId)
              .union(
                db
                  .selectFrom("payGroups")
                  .select((eb) =>
                    eb.ref("payrollProviderId").$notNull().as("id"),
                  )
                  .where("legalEntityId", "=", within.legalEntityId)
                  .where("payrollProviderId", "is not", null),
              )
              .execute();
      return rows.map(({ id }) => id);
    },

    async payGroupsRunBy(legalEntityId, payrollProviderIds) {
      const rows = await db
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select("payGroups.id")
        .where("legalEntities.id", "=", legalEntityId)
        .where(payGroupRunBy(payrollProviderIds))
        .execute();
      return rows.map(({ id }) => id);
    },
  };
}

/**
 * Why a write, in `trx`, can't give a record the Payroll provider `chosen`
 * in place of its `current` one, as `refuseNewChoice` says: an unknown one
 * is `payrollProviderUnavailable`, an Archived one
 * `payrollProviderArchived`.
 */
export function refuseNewPayrollProvider(
  trx: Kysely<DB>,
  chosen: string | null,
  current: string | null = null,
): Promise<PayrollProviderRefusal | undefined> {
  return refuseNewChoice(chosen, current, {
    read: (id) =>
      trx
        .selectFrom("payrollProviders")
        .select("archived")
        .where("id", "=", id)
        .forShare()
        .executeTakeFirst(),
    unavailable: "payrollProviderUnavailable",
    refuse: ({ archived }) =>
      archived ? "payrollProviderArchived" : undefined,
  });
}
