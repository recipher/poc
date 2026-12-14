import { SYSTEM, type Author, type Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import { createEntitlementsData } from "../app/data/entitlements.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { addDays, partsOf } from "../app/lib/days.ts";
import {
  noCarryOver,
  type Family,
  type TypeSettings,
} from "../app/lib/policies.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { dayOf, workingCalendarOf } from "../app/lib/working-days.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";

/**
 * Time's own records off production: Types, Policies, Adjustments and Time
 * off in every state, written through Time's own data functions, so each
 * has its History and counted days, by the seeded Users who would have
 * acted: each Worker for their own Time off, their Account's Owner for its
 * decisions, and System for an Administrator's writes (`administrator`).
 * Dated relative to `today`, the day it runs (or the
 * e2e run's fixed today).
 *
 * It writes only when Time holds no Type at all, so a second deploy, or a
 * run after an Administrator has started, adds and resets nothing. It runs
 * in one transaction, which the migrator's seed already is, and leaves
 * nothing in the outbox and sends nothing: the writes' Events are dropped
 * before it commits. Time off a stage's Copies refuse (a Worker since
 * Archived, say) is left out, so the seed never fails a deploy.
 */
export async function seedRecords(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  if (db.isTransaction) {
    await seedIn(db as Transaction<DB>, today);
  } else {
    await db.transaction().execute((trx) => seedIn(trx, today));
  }
}

async function seedIn(trx: Transaction<DB>, today: string) {
  const anyType = await trx
    .selectFrom("types")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  if (anyType) return;

  const before = new Set(
    (await trx.selectFrom("outbox").select("id").execute()).map(({ id }) => id),
  );
  const db = flattened(trx);
  const publisher = sendingNothing(before);

  const types = await seedTypesAndPolicies(db, publisher);
  await seedAdjustments(db, publisher, types, today);
  await seedTimeOff(db, publisher, types, today);

  // What a drain left behind, should one have given up: never the seed's to
  // send. The outbox held nothing else of Time's, with no Type to announce.
  const left = await trx.selectFrom("outbox").select("id").execute();
  const seeded = left.map(({ id }) => id).filter((id) => !before.has(id));
  if (seeded.length > 0) {
    await trx.deleteFrom("outbox").where("id", "in", seeded).execute();
  }
}

/**
 * `trx` as a database whose `transaction()` runs its work in `trx`, so the
 * data functions, each of which opens its own, write in the seed's one.
 */
function flattened(trx: Transaction<DB>): Kysely<DB> {
  return new Proxy(trx, {
    get(target, property) {
      if (property === "transaction") {
        return () => ({
          execute: <T>(work: (trx: Transaction<DB>) => Promise<T>) =>
            work(target),
        });
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * A publisher that sends nothing: it takes the seed's own Events, so each
 * write's drain drops them, and refuses any already in the outbox, which
 * stay for the real drain.
 */
function sendingNothing(before: ReadonlySet<string>): Publisher<TimeEvent> {
  return {
    async publish(events) {
      const refused = events
        .map(({ detail }) => detail.id)
        .filter((id) => before.has(id));
      if (refused.length > 0) {
        throw new PublishError(
          refused,
          refused.map(() => "Time's seed sends nothing"),
        );
      }
    },
  };
}

/** The value of a write the seed counts on, or throws. */
function valueOf<T>(result: Result<T, string>, what: string): T {
  if (!result.ok) {
    throw new Error(`Time's seed couldn't ${what}: ${result.failure}`);
  }
  return result.value;
}

/** A seeded User as the Author of what they'd have done. */
function seededUser(name: string, email: string): Author {
  return { id: `seed|${email}`, name, email };
}

/** A seeded Worker, by name, and themself as an Author. */
function seededWorker(name: string) {
  const worker = seededWorkers.find((worker) => worker.name === name);
  if (!worker) throw new Error(`Time's seed has no Worker ${name}`);
  return { id: worker.id, author: seededUser(worker.name, worker.email) };
}

/**
 * The Author of what an Administrator would have done: System, since no
 * seeded User is one. A stage's Administrators are made by hand
 * (`npm run fga:administrator`), and locally from `POC_ADMINISTRATORS`, so
 * the seed can't know who they are; alice is one only in the e2e suite's
 * own store, never on a stage.
 */
const administrator: Author = SYSTEM;

/** The seeded Account Owners, who decide their Workers' requests. */
const priya = seededUser("Priya Shah", "priyashah@recipher.co.uk");
const tom = seededUser("Tom Hughes", "tomhughes@recipher.co.uk");

/** The seeded Types' ids, by name. */
type SeededTypes = Record<
  "annual" | "sickness" | "parental" | "inLieu" | "study",
  string
>;

const leave = (allowance: number | null): TypeSettings => ({
  approval: true,
  backdating: "none",
  allowance,
  carryOver: noCarryOver,
});

/**
 * The Types, Study leave Archived, then the Policies: the Default's Types,
 * and the Country and Account Policies over it, by `administrator`.
 */
async function seedTypesAndPolicies(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
): Promise<SeededTypes> {
  const policies = createPoliciesData(db, administrator, publisher);
  const type = async (name: string, family: Family) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`Time's seed couldn't add ${name}`);
    return added.value.id;
  };
  const types: SeededTypes = {
    annual: await type("Annual leave", "leave"),
    sickness: await type("Sickness", "absence"),
    parental: await type("Parental leave", "leave"),
    inLieu: await type("Time off in lieu", "leave"),
    study: await type("Study leave", "leave"),
  };
  valueOf(
    await policies.setTypeArchived(types.study, true),
    "Archive Study leave",
  );

  const set = async (
    policyId: string,
    typeId: string,
    settings: TypeSettings,
  ) =>
    valueOf(
      await policies.setPolicyType(policyId, typeId, settings),
      "set a Policy's Type",
    );
  const policy = async (
    country: "GB" | "NL" | "JP" | "GT",
    accountId?: string,
  ) =>
    valueOf(
      await policies.addPolicy(country, accountId ?? null),
      `add ${country}'s Policy`,
    ).id;

  const { id: defaultPolicy } = await policies.defaultPolicy();
  await set(defaultPolicy, types.annual, leave(25));
  await set(defaultPolicy, types.sickness, {
    approval: false,
    backdating: "unlimited",
    allowance: null,
    carryOver: noCarryOver,
  });
  await set(defaultPolicy, types.parental, leave(null));
  await set(defaultPolicy, types.inLieu, leave(0));

  await set(await policy("GB"), types.annual, leave(28));
  await set(await policy("NL"), types.annual, leave(20));
  const japan = await policy("JP");
  valueOf(
    await policies.setLeaveYear(japan, { day: 1, month: 4 }),
    "set Japan's Leave year",
  );
  await set(japan, types.annual, leave(10));
  valueOf(
    await policies.withdrawPolicyType(await policy("GT"), types.inLieu),
    "withdraw Time off in lieu in Guatemala",
  );
  const acmeNetherlands = await policy(
    "NL",
    seededAccount("Acme Construction"),
  );
  await set(acmeNetherlands, types.annual, leave(27));
  await set(acmeNetherlands, types.sickness, {
    approval: false,
    backdating: 7,
    allowance: null,
    carryOver: noCarryOver,
  });
  return types;
}

/** The Adjustments, for this Leave year, by `administrator`. */
async function seedAdjustments(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  types: SeededTypes,
  today: string,
) {
  const entitlements = createEntitlementsData(db, administrator, publisher);
  const adjust = async (
    worker: string,
    typeId: string,
    days: number,
    reason: string,
  ) => {
    const made = await entitlements.addAdjustment(
      {
        workerId: seededWorker(worker).id,
        typeId,
        days,
        reason,
        leaveYear: "this",
      },
      today,
    );
    if (!made.ok) skipped(`an Adjustment for ${worker}`, made.failure);
  };
  await adjust("Sanne Visser", types.annual, 3, "Carried over from last year");
  await adjust(
    "Nimal Perera",
    types.annual,
    2,
    "Covered the site office through the audit",
  );
  await adjust(
    "Nimal Perera",
    types.annual,
    -2,
    "Added in error: the audit cover was paid as overtime",
  );
  await adjust(
    "Catalina Muñoz",
    types.inLieu,
    1.5,
    "Worked the Saturday concrete pour",
  );
}

/** Says what a stage's Copies kept the seed from writing. */
function skipped(what: string, failure: string) {
  console.warn(`Time's seed left out ${what}: ${failure}`);
}

/**
 * Time off among Acme's and Brightside's Workers, sanne and an Unallocated
 * Worker, in every state: each asked for on an earlier day where it was
 * decided later, so it reads as it would have happened.
 */
async function seedTimeOff(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  types: SeededTypes,
  today: string,
) {
  const as = (author: Author) => createTimeOffData(db, author, publisher);
  const time = createTimeData(db);
  const day = (offset: number) => addDays(today, offset);

  /** A Worker's Working days around today, to date their Time off by. */
  async function calendarOf(workerId: string) {
    const { year } = partsOf(today);
    const input = await time.workingCalendarInput(workerId, [
      year - 1,
      year,
      year + 1,
      year + 2,
    ]);
    if (!input) return undefined;
    const calendar = workingCalendarOf(input);
    const working = (date: string) => dayOf(calendar, date).kind === "working";
    /** The first Working day on or after `from`, or before, going back. */
    const workingFrom = (from: string, step: 1 | -1 = 1) => {
      let date = from;
      while (!working(date)) date = addDays(date, step);
      return date;
    };
    /** `count` Working days from the first on or after `from`. */
    const span = (from: string, count: number): TimeOffSpan => {
      const firstDay = workingFrom(from);
      let lastDay = firstDay;
      for (let n = 1; n < count; n++) {
        lastDay = workingFrom(addDays(lastDay, 1));
      }
      return { firstDay, lastDay, startsAfternoon: false, endsMorning: false };
    };
    return { workingFrom, span };
  }

  /**
   * The Worker named `name`'s story, given their id, themself as an
   * Author and their calendar; left out if Time holds no Copy of them.
   */
  async function story(
    name: string,
    write: (
      worker: { id: string; author: Author },
      calendar: NonNullable<Awaited<ReturnType<typeof calendarOf>>>,
    ) => Promise<void>,
  ) {
    const worker = seededWorker(name);
    const calendar = await calendarOf(worker.id);
    if (!calendar) return skipped(`${name}'s Time off`, "workerNotFound");
    await write(worker, calendar);
  }

  /**
   * Annual leave `worker` asks for on `askedOn`, as Requested, then, if
   * `decide` says so, decided by `approver` the day after; the request,
   * or none when the Copies refuse it.
   */
  async function request(
    worker: { id: string; author: Author },
    span: TimeOffSpan,
    askedOn: string,
    decide?: {
      approver: Author;
      decision: "approved" | "declined";
      reason?: string;
    },
  ) {
    const asked = await as(worker.author).addTimeOff(
      { workerId: worker.id, typeId: types.annual, ...span },
      askedOn,
    );
    if (!asked.ok) {
      return skipped(`Annual leave for ${worker.author.name}`, asked.failure);
    }
    if (decide) {
      const { approver, ...decision } = decide;
      const decided = await as(approver).decideTimeOff(
        { id: asked.value.id, workerId: worker.id, ...decision },
        addDays(askedOn, 1),
      );
      if (!decided.ok) {
        return skipped(`a decision for ${worker.author.name}`, decided.failure);
      }
    }
    return asked.value;
  }

  // Acme Construction, whose Owner Priya decides.
  await story("Sanne Visser", async (sanne, { span }) => {
    const approved = { approver: priya, decision: "approved" } as const;
    // Taken.
    await request(sanne, span(day(-28), 5), day(-42), approved);
    // A Half day: the morning only.
    await request(
      sanne,
      { ...span(day(14), 1), endsMorning: true },
      day(-5),
      approved,
    );
    // Booked.
    await request(sanne, span(day(35), 5), day(-10), approved);
  });
  await story("Aoife Byrne", async (aoife, { span }) => {
    await request(aoife, span(day(21), 5), day(-1));
  });
  await story("Oliver Bennett", async (oliver, { workingFrom }) => {
    // Across the end of the Leave year (1 January's) two weeks on.
    const { year } = partsOf(day(14));
    const lastOfYear = workingFrom(`${year}-12-31`, -1);
    const firstDay = workingFrom(addDays(lastOfYear, -1), -1);
    const firstOfNext = workingFrom(`${year + 1}-01-01`);
    const lastDay = workingFrom(addDays(firstOfNext, 1));
    await request(
      oliver,
      { firstDay, lastDay, startsAfternoon: false, endsMorning: false },
      day(-3),
      { approver: priya, decision: "approved" },
    );
  });

  // Brightside Homes, whose Owner tom decides.
  await story("Luka Kovačević", async (luka, { span }) => {
    // Taken.
    await request(luka, span(day(-56), 5), day(-70), {
      approver: tom,
      decision: "approved",
    });
    // For tom to decide.
    await request(luka, span(day(14), 3), day(-2));
  });
  await story("Esther Maetala", async (esther, { span }) => {
    await request(esther, span(day(7), 5), day(-6), {
      approver: tom,
      decision: "declined",
      reason: "Two of the site team are already off that week.",
    });
    // Approved, then cancelled by Esther today.
    const booked = await request(esther, span(day(28), 5), day(-20), {
      approver: tom,
      decision: "approved",
    });
    if (booked) {
      const cancelled = await as(esther.author).cancelOwnTimeOff(
        { id: booked.id, workerId: esther.id },
        today,
      );
      if (!cancelled.ok) skipped("Esther's cancelling", cancelled.failure);
    }
  });
  await story("Nimal Perera", async (nimal, { span }) => {
    // Over their Balance: Time off in lieu with none granted, recorded by
    // tom, so Approved as entered.
    const recorded = await as(tom).addTimeOff(
      { workerId: nimal.id, typeId: types.inLieu, ...span(day(10), 1) },
      today,
      { recording: true },
    );
    if (!recorded.ok) skipped("Nimal's Time off in lieu", recorded.failure);
  });
  await story("Rosa Tzul", async (rosa, { workingFrom }) => {
    // Open Sickness, since the last Working day before yesterday.
    const opened = await as(rosa.author).addOpenAbsence(
      {
        workerId: rosa.id,
        typeId: types.sickness,
        firstDay: workingFrom(day(-2), -1),
        startsAfternoon: false,
      },
      today,
    );
    if (!opened.ok) skipped("Rosa's Open Sickness", opened.failure);
  });

  // Unallocated: Sickness reported once it was over.
  await story("Hannah Price", async (hannah, { span }) => {
    const reported = await as(hannah.author).addTimeOff(
      { workerId: hannah.id, typeId: types.sickness, ...span(day(-9), 2) },
      today,
    );
    if (!reported.ok) skipped("Hannah's Sickness", reported.failure);
  });
}
