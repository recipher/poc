import { contains } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import { type Asker, coveredByHr, platform, type Viewable } from "@poc/fga";
import {
  type ApproverKind,
  approverKinds,
  canApproveAs,
} from "@poc/fga/approvers";
import { listCache } from "@poc/fga/server";
import { type ExpressionBuilder, type Kysely, sql } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";
import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import {
  holidaysFloatBy,
  resolveStandardDay,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { groupedBy } from "../lib/grouped.ts";
import type { WorkingCalendarInput } from "../lib/working-days.ts";
import { readPatterns } from "./held-patterns.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { workingWeekOf } from "./held-working-weeks.server.ts";

export interface TeamSearch {
  managed: Viewable;
  /** Only the Workers of the Accounts with these ids, or `null` for the Unallocated. */
  accounts?: readonly string[] | null;
  archived?: boolean;
  only?: readonly string[];
  page?: number;
  size?: number;
}

export interface NamedAccount {
  id: string;
  name: string;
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

/** Which of Time's sections a User has. */
export interface Sections {
  /** The id of the User's own Worker, whose time is My time off, if they own one. */
  myTime: string | undefined;
  /** Whether they may manage another Worker's time, or are an Administrator. */
  team: boolean;
  /** Whether they're an Administrator. */
  policies: boolean;
  /**
   * The Workers whose time they may manage, their own included, from
   * `can_manage_time`'s list: `"all"` for an Administrator, whose isn't
   * asked.
   */
  managed: Viewable;
  /**
   * Every Worker they own, `myTime` first: whose time they manage but
   * never decide, as nobody is their own Approver (ADR 0071).
   */
  owned: string[];
}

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

/**
 * The Legal Entity of a Worker's Pay group from the Copies: its id, legal
 * name and Account (`null` for an Internal one), Archived if it or the Pay
 * group is. `null` when the Copies don't hold both, or the Worker is in no
 * Pay group.
 */
function legalEntity(eb: ExpressionBuilder<DB, "workerCopies">) {
  return jsonObjectFrom(
    eb
      .selectFrom("payGroupCopies")
      .innerJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "payGroupCopies.legalEntityId",
      )
      .select((inner) => [
        "legalEntityCopies.id",
        "legalEntityCopies.legalName",
        "legalEntityCopies.accountId",
        inner
          .or([
            inner("payGroupCopies.archived", "=", true),
            inner("legalEntityCopies.archived", "=", true),
          ])
          .as("archived"),
      ])
      .whereRef("payGroupCopies.id", "=", "workerCopies.payGroupId"),
  ).as("legalEntity");
}

/**
 * What the Effective Policy of `worker` among `policies` makes their Working
 * days: whether their Holidays are Floating (`holidaysFloatBy`), and how
 * long their Standard day is (`resolveStandardDay`).
 */
const calendarPolicy = (
  policies: Awaited<ReturnType<typeof readPoliciesInUse>>,
  worker: StackWorker,
): { holidaysFloat: boolean; standardDay: number } => ({
  holidaysFloat: holidaysFloatBy(policies, worker),
  standardDay: resolveStandardDay(stackOf(policies, worker)).minutes,
});

/**
 * What the Working days of each Worker with `ids` that the Copy holds are
 * made from in the calendar `years`, by id, as
 * `TimeData.workingCalendarInput` says of one: in as many queries for many
 * Workers as for one, but for one more per Country.
 */
export async function workingCalendarInputs(
  db: Kysely<DB>,
  ids: readonly string[],
  years: readonly number[],
): Promise<Map<string, WorkingCalendarInput>> {
  if (ids.length === 0) return new Map();
  const workers = await db
    .selectFrom("workerCopies")
    .select(["id", "country", "region", "accountId"])
    .select((eb) => [
      eb
        .selectFrom("accountCopies")
        .select("archived")
        .whereRef("accountCopies.id", "=", "workerCopies.accountId")
        .as("accountArchived"),
      jsonObjectFrom(
        eb
          .selectFrom("payGroupCopies")
          .innerJoin(
            "legalEntityCopies",
            "legalEntityCopies.id",
            "payGroupCopies.legalEntityId",
          )
          .select([
            "legalEntityCopies.country",
            "legalEntityCopies.closures",
            "legalEntityCopies.workedHolidays",
          ])
          .whereRef("payGroupCopies.id", "=", "workerCopies.payGroupId")
          .where("payGroupCopies.archived", "=", false)
          .where("legalEntityCopies.archived", "=", false),
      ).as("legalEntity"),
    ])
    .where("id", "=", sql<string>`any(${[...ids]}::text[])`)
    .execute();
  const countries = [...new Set(workers.map(({ country }) => country))];
  if (countries.length === 0) return new Map();
  const [countryYears, patterns, workingWeeks, policies] = await Promise.all([
    db
      .selectFrom("holidayCountryYears")
      .select(["country", "year", "holidays"])
      .where("country", "=", sql<string>`any(${countries}::text[])`)
      .where("year", "=", sql<number>`any(${[...years]}::int[])`)
      .execute(),
    readPatterns(db, ids),
    Promise.all(
      countries.map(
        async (country) => [country, await workingWeekOf(db, country)] as const,
      ),
    ),
    readPoliciesInUse(
      db,
      countries.length === 1 ? (countries[0] as Country) : undefined,
    ),
  ]);
  const weeks = new Map(workingWeeks);
  const yearsOf = groupedBy(
    countryYears,
    ({ country }) => country,
    (its) => its,
  );
  const patternsOf = groupedBy(
    patterns,
    ({ workerId }) => workerId,
    ({ id, from, weeks, minutes }) => ({ id, from, weeks, minutes }),
  );
  return new Map(
    workers.map((worker) => {
      const theirs = patternsOf.get(worker.id);
      return [
        worker.id,
        {
          worker: { country: worker.country, region: worker.region },
          legalEntity: worker.legalEntity,
          workingWeek: weeks.get(worker.country)!,
          ...calendarPolicy(policies, {
            country: worker.country,
            region: worker.region,
            accountId: worker.accountId,
            accountArchived: worker.accountArchived ?? false,
          }),
          countryYears: yearsOf.get(worker.country) ?? [],
          ...(theirs ? { patterns: theirs } : {}),
        },
      ];
    }),
  );
}

/** Time's `TimeData` on `db`, as `time_app`. */
export function createTimeData(db: Kysely<DB>) {
  /**
   * The ids of the Workers in Time's Copy whose email is `email`, ignoring
   * case, the ones in use first: a Worker's email is its Owner's
   * (`packages/worker/README.md`). Copies lag, so FGA decides whether
   * the User owns one.
   */
  async function workerIdsByEmail(email: string) {
    const workers = await db
      .selectFrom("workerCopies")
      .select("id")
      .where(sql<string>`lower(email)`, "=", email.toLowerCase())
      .orderBy("archived")
      .orderBy("id")
      .execute();
    return workers.map(({ id }) => id);
  }

  /**
   * The Workers FGA says the User `asker` asks for may manage the time of
   * (`can_manage_time`), cached per User in Time's database for 5 minutes
   * (ADR 0035). An Administrator manages every Worker's, so ask only
   * someone else. Throws `FgaUnavailable` when FGA doesn't answer and
   * nothing is cached.
   */
  async function managedWorkers(asker: Asker) {
    return asker.listViewable("worker", listCache(db), {
      relation: "can_manage_time",
    });
  }

  /**
   * The ids of the Workers the User with `email` owns, whom `asker` asks
   * for: those of `workerIdsByEmail` that FGA says they're `owner` of,
   * in its order. The first is the one My time off is theirs for. Throws
   * `FgaUnavailable` when FGA doesn't answer.
   */
  async function ownedWorkers(asker: Asker, email: string) {
    const ids = await workerIdsByEmail(email);
    const owns = await Promise.all(
      ids.map((id) => asker.check(`worker:${id}`, "owner")),
    );
    return ids.filter((_, index) => owns[index]);
  }

  return {
    ownedWorkers,

    /**
     * The Accounts in use, by name, that FGA says the User `asker` asks for
     * may view the Workers of (`can_view_workers`): their Owner's and
     * Workforce managers', never a Payroll manager's, cached as
     * `managedWorkers` is. Every one for an Administrator. Throws
     * `FgaUnavailable` when FGA doesn't answer and nothing is cached.
     */
    async managedAccounts(asker: Asker): Promise<NamedAccount[]> {
      const ids = await asker.listViewable("account", listCache(db), {
        relation: "can_view_workers",
      });
      return db
        .selectFrom("accountCopies")
        .select(["id", "name"])
        .where("archived", "=", false)
        .$if(ids !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${ids}::text[])`),
        )
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    /**
     * What Team's Account filter offers: the Accounts of the Workers `managed`,
     * and the one `inUse`, by name, as far as the Copy holds them, and whether
     * any is Unallocated.
     */
    async teamAccounts(
      managed: Viewable,
      inUse: string,
    ): Promise<{ accounts: NamedAccount[]; unallocated: boolean }> {
      const among = db
        .selectFrom("workerCopies")
        .$if(managed !== "all", (qb) =>
          qb.where(
            "workerCopies.id",
            "=",
            sql<string>`any(${managed}::text[])`,
          ),
        );
      const [accounts, unallocated] = await Promise.all([
        db
          .selectFrom("accountCopies")
          .select(["id", "name"])
          .where((eb) =>
            eb.or([
              eb("id", "in", among.select("workerCopies.accountId")),
              eb("id", "=", inUse),
            ]),
          )
          .orderBy("name")
          .orderBy("id")
          .execute(),
        among
          .select("workerCopies.id")
          .where("workerCopies.accountId", "is", null)
          .limit(1)
          .executeTakeFirst(),
      ]);
      return { accounts, unallocated: unallocated !== undefined };
    },

    /**
     * The Accounts whose Approval workflow FGA says the User `asker` asks
     * for may see: their Owner's, HR managers' and Workforce managers',
     * Archived ones too, cached as `managedWorkers` is. Every one for an
     * Administrator. Throws `FgaUnavailable` when FGA doesn't answer and
     * nothing is cached.
     */
    async approvalAccounts(asker: Asker) {
      return asker.listViewable("account", listCache(db), {
        relation: "can_view_approval_workflow",
      });
    },

    /**
     * The Workers the HR teams of the User `asker` asks for cover, Archived
     * ones too (ADR 0123), cached as `managedWorkers` is. Throws
     * `FgaUnavailable` when FGA doesn't answer and nothing is cached.
     */
    async coveredWorkers(asker: Asker) {
      return asker.listHeld("worker", coveredByHr, listCache(db));
    },

    /**
     * The Workers the User `asker` asks for is each kind of approver to
     * (ADR 0126), never their own, cached as `managedWorkers` is: with
     * `listHeld`, as an Administrator is none for being one. Throws
     * `FgaUnavailable` when FGA doesn't answer and nothing is cached.
     */
    async approverLists(
      asker: Asker,
    ): Promise<Record<ApproverKind, ReadonlySet<string>>> {
      const lists = {} as Record<ApproverKind, ReadonlySet<string>>;
      await Promise.all(
        approverKinds.map(async (kind) => {
          lists[kind] = new Set(
            await asker.listHeld("worker", canApproveAs[kind], listCache(db)),
          );
        }),
      );
      return lists;
    },

    /**
     * Which of Time's sections the User with `email` has, whom `asker` asks
     * for (ADR 0071):
     *
     * - **My time off**: the first Worker they own (`ownedWorkers`). An
     *   Administrator's Worker is found the same way, as their lists
     *   aren't asked.
     * - **Team**: an Administrator, or a User whose `managedWorkers` has a
     *   Worker other than their own. An Account Owner who is their
     *   Account's one Worker has none.
     * - **Policies**: an Administrator.
     *
     * Throws `FgaUnavailable` when FGA doesn't answer.
     */
    async sections(asker: Asker, email: string): Promise<Sections> {
      const [administrator, owned] = await Promise.all([
        asker.check(platform, "administrator"),
        ownedWorkers(asker, email),
      ]);
      if (administrator) {
        return {
          myTime: owned[0],
          team: true,
          policies: true,
          managed: "all",
          owned,
        };
      }
      const managed = await managedWorkers(asker);
      const team =
        managed === "all" || managed.some((id) => !owned.includes(id));
      return { myTime: owned[0], team, policies: false, managed, owned };
    },

    /**
     * The page `page` (the last, if past it) of `size` Workers among
     * `managed` whose name, role or Account's name contains `query`, in use
     * or, with `archived`, only Archived, and, with `only`, only those
     * Workers; and how many pages there are. By Account name, then name: a
     * Worker whose Account the Copy doesn't hold yet after those it does,
     * and the Unallocated last.
     */
    async searchTeam(
      query: string,
      {
        managed,
        accounts,
        archived = false,
        only,
        page = 1,
        size = pageSize,
      }: TeamSearch,
    ) {
      const pattern = contains(query);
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
        .$if(accounts !== undefined, (qb) =>
          accounts === null
            ? qb.where("workerCopies.accountId", "is", null)
            : qb.where(
                "workerCopies.accountId",
                "=",
                sql<string>`any(${accounts}::text[])`,
              ),
        )
        .$if(only !== undefined, (qb) =>
          qb.where("workerCopies.id", "=", sql<string>`any(${only}::text[])`),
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
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const workers = await matching
        .select(columns)
        .select("accountCopies.name as accountName")
        .orderBy((eb) => eb("workerCopies.accountId", "is", null))
        .orderBy("accountCopies.name", (ob) => ob.asc().nullsLast())
        .orderBy("workerCopies.accountId")
        .orderBy("workerCopies.name")
        .orderBy("workerCopies.id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages, size, total };
    },

    /**
     * What the Worker with `id`'s Working days are made from in the calendar
     * `years` (ADR 0066), from the Copies: their Country and Region, the
     * Country, Closures and Worked Holidays of the Legal Entity of their Pay
     * group (ADR 0082) if the Copies hold both and neither is Archived,
     * their Country's Country-years held among `years`, their Country's
     * Working week (`workingWeekOf`), and whether their Effective Policy
     * makes their Holidays Floating and how long its Standard day is
     * (`calendarPolicy`), which their Account decides. `undefined` when the Copy doesn't hold the Worker.
     */
    async workingCalendarInput(
      id: string,
      years: readonly number[],
    ): Promise<WorkingCalendarInput | undefined> {
      return (await workingCalendarInputs(db, [id], years)).get(id);
    },

    /** The Account with `id` from the Copy, or `undefined` when it doesn't hold it. */
    async findAccount(id: string) {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name"])
        .where("id", "=", id)
        .executeTakeFirst();
    },

    /**
     * The Worker with `id`, with their Account and their Pay group's Legal
     * Entity from the Copies, or `undefined` when the Copy doesn't hold them.
     */
    async findWorker(id: string) {
      return db
        .selectFrom("workerCopies")
        .select(columns)
        .select([
          "workerCopies.startDate",
          "workerCopies.leavingDate",
          "workerCopies.payGroupId",
        ])
        .select(account)
        .select(legalEntity)
        .where("id", "=", id)
        .executeTakeFirst();
    },
  };
}
