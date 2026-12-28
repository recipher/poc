import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import { readHistory } from "@poc/history";
import { byCountryName, type Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { countingEffects } from "./counting-effects.server.ts";
import { leaveYearsMoving } from "./leave-years-moving.server.ts";
import { newerTemplate } from "../lib/country-templates/index.ts";
import {
  readPoliciesInUse,
  readPolicy,
  templateOf,
} from "./policies-in-use.server.ts";
import type { ListedPolicy, PoliciesData } from "./policies-data.ts";

/** Time's Policies as their pages read them, and the Workers and Accounts under them. */
export function createPolicyReads(
  db: Kysely<DB>,
): Pick<
  PoliciesData,
  | "defaultPolicy"
  | "policiesInUse"
  | "policyAt"
  | "listPolicies"
  | "workersUnder"
  | "countingEffects"
  | "leaveYearsMoving"
  | "listAccounts"
  | "policyChanges"
> {
  return {
    async defaultPolicy() {
      const { id } = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "is", null)
        .executeTakeFirstOrThrow();
      return readPolicy(db, id);
    },

    policiesInUse() {
      return readPoliciesInUse(db);
    },

    async policyAt(country, accountId) {
      const row = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "=", country)
        .where("accountId", accountId === null ? "is" : "=", accountId)
        .where("region", "is", null)
        .where("removed", "=", false)
        .executeTakeFirst();
      return row && readPolicy(db, row.id);
    },

    async listPolicies() {
      const rows = await db
        .selectFrom("policies")
        .leftJoin("accountCopies", "accountCopies.id", "policies.accountId")
        .select((eb) => [
          "policies.id",
          "policies.country",
          "policies.accountId",
          "policies.templateCode",
          "policies.templateVersion",
          "policies.templateDealtWith",
          "accountCopies.name as accountName",
          eb.fn
            .coalesce("accountCopies.archived", eb.val(false))
            .as("accountArchived"),
          eb
            .selectFrom("workerCopies")
            .select((count) => count.fn.countAll<string>().as("count"))
            .where("workerCopies.archived", "=", false)
            .where((worker) =>
              worker.or([
                worker("policies.country", "is", null),
                worker.and([
                  worker(
                    "workerCopies.country",
                    "=",
                    worker.ref("policies.country"),
                  ),
                  worker.or([
                    worker("policies.accountId", "is", null),
                    worker.and([
                      worker(
                        "workerCopies.accountId",
                        "=",
                        worker.ref("policies.accountId"),
                      ),
                      worker("accountCopies.archived", "=", false),
                    ]),
                  ]),
                ]),
              ]),
            )
            .as("workers"),
        ])
        .where("policies.removed", "=", false)
        .where("policies.region", "is", null)
        .execute();
      const listed = rows.map((row) => ({
        id: row.id,
        accountId: row.accountId,
        accountName: row.accountName,
        country: row.country as Country | null,
        accountArchived: Boolean(row.accountArchived),
        workers: Number(row.workers),
        newerTemplate:
          newerTemplate({
            template: templateOf(row),
            templateDealtWith: row.templateDealtWith,
          }) !== undefined,
      }));
      const byName = (a: ListedPolicy, b: ListedPolicy) =>
        (a.accountName ?? "").localeCompare(b.accountName ?? "") ||
        a.id.localeCompare(b.id);
      const countries = listed
        .filter((policy) => policy.country !== null && !policy.accountId)
        .sort((a, b) => byCountryName(a.country!, b.country!));
      return [
        ...listed.filter((policy) => policy.country === null),
        ...countries.flatMap((country) => [
          country,
          ...listed
            .filter(
              (policy) =>
                policy.country === country.country && policy.accountId,
            )
            .sort(byName),
        ]),
      ];
    },

    async workersUnder(
      { country, accountId },
      { page = 1, size = pageSize } = {},
    ) {
      let found = db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .where("workerCopies.archived", "=", false);
      if (country !== null) {
        found = found.where("workerCopies.country", "=", country);
      }
      if (accountId !== null) {
        found = found
          .where("workerCopies.accountId", "=", accountId)
          .where("accountCopies.archived", "=", false);
      }
      const { count } = await found
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const workers = await found
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.serviceDate",
          "workerCopies.leavingDate",
          "accountCopies.name as accountName",
          eb.fn
            .coalesce("accountCopies.archived", eb.val(false))
            .as("accountArchived"),
        ])
        .orderBy(sql`lower(worker_copies.name)`)
        .orderBy("workerCopies.id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages, total };
    },

    countingEffects(layer, change, today) {
      return countingEffects(db, layer, change, today);
    },

    leaveYearsMoving(layer, leaveYear, today) {
      return leaveYearsMoving(db, layer, leaveYear, today);
    },

    async listAccounts() {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async policyChanges(id, page = 1) {
      const types = await db.selectFrom("types").select("id").execute();
      return readHistory(db, {
        records: [
          { record: "policy", id },
          ...types.map((type) => ({ record: "type", id: type.id })),
        ],
        page,
      });
    },
  };
}
