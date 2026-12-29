// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  SnapshotHoliday,
  TimeEvent,
  WorkerRecord,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Floating Holidays (ADR 0078) are Working days: Time off over one counts
// it, and a Policy edit that makes a Worker's Holidays Floating, or Fixed
// again, Recounts their days to come in the edit's own transaction, after
// writing their Open Absence up to today by the calendar as it was (ADR
// 0066). Each case takes its own Country, which no seeded Worker shares.

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const sanne = {
  id: "auth0|sanne",
  name: "Sanne Visser",
  email: "sannevisser@recipher.co.uk",
};
const system = { id: "system", name: "System", email: "" };

/** The day Time off is entered on. */
const entered = "2026-06-15";

/** What the Policy edits publish once they commit. */
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, by, publisher);
const timeOff = () =>
  createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id: defaultPolicy } = await policies.defaultPolicy();
  const offer = async (
    name: string,
    family: "leave" | "absence",
    approval: boolean,
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      defaultPolicy,
      added.value.id,
      {
        approval,
        backdating: approval ? "none" : "unlimited",
        counting: approval
          ? { per: "leaveYear", allowance: 25, carryOver: noCarryOver }
          : doesNotCount,
      },
      setUpDay,
    );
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

/** A Worker, as Worker publishes them. */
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
  detailType: "Worker added" | "Worker changed" = "Worker changed",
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

/** A Worker Time holds, with no Time off yet. */
async function heldWorker(overrides: Partial<WorkerRecord> = {}) {
  const worker = workerRecord(overrides);
  await receiveWorker(worker, entered, "Worker added");
  return worker;
}

/** An Account Time holds. */
async function heldAccount(overrides: Partial<AccountRecord> = {}) {
  const account = accountRecord(overrides);
  await receive(
    db,
    {
      source: "poc.account",
      detailType: "Account added",
      detail: { id: eventId(), by, account },
    } as Parameters<typeof receive>[1],
    entered,
  );
  return account;
}

/** Holds `country`'s 2026 Holidays, on the dates given. */
const heldHolidays = (country: string, ...dates: string[]) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: eventId(),
        country,
        year: 2026,
        version: 1,
        holidays: dates.map((date): SnapshotHoliday => ({
          name: "A Holiday",
          date,
          regions: [],
        })),
      },
    },
    entered,
  );

/** The id of `country`'s Policy, or `accountId`'s in it, added if need be. */
async function policyOf(country: string, accountId: string | null = null) {
  const added = await policies.addPolicy({
    country: country as never,
    region: null,
    accountId,
  });
  if (!added.ok) throw new Error("The Policy wasn't added");
  return added.value.id;
}

const floating = () => ({ kind: "floating" as const, typeId: annual.id });
const fixed = { kind: "fixed" as const };

/** Sets the Policy's Holidays on `today`, failing if refused. */
async function setHolidays(
  policyId: string,
  holidays: Parameters<typeof policies.setHolidays>[1],
  today: string,
) {
  const set = await policies.setHolidays(policyId, holidays, today);
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
}

/** Adds Time off the Worker asks for, on `entered`, failing if refused. */
async function asked(workerId: string, firstDay: string, lastDay: string) {
  const result = await timeOff().addTimeOff(
    {
      workerId,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    entered,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The counted days of the Time off with `id`. */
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

/**
 * The Events published since last asked: those a Policy edit drained once
 * it committed, and any left in the outbox.
 */
async function announced() {
  await drainOutbox(db, publisher);
  return publisher.published.splice(0);
}

describe("Time off over a Floating Holiday", () => {
  it("counts it when entered, and when corrected to cover one", async () => {
    await heldHolidays("EE", "2026-07-08", "2026-07-15");
    const ada = await heldWorker({ country: "EE" });
    await setHolidays(await policyOf("EE"), floating(), entered);

    // Monday 6 to Friday 10 July, the 8th a Holiday: 5 days all the same.
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(5);

    const corrected = await timeOff().changeOwnTimeOff(
      {
        id: leave.id,
        workerId: ada.id,
        firstDay: "2026-07-13",
        lastDay: "2026-07-17",
        startsAfternoon: false,
        endsMorning: false,
      },
      entered,
    );
    expect(corrected).toMatchObject({ ok: true, value: { days: 5 } });
    expect(await daysOf(leave.id)).toContainEqual(["2026-07-15", 1]);
  });
});

describe("a Policy edit switching Holidays", () => {
  it("Recounts the days to come by System when Fixed turn Floating, and back, keeping the days gone", async () => {
    await heldHolidays("LV", "2026-07-07", "2026-07-09");
    const ada = await heldWorker({ country: "LV" });
    const latvia = await policyOf("LV");
    // Monday 6 to Friday 10 July, the 7th and 9th Holidays: 3 days.
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(3);
    await announced();

    // On Wednesday 8 July: the 7th is gone, the 9th still to come.
    await setHolidays(latvia, floating(), "2026-07-08");

    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-08", 1],
      ["2026-07-09", 1],
      ["2026-07-10", 1],
    ]);
    expect(await rowOf(leave.id)).toMatchObject({
      state: "requested",
      version: 2,
      updatedBy: system,
    });
    expect((await changesOf(leave.id)).at(-1)).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Holidays switched",
      before: { days: 3, minutes: 1440 },
      after: { days: 4, minutes: 1920 },
    });
    expect(await announced()).toEqual([
      {
        source: "poc.time",
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Holidays switched",
          before: { days: 3, minutes: 1440 },
          typeName: "Annual leave",
          timeOff: expect.objectContaining({
            id: leave.id,
            days: 4,
            version: 2,
          }),
        }),
      },
    ]);

    await setHolidays(latvia, fixed, "2026-07-08");

    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-08", 1],
      ["2026-07-10", 1],
    ]);
    expect((await changesOf(leave.id)).at(-1)).toMatchObject({
      reason: "Holidays switched",
      after: { days: 3, minutes: 1440 },
    });
  });

  it("Recounts only the Workers whose Holidays it switches", async () => {
    await heldHolidays("LT", "2026-07-08");
    const northwind = await heldAccount({ country: "LT" });
    const lithuania = await policyOf("LT");
    // Northwind's own Policy keeps its Workers' Holidays Fixed.
    await setHolidays(await policyOf("LT", northwind.id), fixed, entered);
    const ada = await heldWorker({ country: "LT" });
    const grace = await heldWorker({
      country: "LT",
      accountId: northwind.id,
    });
    const elsewhere = await heldWorker({ country: "SI" });
    const switched = await asked(ada.id, "2026-07-06", "2026-07-10");
    const kept = await asked(grace.id, "2026-07-06", "2026-07-10");
    const other = await asked(elsewhere.id, "2026-07-06", "2026-07-10");
    await announced();

    await setHolidays(lithuania, floating(), entered);

    expect(await rowOf(switched.id)).toMatchObject({ version: 2 });
    expect(await rowOf(kept.id)).toMatchObject({ version: 1 });
    expect(await rowOf(other.id)).toMatchObject({ version: 1 });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ id: switched.id }),
        }),
      }),
    ]);
  });

  it("Recounts nothing when only the Type they float into changes", async () => {
    await heldHolidays("SK", "2026-07-08");
    const ada = await heldWorker({ country: "SK" });
    const slovakia = await policyOf("SK");
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await setHolidays(slovakia, floating(), entered);
    const added = await policies.addType({ name: "Lieu", family: "leave" });
    if (!added.ok) throw new Error("Lieu was refused");
    await policies.setPolicyType(
      slovakia,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
      },
      setUpDay,
    );

    await setHolidays(
      slovakia,
      { kind: "floating", typeId: added.value.id },
      entered,
    );

    expect(await rowOf(leave.id)).toMatchObject({ version: 2 });
  });

  it("writes Open Absence up to today by the calendar as it was, before applying", async () => {
    await heldHolidays("CY", "2026-06-05", "2026-06-12");
    const ada = await heldWorker({ country: "CY" });
    const cyprus = await policyOf("CY");
    // Sick since Monday 1 June, reported on the 3rd.
    const opened = await timeOff().addOpenAbsence(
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

    // On Wednesday 10 June, the Holidays turn Floating.
    await setHolidays(cyprus, floating(), "2026-06-10");

    // Written through the 10th, the 5th left uncounted as it was then.
    expect(await daysOf(id)).toEqual(
      ["01", "02", "03", "04", "08", "09", "10"].map((day) => [
        `2026-06-${day}`,
        1,
      ]),
    );
    expect(await rowOf(id)).toMatchObject({
      countedTo: "2026-06-10",
      version: 1,
    });
    // The days since are worked out by the calendar now: the 12th counts.
    expect(
      (
        await timeOff().standingDays(
          ada.id,
          "2026-06-11",
          "2026-06-15",
          "2026-06-15",
        )
      ).map(({ date }) => date),
    ).toEqual(["2026-06-11", "2026-06-12", "2026-06-15"]);
  });

  it("Recounts nothing when the edit is refused", async () => {
    await heldHolidays("MK", "2026-07-08");
    const ada = await heldWorker({ country: "MK" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    const refused = await policies.setHolidays(
      await policyOf("MK"),
      { kind: "floating", typeId: sickness.id },
      entered,
    );

    expect(refused).toMatchObject({ ok: false, failure: "typeNotCounting" });
    expect(await rowOf(leave.id)).toMatchObject({ version: 1 });
  });
});

describe("a Worker moving between Policies", () => {
  it("Recounts their Time off when their Account's Policy floats their Holidays", async () => {
    await heldHolidays("ME", "2026-07-08");
    const northwind = await heldAccount({ country: "ME" });
    await policyOf("ME");
    await setHolidays(await policyOf("ME", northwind.id), floating(), entered);
    const ada = await heldWorker({ country: "ME" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(4);

    await receiveWorker({ ...ada, accountId: northwind.id, version: 2 });

    expect(await daysOf(leave.id)).toHaveLength(5);
    expect((await changesOf(leave.id)).at(-1)).toMatchObject({
      by: system,
      reason: "Account changed",
      after: { days: 5, minutes: 2400 },
    });
  });

  it("Recounts their Time off when they move to a Country whose Policy keeps Holidays Fixed", async () => {
    await heldHolidays("AL", "2026-07-08");
    await heldHolidays("BA", "2026-07-08");
    await setHolidays(await policyOf("AL"), floating(), entered);
    const ada = await heldWorker({ country: "AL" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(5);

    await receiveWorker({ ...ada, country: "BA", version: 2 });

    expect((await changesOf(leave.id)).at(-1)).toMatchObject({
      reason: "Country changed",
      after: { days: 4, minutes: 1920 },
    });
  });

  it("Recounts their Time off when their Account, whose Policy floats their Holidays, is Archived and restored", async () => {
    await heldHolidays("RS", "2026-07-08");
    const northwind = await heldAccount({ country: "RS" });
    await setHolidays(await policyOf("RS", northwind.id), floating(), entered);
    const ada = await heldWorker({ country: "RS", accountId: northwind.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(5);
    const receiveAccount = (
      detailType: "Account archived" | "Account restored",
      archived: boolean,
      version: number,
    ) =>
      receive(
        db,
        {
          source: "poc.account",
          detailType,
          detail: {
            id: eventId(),
            by,
            account: { ...northwind, archived, version },
          },
        } as Parameters<typeof receive>[1],
        entered,
      );

    await receiveAccount("Account archived", true, 2);
    await receiveAccount("Account restored", false, 3);

    expect(
      (await changesOf(leave.id)).slice(1).map(({ reason, after }) => ({
        reason,
        after,
      })),
    ).toEqual([
      { reason: "Account archived", after: { days: 4, minutes: 1920 } },
      { reason: "Account restored", after: { days: 5, minutes: 2400 } },
    ]);
  });
});
