// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { drainAfterWrite, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { CarryOverRule } from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readDaysGiven } from "./days-given.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// What follows each write that changes a Worker's Time off, whichever it
// is: its days given, the days given back to an Open Absence that ran into
// it, the Carry-overs of the closed Leave years it reaches, and its Change
// and Event. Each case has its own Worker, in Tonga, which Time holds no
// Holidays for. Their Leave is Tuesday 29 and Wednesday 30 December and
// their Open Absence from Monday 28th, whichever the case has, entered on 11
// January, once the Carry-overs out of 2026 were made: 25 days of Annual
// leave and 10 of Sickness.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const data = createTimeOffData(db, alice, publisher);
const policies = createPoliciesData(db, alice, memoryPublisher());

/** The day the Carry-overs out of 2026 are made. */
const madeOn = "2027-01-05";
const today = "2027-01-11";

let annual: { id: string };
let sickness: { id: string };

const names = [
  "adds",
  "reports",
  "moves",
  "crosses",
  "cancels",
  "declines",
  "approves",
  "ends",
  "corrects",
  "archived",
  "raced",
  "racedCancel",
] as const;
const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;

/** The Worker of the case named `name`. */
const workerOf = (name: (typeof names)[number]): WorkerRecord => ({
  id: `01KH0000000000000000000X${String(names.indexOf(name)).padStart(2, "0")}`,
  name: `Worker who ${name}`,
  role: sione.role,
  location: sione.location,
  status: sione.status,
  email: `${name}@example.com`,
  country: sione.country,
  region: null,
  startDate: "2020-01-01",
  leavingDate: null,
  accountId: null,
  payGroupId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-01-01T00:00:00.000Z",
  updatedBy: alice,
});

const receives = (
  worker: WorkerRecord,
  detailType: "Worker added" | "Worker archived",
  on: string,
) =>
  receive(
    db,
    {
      source: "poc.worker",
      detailType,
      detail: {
        id: `${worker.id.slice(0, 22)}V${worker.version}${worker.id.slice(-2)}`,
        by: alice,
        worker,
      },
    },
    on,
  );

beforeAll(async () => {
  const carrying = (cap: number): CarryOverRule => ({
    tiers: [{ cap, expiryMonths: null }],
    deficitCarries: false,
    protectedBy: [],
  });
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, family, allowance] of [
    ["Annual leave", "leave", 25],
    ["Sickness", "absence", 10],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: family === "leave",
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          allowance,
          carryOver: carrying(allowance),
        },
      },
      setUpDay,
    );
    if (family === "leave") annual = added.value;
    else sickness = added.value;
  }
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  for (const name of names) {
    await receives(workerOf(name), "Worker added", "2026-01-01");
  }
  await makeCarryOvers(db, madeOn);
});

/** Asks for Annual leave from `firstDay` to `lastDay` of `workerId`. */
async function asked(workerId: string, firstDay: string, lastDay = firstDay) {
  const added = await data.addTimeOff(
    {
      workerId,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value.id;
}

/** Reports Open Absence of `workerId` from Monday 28 December. */
async function reported(workerId: string) {
  const added = await data.addOpenAbsence(
    {
      workerId,
      typeId: sickness.id,
      firstDay: "2026-12-28",
      startsAfternoon: false,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value.id;
}

/**
 * What each fixing again of `workerId`'s Carry-overs left over, by its
 * Type: each one's in order, none for its making.
 */
async function carryOverChanges(workerId: string) {
  const changes = [];
  for (const { id, typeId } of await readCarryOvers(db, [workerId])) {
    const type = typeId === annual.id ? "Annual leave" : "Sickness";
    for (const { version, by, reason, after } of (
      await readHistory(db, { record: "carry-over", id })
    ).changes) {
      if (version === 1) continue;
      expect(by).toEqual(SYSTEM);
      expect(reason).toBe("Time off in the year changed");
      changes.push({
        version,
        change: `${type} ${(after as { leftOver: number }).leftOver}`,
      });
    }
  }
  return changes
    .sort((a, b) => a.version - b.version || (a.change < b.change ? -1 : 1))
    .map(({ change }) => change);
}

/** The days the Time off with `id` counts, month and day. */
const daysOf = async (id: string) =>
  (
    await db
      .selectFrom("timeOffDays")
      .select("date")
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date }) => date.slice(5));

/** The Time off with `id`'s runs of days given, on a line each. */
const givenOf = async (id: string) =>
  (await readDaysGiven(db, [id])).map(
    ({ firstDay, lastDay, givenOn }) =>
      `${firstDay} to ${lastDay ?? "open"} on ${givenOn}`,
  );

/**
 * What `write` leaves of the Time off with `id`, on `workerId`: its days,
 * its days given, its latest Change, the Events sent of it, and the
 * Carry-overs' new Changes.
 */
async function after(
  { workerId, id }: { workerId: string; id: () => string },
  write: () => Promise<unknown>,
) {
  const carried = (await carryOverChanges(workerId)).length;
  const sent = publisher.published.length;
  await write();
  // A receiver leaves its Events to its own drain.
  await drainAfterWrite(db, publisher);
  const events = publisher.published.slice(sent);
  const [change] = (await readHistory(db, { record: "time-off", id: id() }))
    .changes;
  const mine = events.filter(
    ({ detail }) => "timeOff" in detail && detail.timeOff.id === id(),
  );
  return {
    days: await daysOf(id()),
    given: await givenOf(id()),
    change: change && {
      kind: change.kind,
      version: change.version,
      reason: change.reason ?? null,
      before: change.before,
      ...(change.kind === "added" ? {} : { after: change.after }),
    },
    events: mine.map(({ detailType, detail }) => {
      const { timeOff, ...rest } = detail as {
        timeOff: { state: string; days: number | null; minutes: number | null };
        before?: unknown;
        reason?: string;
      };
      return {
        detailType,
        state: timeOff.state,
        days: timeOff.days,
        minutes: timeOff.minutes,
        before: rest.before ?? null,
        reason: rest.reason ?? null,
      };
    }),
    carryOvers: (await carryOverChanges(workerId)).slice(carried),
  };
}

/** The Leave asked for and the Open Absence that ran into it. */
async function ranInto(name: (typeof names)[number]) {
  const { id: workerId } = workerOf(name);
  const leave = await asked(workerId, "2026-12-29", "2026-12-30");
  const open = await reported(workerId);
  expect((await daysOf(open)).slice(0, 3)).toEqual(["12-28", "12-31", "01-01"]);
  return { workerId, leave, open };
}

describe("What follows a write to Time off", () => {
  it("adds it", async () => {
    const { id: workerId } = workerOf("adds");
    let id = "";
    expect(
      await after({ workerId, id: () => id }, async () => {
        id = await asked(workerId, "2026-12-29", "2026-12-30");
      }),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Annual leave 23",
        ],
        "change": {
          "before": null,
          "kind": "added",
          "reason": null,
          "version": 1,
        },
        "days": [
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": null,
            "days": 2,
            "detailType": "Time off added",
            "minutes": 960,
            "reason": null,
            "state": "requested",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
  });

  it("reports Open Absence", async () => {
    const { id: workerId } = workerOf("reports");
    let id = "";
    expect(
      await after({ workerId, id: () => id }, async () => {
        id = await reported(workerId);
      }),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 6",
        ],
        "change": {
          "before": null,
          "kind": "added",
          "reason": null,
          "version": 1,
        },
        "days": [
          "12-28",
          "12-29",
          "12-30",
          "12-31",
          "01-01",
          "01-04",
          "01-05",
          "01-06",
          "01-07",
          "01-08",
          "01-11",
        ],
        "events": [
          {
            "before": null,
            "days": null,
            "detailType": "Time off added",
            "minutes": null,
            "reason": null,
            "state": "recorded",
          },
        ],
        "given": [
          "2026-12-28 to open on 2027-01-11",
        ],
      }
    `);
  });

  it("changes its dates", async () => {
    const { workerId, leave, open } = await ranInto("moves");
    expect(
      await after({ workerId, id: () => leave }, () =>
        data.changeOwnTimeOff(
          {
            id: leave,
            workerId,
            firstDay: "2026-12-29",
            lastDay: "2026-12-29",
            startsAfternoon: false,
            endsMorning: false,
          },
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Annual leave 24",
          "Sickness 7",
        ],
        "change": {
          "after": {
            "days": 1,
            "lastDay": "2026-12-29",
          },
          "before": {
            "days": 2,
            "lastDay": "2026-12-30",
          },
          "kind": "edited",
          "reason": null,
          "version": 2,
        },
        "days": [
          "12-29",
        ],
        "events": [
          {
            "before": {
              "days": 2,
              "lastDay": "2026-12-30",
            },
            "days": 1,
            "detailType": "Time off changed",
            "minutes": 480,
            "reason": null,
            "state": "requested",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-29 on 2027-01-11",
        ],
      }
    `);
    expect((await daysOf(open)).slice(0, 3)).toEqual([
      "12-28",
      "12-30",
      "12-31",
    ]);
  });

  it("fixes the closed Leave year's Carry-over whether its dates leave the year or come into it", async () => {
    const { id: workerId } = workerOf("crosses");
    const id = await asked(workerId, "2026-12-29", "2026-12-30");
    const movedTo = async (firstDay: string, lastDay: string) =>
      (
        await after({ workerId, id: () => id }, () =>
          data.changeOwnTimeOff(
            {
              id,
              workerId,
              firstDay,
              lastDay,
              startsAfternoon: false,
              endsMorning: false,
            },
            today,
          ),
        )
      ).carryOvers;

    expect(await movedTo("2027-01-19", "2027-01-20")).toEqual([
      "Annual leave 25",
    ]);
    expect(await movedTo("2026-12-29", "2026-12-30")).toEqual([
      "Annual leave 23",
    ]);
  });

  it("cancels it", async () => {
    const { workerId, leave, open } = await ranInto("cancels");
    expect(
      await after({ workerId, id: () => leave }, () =>
        data.cancelOwnTimeOff({ id: leave, workerId }, today),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Annual leave 25",
          "Sickness 6",
        ],
        "change": {
          "after": {
            "state": "cancelled",
          },
          "before": {
            "state": "requested",
          },
          "kind": "edited",
          "reason": null,
          "version": 2,
        },
        "days": [
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "state": "requested",
            },
            "days": 2,
            "detailType": "Time off changed",
            "minutes": 960,
            "reason": null,
            "state": "cancelled",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
    expect((await daysOf(open)).slice(0, 4)).toEqual([
      "12-28",
      "12-29",
      "12-30",
      "12-31",
    ]);
  });

  it("declines it", async () => {
    const { workerId, leave, open } = await ranInto("declines");
    expect(
      await after({ workerId, id: () => leave }, () =>
        data.decideTimeOff(
          { id: leave, workerId, decision: "declined", reason: "Year end" },
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Annual leave 25",
          "Sickness 6",
        ],
        "change": {
          "after": {
            "state": "declined",
          },
          "before": {
            "state": "requested",
          },
          "kind": "edited",
          "reason": "Year end",
          "version": 2,
        },
        "days": [
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "state": "requested",
            },
            "days": 2,
            "detailType": "Time off changed",
            "minutes": 960,
            "reason": "Year end",
            "state": "declined",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
    expect((await daysOf(open)).slice(0, 4)).toEqual([
      "12-28",
      "12-29",
      "12-30",
      "12-31",
    ]);
  });

  it("approves it, which frees and takes no day", async () => {
    const { workerId, leave, open } = await ranInto("approves");
    const held = await daysOf(open);
    expect(
      await after({ workerId, id: () => leave }, () =>
        data.decideTimeOff(
          { id: leave, workerId, decision: "approved" },
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [],
        "change": {
          "after": {
            "state": "approved",
          },
          "before": {
            "state": "requested",
          },
          "kind": "edited",
          "reason": null,
          "version": 2,
        },
        "days": [
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "state": "requested",
            },
            "days": 2,
            "detailType": "Time off changed",
            "minutes": 960,
            "reason": null,
            "state": "approved",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
    expect(await daysOf(open)).toEqual(held);
  });

  it("ends Open Absence, then cancels it", async () => {
    const { id: workerId } = workerOf("ends");
    const open = await reported(workerId);
    expect(
      await after({ workerId, id: () => open }, () =>
        data.endOpenAbsence(
          { id: open, workerId, lastDay: "2026-12-30", endsMorning: false },
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 7",
        ],
        "change": {
          "after": {
            "days": 3,
            "lastDay": "2026-12-30",
          },
          "before": {
            "days": null,
            "lastDay": null,
          },
          "kind": "edited",
          "reason": null,
          "version": 2,
        },
        "days": [
          "12-28",
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "days": null,
              "lastDay": null,
            },
            "days": 3,
            "detailType": "Time off changed",
            "minutes": 1440,
            "reason": null,
            "state": "recorded",
          },
        ],
        "given": [
          "2026-12-28 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
    const again = await after({ workerId, id: () => open }, () =>
      data.cancelTimeOff({ id: open, workerId, reason: "Not ill" }, today),
    );
    expect(again).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 10",
        ],
        "change": {
          "after": {
            "state": "cancelled",
          },
          "before": {
            "state": "recorded",
          },
          "kind": "edited",
          "reason": "Not ill",
          "version": 3,
        },
        "days": [
          "12-28",
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "state": "recorded",
            },
            "days": 3,
            "detailType": "Time off changed",
            "minutes": 1440,
            "reason": "Not ill",
            "state": "cancelled",
          },
        ],
        "given": [
          "2026-12-28 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
  });

  it("corrects Open Absence's first day, then cancels it while open", async () => {
    const { workerId, open } = await ranInto("corrects");
    expect(
      await after({ workerId, id: () => open }, () =>
        data.correctOpenAbsence(
          {
            id: open,
            workerId,
            firstDay: "2026-12-31",
            startsAfternoon: false,
          },
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 9",
        ],
        "change": {
          "after": {
            "firstDay": "2026-12-31",
          },
          "before": {
            "firstDay": "2026-12-28",
          },
          "kind": "edited",
          "reason": null,
          "version": 2,
        },
        "days": [
          "12-31",
          "01-01",
          "01-04",
          "01-05",
          "01-06",
          "01-07",
          "01-08",
          "01-11",
        ],
        "events": [
          {
            "before": {
              "firstDay": "2026-12-28",
            },
            "days": null,
            "detailType": "Time off changed",
            "minutes": null,
            "reason": null,
            "state": "recorded",
          },
        ],
        "given": [
          "2026-12-31 to open on 2027-01-11",
        ],
      }
    `);
    // Two days later: its days since are written, then frozen.
    expect(
      await after({ workerId, id: () => open }, () =>
        data.cancelOwnTimeOff({ id: open, workerId }, "2027-01-13"),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 10",
        ],
        "change": {
          "after": {
            "days": 10,
            "lastDay": "2027-01-13",
            "state": "cancelled",
          },
          "before": {
            "days": null,
            "lastDay": null,
            "state": "recorded",
          },
          "kind": "edited",
          "reason": null,
          "version": 3,
        },
        "days": [
          "12-31",
          "01-01",
          "01-04",
          "01-05",
          "01-06",
          "01-07",
          "01-08",
          "01-11",
          "01-12",
          "01-13",
        ],
        "events": [
          {
            "before": {
              "days": null,
              "lastDay": null,
              "state": "recorded",
            },
            "days": 10,
            "detailType": "Time off changed",
            "minutes": 4800,
            "reason": null,
            "state": "cancelled",
          },
        ],
        "given": [
          "2026-12-31 to 2027-01-13 on 2027-01-11",
        ],
      }
    `);
  });

  it("cancels every request of an Archived Worker, fixing each Carry-over once", async () => {
    const { workerId, leave, open } = await ranInto("archived");
    await asked(workerId, "2026-12-21", "2026-12-22");
    expect(
      await after({ workerId, id: () => leave }, () =>
        receives(
          { ...workerOf("archived"), archived: true, version: 2 },
          "Worker archived",
          today,
        ),
      ),
    ).toMatchInlineSnapshot(`
      {
        "carryOvers": [
          "Sickness 6",
          "Annual leave 25",
        ],
        "change": {
          "after": {
            "state": "cancelled",
          },
          "before": {
            "state": "requested",
          },
          "kind": "edited",
          "reason": "Worker archived",
          "version": 2,
        },
        "days": [
          "12-29",
          "12-30",
        ],
        "events": [
          {
            "before": {
              "state": "requested",
            },
            "days": 2,
            "detailType": "Time off changed",
            "minutes": 960,
            "reason": "Worker archived",
            "state": "cancelled",
          },
        ],
        "given": [
          "2026-12-29 to 2026-12-30 on 2027-01-11",
        ],
      }
    `);
    expect((await daysOf(open)).slice(0, 4)).toEqual([
      "12-28",
      "12-29",
      "12-30",
      "12-31",
    ]);
  });
});

describe("A write that waits behind another for the Worker's lock", () => {
  /**
   * What the Time off with `id`'s last Change and Event say it counts, once
   * `write` waited while another took away its second day, as a Recount
   * would.
   */
  async function waitedBehind(
    { workerId, id }: { workerId: string; id: string },
    write: () => Promise<unknown>,
  ) {
    let waiting: Promise<unknown> = Promise.resolve();
    await owner.transaction().execute(async (trx) => {
      await lockWorker(trx, workerId);
      waiting = write();
      await expect
        .poll(async () => {
          const { rows } = await sql`
            select 1 from pg_locks
            where locktype = 'advisory' and not granted
              and database =
                (select oid from pg_database where datname = current_database())
          `.execute(trx);
          return rows.length;
        })
        .toBe(1);
      await trx
        .deleteFrom("timeOffDays")
        .where("timeOffId", "=", id)
        .where("date", "=", "2026-12-30")
        .execute();
    });
    const result = await waiting;
    const { days, minutes } = publisher.published
      .flatMap(({ detail }) => ("timeOff" in detail ? [detail.timeOff] : []))
      .filter((timeOff) => timeOff.id === id)
      .at(-1)!;
    return { result, days, minutes };
  }

  it("declines it with the days it counts by then", async () => {
    const { id: workerId } = workerOf("raced");
    const id = await asked(workerId, "2026-12-29", "2026-12-30");
    expect(
      await waitedBehind({ workerId, id }, () =>
        data.decideTimeOff({ id, workerId, decision: "declined" }, today),
      ),
    ).toMatchObject({
      result: { ok: true, value: { days: 1 } },
      days: 1,
      minutes: 480,
    });
  });

  it("cancels it with the days it counts by then", async () => {
    const { id: workerId } = workerOf("racedCancel");
    const id = await asked(workerId, "2026-12-29", "2026-12-30");
    expect(
      await waitedBehind({ workerId, id }, () =>
        data.cancelOwnTimeOff({ id, workerId }, today),
      ),
    ).toMatchObject({
      result: { ok: true, value: { days: 1 } },
      days: 1,
      minutes: 480,
    });
  });
});
