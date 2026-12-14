// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  CountryYearSnapshotEvent,
  SnapshotHoliday,
  TimeEvent,
  WorkerRecord,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TimeOffState } from "../lib/time-off.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { noCarryOver } from "../lib/policies.ts";

// Recounts (ADR 0066): when what a Worker's Working days rest on
// changes, the receiver applies the Copy and, in the same transaction,
// counts again the days still to come of their Standing Time off, writing
// their Open Absence up to today first. Each case takes its own Country,
// Worker and Account, which no seeded Worker shares, so none clashes with
// another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const sanne = {
  id: "auth0|sanne",
  name: "Sanne Visser",
  email: "sannevisser@recipher.co.uk",
};
const system = { id: "system", name: "System", email: "" };

/** The day Time off is entered on. */
const entered = "2026-06-15";

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const policies = createPoliciesData(db, by, memoryPublisher());
  const { id: defaultPolicy } = await policies.defaultPolicy();
  const offer = async (
    name: string,
    family: "leave" | "absence",
    approval: boolean,
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultPolicy, added.value.id, {
      approval,
      backdating: approval ? "none" : "unlimited",
      allowance: approval ? 25 : null,
      carryOver: noCarryOver,
    });
    return added.value;
  };
  annual = await offer("Annual leave", "leave", true);
  sickness = await offer("Sickness", "absence", false);
});

let ids = 0;
/** A fresh ULID-shaped id, ending `tag` and a count. */
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

let events = 0;
const eventId = () =>
  `01KH0000000000000000000E${String((events += 1)).padStart(2, "0")}`;

/** A Worker of `country`, as Worker publishes them. */
const workerRecord = (overrides: Partial<WorkerRecord>): WorkerRecord => ({
  id: idOf("W"),
  name: "Ada Lovelace",
  role: "Engineer",
  location: "Somewhere",
  status: "Active",
  email: `ada${ids}@example.com`,
  country: "AD",
  region: null,
  startDate: "2020-01-06",
  accountId: null,
  payGroupId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
  ...overrides,
});

/** An Account, as Account publishes it. */
const accountRecord = (overrides: Partial<AccountRecord>): AccountRecord => ({
  id: idOf("A"),
  name: "Northwind Traders",
  ownerEmail: `owner${ids}@northwind.test`,
  country: "AD",
  region: null,
  plan: "Team",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 3,
  members: [],
  closures: [],
  workedHolidays: [],
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
  ...overrides,
});

/** Receives a Worker Event carrying `worker`, on `today`. */
const receiveWorker = (
  worker: WorkerRecord,
  today = entered,
  detailType:
    | "Worker added"
    | "Worker changed"
    | "Worker archived"
    | "Worker restored"
    | "Worker announced" = "Worker changed",
) =>
  receive(
    db,
    {
      source: "poc.worker",
      detailType,
      detail: { id: eventId(), by, worker },
    } as Parameters<typeof receive>[1],
    today,
  );

/** Receives an Account Event carrying `account`, on `today`. */
const receiveAccount = (
  account: AccountRecord,
  today = entered,
  detailType:
    | "Account added"
    | "Account changed"
    | "Account archived"
    | "Account restored"
    | "Account announced" = "Account changed",
) =>
  receive(
    db,
    {
      source: "poc.account",
      detailType,
      detail: { id: eventId(), by, account },
    } as Parameters<typeof receive>[1],
    today,
  );

/** Receives a Country-year snapshot, on `today`. */
const receiveHolidays = (
  country: string,
  year: number,
  version: number,
  holidays: SnapshotHoliday[],
  today = entered,
  detailType: CountryYearSnapshotEvent["detailType"] = "Holidays changed",
) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType,
      detail: { id: eventId(), country, year, version, holidays },
    },
    today,
  );

const holiday = (date: string, name = "A Holiday"): SnapshotHoliday => ({
  name,
  date,
  regions: [],
});

/** A Worker Time holds, with no Time off yet. */
async function heldWorker(overrides: Partial<WorkerRecord> = {}) {
  const worker = workerRecord(overrides);
  await receiveWorker(worker, entered, "Worker added");
  return worker;
}

/** An Account Time holds. */
async function heldAccount(overrides: Partial<AccountRecord> = {}) {
  const account = accountRecord(overrides);
  await receiveAccount(account, entered, "Account added");
  return account;
}

/** Adds Time off the Worker asks for, on `entered`, failing if refused. */
async function asked(
  workerId: string,
  firstDay: string,
  lastDay: string,
  typeId = annual.id,
  halves: Partial<Pick<NewTimeOff, "startsAfternoon" | "endsMorning">> = {},
) {
  const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
  const result = await data.addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...halves,
    },
    entered,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** Sets Time off's state by hand, as an Approver's decision would. */
const decided = (id: string, state: TimeOffState) =>
  owner.updateTable("timeOff").set({ state }).where("id", "=", id).execute();

/** The counted days of the Time off with `id`, as numbers. */
const daysOf = async (id: string) =>
  (
    await db
      .selectFrom("timeOffDays")
      .select(["date", "amount"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount }) => [date, Number(amount)]);

const rowOf = (id: string) =>
  db
    .selectFrom("timeOff")
    .select(["state", "version", "updatedBy", "countedTo"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The Changes in the History of the Time off with `id`, oldest first. */
const changesOf = async (id: string) =>
  (
    await readHistory(db, { records: [{ record: "time-off", id }] })
  ).changes.reverse();

/** The Events the receiver left in the outbox, drained. */
async function announced() {
  const publisher = memoryPublisher<TimeEvent>();
  await drainOutbox(db, publisher);
  return publisher.published;
}

describe("a Holiday Country-year", () => {
  it("arriving for a year Time didn't hold Recounts the Time off counted without it", async () => {
    const ada = await heldWorker({ country: "AD" });
    // Monday 6 to Friday 10 July: 5 days, with no Holidays held.
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(5);

    await receiveHolidays("AD", 2026, 1, [holiday("2026-07-08")]);

    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-07", 1],
      ["2026-07-09", 1],
      ["2026-07-10", 1],
    ]);
    expect(await rowOf(leave.id)).toMatchObject({
      state: "requested",
      version: 2,
      updatedBy: system,
    });
    const [, recount] = await changesOf(leave.id);
    expect(recount).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Holiday changed",
      before: { days: 5 },
      after: { days: 4 },
    });
    expect(await announced()).toEqual([
      {
        source: "poc.time",
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Holiday changed",
          before: { days: 5 },
          typeName: "Annual leave",
          timeOff: expect.objectContaining({
            id: leave.id,
            state: "requested",
            days: 4,
            version: 2,
          }),
        }),
      },
    ]);
  });

  it("rewrites only the days after today: days gone keep their count", async () => {
    const ada = await heldWorker({ country: "LI" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    // On Wednesday 8 July, Tuesday 7th and Thursday 9th become Holidays.
    await receiveHolidays(
      "LI",
      2026,
      1,
      [holiday("2026-07-07"), holiday("2026-07-09")],
      "2026-07-08",
    );

    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-07", 1],
      ["2026-07-08", 1],
      ["2026-07-10", 1],
    ]);
  });

  it("keeps the state of Time off left counting 0, with no re-approval", async () => {
    const ada = await heldWorker({ country: "MC" });
    const leave = await asked(ada.id, "2026-07-08", "2026-07-08");
    await decided(leave.id, "approved");

    await receiveHolidays("MC", 2026, 1, [holiday("2026-07-08")]);

    expect(await daysOf(leave.id)).toEqual([]);
    expect(await rowOf(leave.id)).toMatchObject({ state: "approved" });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ state: "approved", days: 0 }),
        }),
      }),
    ]);
  });

  it("gives Time off whose total doesn't change no Change and no Event, and a repeated or older snapshot changes nothing", async () => {
    const ada = await heldWorker({ country: "SM" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await receiveHolidays("SM", 2026, 2, [holiday("2026-07-08")]);
    await announced();

    // Announced again at a higher version, Holidays unchanged.
    await receiveHolidays(
      "SM",
      2026,
      3,
      [holiday("2026-07-08", "Renamed")],
      entered,
      "Holidays announced",
    );
    // A repeat, and an older version late.
    await receiveHolidays("SM", 2026, 3, []);
    await receiveHolidays("SM", 2026, 1, []);

    expect(await rowOf(leave.id)).toMatchObject({ version: 2 });
    expect(await changesOf(leave.id)).toHaveLength(2);
    expect(await announced()).toEqual([]);
    expect(await daysOf(leave.id)).toHaveLength(4);
  });

  it("Recounts on an announced snapshot that changes what counting reads", async () => {
    const ada = await heldWorker({ country: "MT" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveHolidays(
      "MT",
      2026,
      1,
      [holiday("2026-07-06"), holiday("2026-07-07")],
      entered,
      "Holidays announced",
    );

    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        reason: "Holiday changed",
        after: { days: 3 },
      }),
    ]);
  });

  it("writes Open Absence up to today by the calendar as it was, before applying", async () => {
    const ada = await heldWorker({ country: "LU" });
    const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
    // Sick since Monday 1 June, reported on the 3rd.
    const opened = await data.addOpenAbsence(
      {
        workerId: ada.id,
        typeId: sickness.id,
        firstDay: "2026-06-01",
        startsAfternoon: false,
      },
      "2026-06-03",
    );
    if (!opened.ok) throw new Error("Refused");
    const { id } = opened.value;

    // On Wednesday 10 June, Friday 5th and Friday 12th become Holidays.
    await receiveHolidays(
      "LU",
      2026,
      1,
      [holiday("2026-06-05"), holiday("2026-06-12")],
      "2026-06-10",
    );

    // Written through the 10th, the 5th counted as it was then.
    expect(await daysOf(id)).toEqual(
      ["01", "02", "03", "04", "05", "08", "09", "10"].map((day) => [
        `2026-06-${day}`,
        1,
      ]),
    );
    expect(await rowOf(id)).toMatchObject({
      countedTo: "2026-06-10",
      version: 1,
    });
    // The days since are worked out by the calendar now: no 12th.
    expect(
      (
        await data.standingDays(
          ada.id,
          "2026-06-11",
          "2026-06-15",
          "2026-06-15",
        )
      ).map(({ date }) => date),
    ).toEqual(["2026-06-11", "2026-06-15"]);
    expect(await announced()).toEqual([]);
  });
});

describe("an Account's Closures, Worked Holidays and Archiving", () => {
  it("Recounts its Workers' Time off for a Closure, and again when it's Archived and restored", async () => {
    const account = await heldAccount({ country: "FI" });
    const ada = await heldWorker({ country: "FI", accountId: account.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveAccount({
      ...account,
      closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
      version: 2,
    });
    await receiveAccount(
      { ...account, archived: true, version: 3 },
      entered,
      "Account archived",
    );
    await receiveAccount(
      {
        ...account,
        closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
        archived: false,
        version: 4,
      },
      entered,
      "Account restored",
    );

    expect(
      (await changesOf(leave.id)).slice(1).map(({ reason, after }) => ({
        reason,
        after,
      })),
    ).toEqual([
      { reason: "Closure changed", after: { days: 4 } },
      { reason: "Account archived", after: { days: 5 } },
      { reason: "Account restored", after: { days: 4 } },
    ]);
  });

  it("Recounts for a Worked Holiday, only where the Account's Country is the Worker's", async () => {
    const account = await heldAccount({ country: "CY" });
    const ada = await heldWorker({ country: "CY", accountId: account.id });
    const abroad = await heldWorker({ country: "EE", accountId: account.id });
    await receiveHolidays("CY", 2026, 1, [holiday("2026-07-08")]);
    await receiveHolidays("EE", 2026, 1, [holiday("2026-07-08")]);
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    const away = await asked(abroad.id, "2026-07-06", "2026-07-10");

    await receiveAccount(
      { ...account, workedHolidays: [{ date: "2026-07-08" }], version: 2 },
      entered,
      "Account announced",
    );

    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        reason: "Worked Holiday changed",
        after: { days: 5 },
      }),
    ]);
    expect(await changesOf(away.id)).toHaveLength(1);
  });

  it("changes nothing for a change counting doesn't read, or a repeated Event", async () => {
    const account = await heldAccount({ country: "LV" });
    const ada = await heldWorker({ country: "LV", accountId: account.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    const closed = {
      ...account,
      closures: [{ date: "2026-07-10" }],
      version: 2,
    };
    await receiveAccount(closed);

    await receiveAccount(closed);
    await receiveAccount({ ...closed, name: "Renamed", version: 3 });
    await receiveAccount({ ...account, version: 1 });

    expect(await changesOf(leave.id)).toHaveLength(2);
    expect(await daysOf(leave.id)).toHaveLength(4);
  });
});

describe("a Worker moving", () => {
  it.each([
    ["Country", { country: "LT" }, "Country changed"],
    ["Region", { region: "LT-AL" }, "Region changed"],
  ] as const)(
    "Recounts their Time off when their %s changes",
    async (_, moves, cause) => {
      await receiveHolidays("LT", 2026, 1, []);
      await receiveHolidays("PL", 2026, 1, [
        { name: "Regional", date: "2026-07-08", regions: ["PL-02"] },
      ]);
      const ada = await heldWorker({ country: "PL", region: "PL-02" });
      const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
      expect(leave.days).toBe(4);

      await receiveWorker({ ...ada, ...moves, version: 2 });

      expect(await changesOf(leave.id)).toEqual([
        expect.anything(),
        expect.objectContaining({ reason: cause, after: { days: 5 } }),
      ]);
    },
  );

  it("Recounts their Time off when their Account changes, on an announced Event too", async () => {
    const closing = await heldAccount({
      country: "SK",
      closures: [{ date: "2026-07-09" }],
    });
    const ada = await heldWorker({ country: "SK" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveWorker(
      { ...ada, accountId: closing.id, version: 2 },
      entered,
      "Worker announced",
    );
    // A repeat, and an older version, change nothing.
    await receiveWorker({ ...ada, accountId: null, version: 2 });
    await receiveWorker({ ...ada, accountId: null, version: 1 });

    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        reason: "Account changed",
        after: { days: 4 },
      }),
    ]);
  });
});

describe("a Worker Archived", () => {
  it("cancels their Requested Time off by System, leaving Approved and Recorded, and restoring brings nothing back", async () => {
    const ada = await heldWorker({ country: "SI" });
    const requested = await asked(ada.id, "2026-07-06", "2026-07-07");
    const approved = await asked(ada.id, "2026-07-08", "2026-07-08");
    await decided(approved.id, "approved");
    const recorded = await asked(
      ada.id,
      "2026-06-10",
      "2026-06-10",
      sickness.id,
    );
    await announced();

    await receiveWorker(
      { ...ada, archived: true, version: 2 },
      entered,
      "Worker archived",
    );
    await receiveWorker(
      { ...ada, archived: false, version: 3 },
      entered,
      "Worker restored",
    );

    expect(await rowOf(requested.id)).toMatchObject({
      state: "cancelled",
      version: 2,
      updatedBy: system,
    });
    expect(await daysOf(requested.id)).toHaveLength(2);
    expect(await rowOf(approved.id)).toMatchObject({ state: "approved" });
    expect(await rowOf(recorded.id)).toMatchObject({ state: "recorded" });
    expect((await changesOf(requested.id))[1]).toMatchObject({
      by: system,
      reason: "Worker archived",
      before: { state: "requested" },
      after: { state: "cancelled" },
    });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Worker archived",
          before: { state: "requested" },
          timeOff: expect.objectContaining({
            id: requested.id,
            state: "cancelled",
            days: 2,
          }),
        }),
      }),
    ]);
  });

  it("refuses them new Time off and Open Absence", async () => {
    const ada = await heldWorker({ country: "SI", archived: true });
    const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());

    expect(
      await data.addTimeOff(
        {
          workerId: ada.id,
          typeId: annual.id,
          firstDay: "2026-07-06",
          lastDay: "2026-07-06",
          startsAfternoon: false,
          endsMorning: false,
        },
        entered,
      ),
    ).toEqual({ ok: false, failure: "workerArchived" });
    expect(
      await data.addOpenAbsence(
        {
          workerId: ada.id,
          typeId: sickness.id,
          firstDay: entered,
          startsAfternoon: false,
        },
        entered,
      ),
    ).toEqual({ ok: false, failure: "workerArchived" });
  });
});
