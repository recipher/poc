import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import {
  sql,
  type Expression,
  type ExpressionBuilder,
  type Kysely,
  type Nullable,
  type SqlBool,
} from "kysely";

import type { DB } from "../../db/types.ts";
import { countingEffects } from "./counting-effects.server.ts";
import { leaveYearsMoving } from "./leave-years-moving.server.ts";
import { newerTemplate } from "../lib/country-templates/index.ts";
import { setsNothing } from "../lib/effective-policy.ts";
import {
  readPoliciesInUse,
  readPolicy,
  templateOf,
} from "./policies-in-use.server.ts";
import { inListOrder } from "./policy-layers.server.ts";
import type { PoliciesData, WorkersUnderPage } from "./policies-data.ts";

/** What picks Workers for a page of them, beside their Account's Copy. */
type WorkerPicking = ExpressionBuilder<
  DB & { accountCopies: Nullable<DB["accountCopies"]> },
  "workerCopies" | "accountCopies"
>;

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
  | "workersWithoutRegion"
  | "countingEffects"
  | "leaveYearsMoving"
  | "listAccounts"
  | "policyChanges"
> {
  /**
   * Page `page` (`size` to a page) of the Workers, Archived ones aside, that
   * `among` picks, by name.
   */
  async function workersAmong(
    among: (eb: WorkerPicking) => Expression<SqlBool>,
    { page = 1, size = pageSize }: { page?: number; size?: number },
  ): Promise<WorkersUnderPage> {
    const found = db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .where("workerCopies.archived", "=", false)
      .where(among);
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
        "workerCopies.region",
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
  }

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

    async policyAt(country, accountId, region = null) {
      const row = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "=", country)
        .where("accountId", accountId === null ? "is" : "=", accountId)
        .where("region", region === null ? "is" : "=", region)
        .where("removed", "=", false)
        .executeTakeFirst();
      return row && readPolicy(db, row.id);
    },

    async listPolicies() {
      const set = await db
        .selectFrom("policyTypes")
        .innerJoin("types", "types.id", "policyTypes.typeId")
        .select(["policyTypes.policyId", "types.id", "types.name"])
        .where("types.archived", "=", false)
        .orderBy(sql`lower(types.name)`)
        .execute();
      const rows = await db
        .selectFrom("policies")
        .leftJoin("accountCopies", "accountCopies.id", "policies.accountId")
        .select((eb) => [
          "policies.id",
          "policies.country",
          "policies.region",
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
                    worker("policies.region", "is", null),
                    worker(
                      "workerCopies.region",
                      "=",
                      worker.ref("policies.region"),
                    ),
                  ]),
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
        .execute();
      const inUse = await readPoliciesInUse(db);
      const listed = rows.map((row) => ({
        id: row.id,
        accountId: row.accountId,
        accountName: row.accountName,
        country: row.country as Country | null,
        region: row.region,
        accountArchived: Boolean(row.accountArchived),
        workers: Number(row.workers),
        types: set
          .filter(({ policyId }) => policyId === row.id)
          .map(({ id, name }) => ({ id, name })),
        newerTemplate:
          newerTemplate({
            template: templateOf(row),
            templateDealtWith: row.templateDealtWith,
          }) !== undefined,
        // Its Archived Types too, unlike `types`.
        empty: inUse.some(
          (policy) => policy.id === row.id && setsNothing(policy),
        ),
      }));
      return inListOrder(listed, ({ accountName }) => accountName);
    },

    workersUnder({ country, region, accountId }, paging = {}) {
      return workersAmong(
        (eb) =>
          eb.and([
            ...(country === null
              ? []
              : [eb("workerCopies.country", "=", country)]),
            ...(region === null
              ? []
              : [eb("workerCopies.region", "=", region)]),
            ...(accountId === null
              ? []
              : [
                  eb("workerCopies.accountId", "=", accountId),
                  eb("accountCopies.archived", "=", false),
                ]),
          ]),
        paging,
      );
    },

    workersWithoutRegion(paging = {}) {
      return workersAmong(
        (eb) =>
          eb.and([
            eb("workerCopies.region", "is", null),
            eb.exists(
              eb
                .selectFrom("policies")
                .select("policies.id")
                .whereRef("policies.country", "=", "workerCopies.country")
                .where("policies.region", "is not", null)
                // An Account's for a Region is only for its own Workers.
                .where((policy) =>
                  policy.or([
                    policy("policies.accountId", "is", null),
                    policy.and([
                      policy(
                        "policies.accountId",
                        "=",
                        policy.ref("workerCopies.accountId"),
                      ),
                      policy("accountCopies.archived", "=", false),
                    ]),
                  ]),
                )
                .where("policies.removed", "=", false),
            ),
          ]),
        paging,
      );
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
