import { contains } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import type { Asker, Viewable } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type ExpressionBuilder, type Kysely, sql } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";
import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import { resolveHolidays, stackOf } from "../lib/effective-policy.ts";
import { fixedHolidays, type HolidaysKind } from "../lib/policies.ts";
import type { WorkingCalendarInput } from "../lib/working-days.ts";
import { workingWeekOf } from "./working-weeks.server.ts";

/** Which page of which Workers Team's list shows. */
export interface TeamSearch {
  /** The Worker ids the User may manage the time of, or `"all"` for an Administrator. */
  managed: Viewable;
  /** Only Archived Workers, rather than only those in use. */
  archived?: boolean;
  /** Only Workers with a request to decide. */
  decide?: boolean;
  /** The User's own Worker, whose requests aren't theirs to decide. */
  own?: string;
  page?: number;
  size?: number;
}

/** What Time's loaders read, from its Copies, as `time_app`. Nothing writes. */
export type TimeData = ReturnType<typeof createTimeData>;

/** A Worker as Team's list shows them, with their Account's name from the Copy, if it holds it. */
export type ListedWorker = Awaited<
  ReturnType<TimeData["searchTeam"]>
>["workers"][number];

/** A Worker as their page shows them. */
export type FoundWorker = NonNullable<
  Awaited<ReturnType<TimeData["findWorker"]>>
>;

/** Each route's `TimeData`, which the root middleware sets for the request. */
export const timeDataContext = createContext<TimeData>();

/** The columns of a Worker Team's list and their page read. */
const columns = [
  "workerCopies.id",
  "workerCopies.name",
  "workerCopies.role",
  "workerCopies.status",
  "workerCopies.country",
  "workerCopies.region",
  "workerCopies.accountId",
  "workerCopies.archived",
] as const;

/** A Worker's Account from the Copy, or `null` when it doesn't hold it. */
function account(eb: ExpressionBuilder<DB, "workerCopies">) {
  return jsonObjectFrom(
    eb
      .selectFrom("accountCopies")
      .select(["name", "country", "archived"])
      .whereRef("accountCopies.id", "=", "workerCopies.accountId"),
  ).as("account");
}

/** What a Policy in use says of Holidays, from its row. */
export interface PolicyHolidaysRow {
  id: string;
  country: string | null;
  accountId: string | null;
  holidays: HolidaysKind | null;
  holidaysTypeId: string | null;
}

/**
 * Whether, by the Policies in use `policies`, the Effective Policy of a
 * Worker in `country` with the Account `accountId` makes their Holidays
 * Floating (ADR 0078): the lowest Policy of their stack that sets them
 * wins, and they're Fixed where none does. Their Account's Policy plays no
 * part while `accountArchived`.
 */
export function holidaysFloatBy(
  policies: readonly PolicyHolidaysRow[],
  worker: {
    country: string;
    accountId: string | null;
    accountArchived: boolean;
  },
): boolean {
  const layers = policies.map(
    ({ id, country, accountId, holidays, holidaysTypeId }) => ({
      id,
      country,
      accountId,
      leaveYear: null,
      entries: {},
      holidays:
        holidays === "floating"
          ? { kind: "floating" as const, typeId: holidaysTypeId! }
          : holidays && fixedHolidays,
    }),
  );
  return resolveHolidays(stackOf(layers, worker)).holidays.kind === "floating";
}

/**
 * Whether the Effective Policy of a Worker in `country` with the Account
 * `accountId` makes their Holidays Floating (`holidaysFloatBy`), read on
 * `on`.
 */
async function holidaysFloat(
  on: Kysely<DB>,
  worker: {
    country: string;
    accountId: string | null;
    accountArchived: boolean;
  },
): Promise<boolean> {
  const policies = await on
    .selectFrom("policies")
    .select(["id", "country", "accountId", "holidays", "holidaysTypeId"])
    .where("removed", "=", false)
    .where((eb) =>
      eb.or([
        eb("country", "is", null),
        eb("country", "=", worker.country as Country),
      ]),
    )
    .execute();
  return holidaysFloatBy(policies, worker);
}

/** Time's `TimeData` on `db`, as `time_app`. */
export function createTimeData(db: Kysely<DB>) {
  return {
    /**
     * The Workers FGA says the User `asker` asks for may manage the time of
     * (`can_manage_time`), cached per User in Time's database for 5 minutes
     * (ADR 0035). An Administrator manages every Worker's, so ask only
     * someone else. Throws `FgaUnavailable` when FGA doesn't answer and
     * nothing is cached.
     */
    async managedWorkers(asker: Asker) {
      return asker.listViewable("worker", listCache(db), {
        relation: "can_manage_time",
      });
    },

    /**
     * The ids of the Workers in Time's Copy whose email is `email`, ignoring
     * case, the ones in use first: a Worker's email is its Owner's
     * (`packages/worker/README.md`). Copies lag, so FGA decides whether
     * the User owns one.
     */
    async workerIdsByEmail(email: string) {
      const workers = await db
        .selectFrom("workerCopies")
        .select("id")
        .where(sql<string>`lower(email)`, "=", email.toLowerCase())
        .orderBy("archived")
        .orderBy("id")
        .execute();
      return workers.map(({ id }) => id);
    },

    /**
     * The page `page` (the last, if past it) of `size` Workers among
     * `managed` whose name, role or Account's name contains `query`, in use
     * or, with `archived`, only Archived, and, with `decide`, only those
     * with a request to decide; and how many pages there are. By Account
     * name, then name: a Worker whose Account the Copy doesn't hold yet
     * after those it does, and the Unallocated last. Each Worker comes with
     * how many requests they have to decide (`toDecide`), and `waiting` is
     * how many there are among every Worker of `managed`, whatever the
     * search: none of them the User's `own`.
     */
    async searchTeam(
      query: string,
      {
        managed,
        archived = false,
        decide = false,
        own,
        page = 1,
        size = pageSize,
      }: TeamSearch,
    ) {
      const pattern = contains(query);
      const requested = db
        .selectFrom("timeOff")
        .where("timeOff.state", "=", "requested")
        .$if(own !== undefined, (qb) =>
          qb.where("timeOff.workerId", "!=", own!),
        );
      const matching = db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .$if(managed !== "all", (qb) =>
          qb.where(
            "workerCopies.id",
            "=",
            sql<string>`any(${managed}::text[])`,
          ),
        )
        .where("workerCopies.archived", "=", archived)
        .$if(decide, (qb) =>
          qb.where((eb) =>
            eb.exists(
              requested
                .select("timeOff.id")
                .where("timeOff.workerId", "=", eb.ref("workerCopies.id")),
            ),
          ),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("workerCopies.name", "ilike", pattern!),
              eb("workerCopies.role", "ilike", pattern!),
              eb("accountCopies.name", "ilike", pattern!),
            ]),
          ),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const [workers, { waiting }] = await Promise.all([
        matching
          .select(columns)
          .select("accountCopies.name as accountName")
          .select((eb) =>
            requested
              .select((inner) => inner.fn.countAll<string>().as("count"))
              .where("timeOff.workerId", "=", eb.ref("workerCopies.id"))
              .as("toDecide"),
          )
          .orderBy((eb) => eb("workerCopies.accountId", "is", null))
          .orderBy("accountCopies.name", (ob) => ob.asc().nullsLast())
          .orderBy("workerCopies.accountId")
          .orderBy("workerCopies.name")
          .orderBy("workerCopies.id")
          .limit(size)
          .offset(offsetOf(shown, size))
          .execute(),
        requested
          .$if(managed !== "all", (qb) =>
            qb.where(
              "timeOff.workerId",
              "=",
              sql<string>`any(${managed}::text[])`,
            ),
          )
          .select((eb) => eb.fn.countAll<string>().as("waiting"))
          .executeTakeFirstOrThrow(),
      ]);
      return {
        workers: workers.map(({ toDecide, ...worker }) => ({
          ...worker,
          toDecide: Number(toDecide ?? 0),
        })),
        waiting: Number(waiting),
        page: shown,
        pages,
      };
    },

    /**
     * What the Worker with `id`'s Working days are made from in the calendar
     * `years` (ADR 0066), from the Copies: their Country and Region, their
     * Account's Country, Closures and Worked Holidays if the Copy holds it,
     * their Country's Country-years held among `years`, their Country's
     * Working week (`workingWeekOf`), and whether their Effective Policy
     * makes their Holidays Floating (`holidaysFloat`).
     * `undefined` when the Copy doesn't hold the Worker.
     */
    async workingCalendarInput(
      id: string,
      years: readonly number[],
    ): Promise<WorkingCalendarInput | undefined> {
      const worker = await db
        .selectFrom("workerCopies")
        .select(["country", "region", "accountId"])
        .select((eb) =>
          jsonObjectFrom(
            eb
              .selectFrom("accountCopies")
              .select(["country", "archived", "closures", "workedHolidays"])
              .whereRef("accountCopies.id", "=", "workerCopies.accountId"),
          ).as("account"),
        )
        .where("id", "=", id)
        .executeTakeFirst();
      if (!worker) return undefined;
      const countryYears = await db
        .selectFrom("holidayCountryYears")
        .select(["country", "year", "holidays"])
        .where("country", "=", worker.country)
        .where("year", "=", sql<number>`any(${[...years]}::int[])`)
        .execute();
      return {
        worker: { country: worker.country, region: worker.region },
        account: worker.account,
        workingWeek: await workingWeekOf(db, worker.country),
        floating: await holidaysFloat(db, {
          country: worker.country,
          accountId: worker.accountId,
          accountArchived: worker.account?.archived ?? false,
        }),
        countryYears,
      };
    },

    /**
     * The Worker with `id`, with their Account from the Copy, or
     * `undefined` when the Copy doesn't hold them.
     */
    async findWorker(id: string) {
      return db
        .selectFrom("workerCopies")
        .select(columns)
        .select(["workerCopies.startDate", "workerCopies.leavingDate"])
        .select(account)
        .where("id", "=", id)
        .executeTakeFirst();
    },
  };
}
