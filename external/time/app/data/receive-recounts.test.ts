// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  CountryYearSnapshotEvent,
  LegalEntityRecord,
  PayGroupRecord,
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
import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const sanne = {
  id: "auth0|sanne",
  name: "Sanne Visser",
  email: "sannevisser@recipher.co.uk",
};
const system = { id: "system", name: "System", email: "" };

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

/** A Legal Entity, as Entities publishes it, with no dates. */
const legalEntityRecord = (
  overrides: Partial<LegalEntityRecord>,
): LegalEntityRecord => ({
  id: idOf("L"),
  legalName: "Northwind Payroll Ltd",
  country: "AD",
  region: null,
  registrationNumber: null,
  accountId: null,
  closures: [],
  workedHolidays: [],
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
  ...overrides,
});

/** Receives a Legal Entity Event carrying `legalEntity`, on `today`. */
const receiveLegalEntity = (
  legalEntity: LegalEntityRecord,
  today = entered,
  detailType:
    | "Legal Entity added"
    | "Legal Entity changed"
    | "Legal Entity archived"
    | "Legal Entity restored"
    | "Legal Entity announced" = "Legal Entity changed",
) =>
  receive(
    db,
    {
      source: "poc.entities",
      detailType,
      detail: { id: eventId(), by, legalEntity },
    } as Parameters<typeof receive>[1],
    today,
  );

/** Receives a Pay group Event carrying `payGroup`. */
const receivePayGroup = (
  payGroup: PayGroupRecord,
  detailType:
    | "Pay group added"
    | "Pay group archived"
    | "Pay group restored" = "Pay group added",
  today = entered,
) =>
  receive(
    db,
    {
      source: "poc.entities",
      detailType,
      detail: { id: eventId(), by, payGroup },
    } as Parameters<typeof receive>[1],
    today,
  );

/** A Legal Entity Time holds, with a Pay group of its own Time holds. */
async function heldLegalEntity(overrides: Partial<LegalEntityRecord> = {}) {
  const legalEntity = legalEntityRecord(overrides);
  await receiveLegalEntity(legalEntity, entered, "Legal Entity added");
  const payGroup: PayGroupRecord = {
    id: idOf("P"),
    name: "Monthly",
    legalEntityId: legalEntity.id,
    archived: false,
    version: 1,
    updatedAt: "2026-12-05T10:00:00.000Z",
    updatedBy: by,
  };
  await receivePayGroup(payGroup);
  return { legalEntity, payGroup };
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
      before: { days: 5, minutes: 2400 },
      after: { days: 4, minutes: 1920 },
    });
    expect(await announced()).toEqual([
      {
        source: "poc.time",
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Holiday changed",
          before: { days: 5, minutes: 2400 },
          typeName: "Annual leave",
          timeOff: expect.objectContaining({
            id: leave.id,
            state: "requested",
            days: 4,
            minutes: 1920,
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

  it("rewrites both figures of the days to come, minutes too", async () => {
    const ada = await heldWorker({ country: "MK" });
    // Monday 6 in the afternoon to Friday 10 July.
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10", annual.id, {
      startsAfternoon: true,
    });
    await receiveHolidays("MK", 2026, 1, [holiday("2026-07-08")]);

    expect(
      await db
        .selectFrom("timeOffDays")
        .select(["date", "amount", "minutes"])
        .where("timeOffId", "=", leave.id)
        .orderBy("date")
        .execute(),
    ).toEqual([
      { date: "2026-07-06", amount: "0.5", minutes: 240 },
      { date: "2026-07-07", amount: "1.0", minutes: 480 },
      { date: "2026-07-09", amount: "1.0", minutes: 480 },
      { date: "2026-07-10", amount: "1.0", minutes: 480 },
    ]);
    expect(await announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ days: 3.5, minutes: 1680 }),
        }),
      }),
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
        after: { days: 3, minutes: 1440 },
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

describe("a Legal Entity's Closures and Worked Holidays", () => {
  it("Recount the Time off of the Workers in its Pay groups for a Closure, keeping the days gone", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({ country: "FI" });
    const ada = await heldWorker({ country: "FI", payGroupId: payGroup.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await announced();

    // On Wednesday 8 July, Tuesday 7th and Friday 10th close.
    await receiveLegalEntity(
      {
        ...legalEntity,
        closures: [
          { date: "2026-07-07", name: null },
          { date: "2026-07-10", name: "Summer shutdown" },
        ],
        version: 2,
      },
      "2026-07-08",
    );

    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-07", 1],
      ["2026-07-08", 1],
      ["2026-07-09", 1],
    ]);
    expect((await changesOf(leave.id))[1]).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Closure changed",
      before: { days: 5, minutes: 2400 },
      after: { days: 4, minutes: 1920 },
    });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({ reason: "Closure changed" }),
      }),
    ]);
  });

  it("Recount for a Worked Holiday only the Workers in its Country, where a Misassigned Worker keeps its Closures", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({ country: "CY" });
    const ada = await heldWorker({ country: "CY", payGroupId: payGroup.id });
    // Misassigned: paid by a Legal Entity in another Country.
    const abroad = await heldWorker({ country: "EE", payGroupId: payGroup.id });
    await receiveHolidays("CY", 2026, 1, [holiday("2026-07-08")]);
    await receiveHolidays("EE", 2026, 1, [holiday("2026-07-08")]);
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    const away = await asked(abroad.id, "2026-07-06", "2026-07-10");

    await receiveLegalEntity({
      ...legalEntity,
      workedHolidays: [{ date: "2026-07-08" }],
      version: 2,
    });
    await receiveLegalEntity({
      ...legalEntity,
      workedHolidays: [{ date: "2026-07-08" }],
      closures: [{ date: "2026-07-10", name: null }],
      version: 3,
    });

    expect(
      (await changesOf(leave.id)).slice(1).map(({ reason, after }) => ({
        reason,
        after,
      })),
    ).toEqual([
      { reason: "Worked Holiday changed", after: { days: 5, minutes: 2400 } },
      { reason: "Closure changed", after: { days: 4, minutes: 1920 } },
    ]);
    expect(
      (await changesOf(away.id)).slice(1).map(({ reason, after }) => ({
        reason,
        after,
      })),
    ).toEqual([
      { reason: "Closure changed", after: { days: 3, minutes: 1440 } },
    ]);
  });

  it("fills the Copy and Recounts from an announced Event at a higher version; a repeat, an older one or a renamed Closure changes nothing", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({ country: "LV" });
    const ada = await heldWorker({ country: "LV", payGroupId: payGroup.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    const closed = {
      ...legalEntity,
      closures: [{ date: "2026-07-10", name: null }],
      version: 2,
    };

    await receiveLegalEntity(closed, entered, "Legal Entity announced");
    await receiveLegalEntity(closed, entered, "Legal Entity announced");
    await receiveLegalEntity({ ...legalEntity, version: 1 });
    await receiveLegalEntity({
      ...closed,
      closures: [{ date: "2026-07-10", name: "Renamed" }],
      version: 3,
    });

    expect(
      (await changesOf(leave.id)).slice(1).map(({ reason }) => reason),
    ).toEqual(["Closure changed"]);
    expect(await daysOf(leave.id)).toHaveLength(4);
  });

  it("writes Open Absence up to today by the dates as they were, before applying", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({ country: "BG" });
    const ada = await heldWorker({ country: "BG", payGroupId: payGroup.id });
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

    // On Wednesday 10 June, Friday 5th and Friday 12th close.
    await receiveLegalEntity(
      {
        ...legalEntity,
        closures: [
          { date: "2026-06-05", name: null },
          { date: "2026-06-12", name: null },
        ],
        version: 2,
      },
      "2026-06-10",
    );

    // Written through the 10th, the 5th counted as it was then.
    expect(await daysOf(id)).toEqual(
      ["01", "02", "03", "04", "05", "08", "09", "10"].map((day) => [
        `2026-06-${day}`,
        1,
      ]),
    );
    expect(await rowOf(id)).toMatchObject({ countedTo: "2026-06-10" });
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
  });
});

describe("a Legal Entity Archived then restored, or moving Country", () => {
  it("Archived then restored Recounts its Workers' Time off each time, keeping the days gone, on an announced Event too; a repeat or an older Event changes nothing", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({
      country: "HU",
      closures: [
        { date: "2026-07-07", name: null },
        { date: "2026-07-10", name: null },
      ],
    });
    const ada = await heldWorker({ country: "HU", payGroupId: payGroup.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(3);
    await announced();

    // On Wednesday 8 July: Tuesday 7th is gone, so stays uncounted.
    const archived = { ...legalEntity, archived: true, version: 2 };
    await receiveLegalEntity(archived, "2026-07-08", "Legal Entity archived");
    await receiveLegalEntity(archived, "2026-07-08", "Legal Entity archived");
    await receiveLegalEntity(
      legalEntity,
      "2026-07-08",
      "Legal Entity restored",
    );
    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-08", 1],
      ["2026-07-09", 1],
      ["2026-07-10", 1],
    ]);

    await receiveLegalEntity(
      { ...legalEntity, version: 3 },
      "2026-07-08",
      "Legal Entity announced",
    );

    expect(
      (await changesOf(leave.id)).slice(1).map(({ by, reason, after }) => ({
        by,
        reason,
        after,
      })),
    ).toEqual([
      {
        by: system,
        reason: "Legal Entity archived",
        after: { days: 4, minutes: 1920 },
      },
      {
        by: system,
        reason: "Legal Entity restored",
        after: { days: 3, minutes: 1440 },
      },
    ]);
    expect(await announced()).toEqual(
      ["Legal Entity archived", "Legal Entity restored"].map((reason) =>
        expect.objectContaining({
          detailType: "Time off changed",
          detail: expect.objectContaining({ reason }),
        }),
      ),
    );
  });

  it("moving Country Recounts its Workers' Time off, as it decides whether its Worked Holidays apply", async () => {
    await receiveHolidays("DK", 2026, 1, [holiday("2026-07-08")]);
    // In another Country, so its Worked Holiday isn't the Worker's.
    const { legalEntity, payGroup } = await heldLegalEntity({
      country: "CH",
      workedHolidays: [{ date: "2026-07-08" }],
    });
    const ada = await heldWorker({ country: "DK", payGroupId: payGroup.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(4);

    await receiveLegalEntity({ ...legalEntity, country: "DK", version: 2 });

    expect((await changesOf(leave.id))[1]).toMatchObject({
      by: system,
      reason: "Legal Entity’s Country changed",
      before: { days: 4, minutes: 1920 },
      after: { days: 5, minutes: 2400 },
    });
  });
});

describe("whose Legal Entity's dates a Worker's days take", () => {
  const closedOnFriday = {
    closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
  };

  it("are none in no Pay group", async () => {
    await heldLegalEntity({ country: "HR", ...closedOnFriday });
    const ada = await heldWorker({ country: "HR" });

    expect((await asked(ada.id, "2026-07-06", "2026-07-10")).days).toBe(5);
  });

  it("are none while their Pay group is Archived", async () => {
    const { payGroup } = await heldLegalEntity({
      country: "HR",
      ...closedOnFriday,
    });
    await receivePayGroup(
      { ...payGroup, archived: true, version: 2 },
      "Pay group archived",
    );
    const ada = await heldWorker({ country: "HR", payGroupId: payGroup.id });

    expect((await asked(ada.id, "2026-07-06", "2026-07-10")).days).toBe(5);
  });

  it("are none while their Legal Entity is Archived", async () => {
    const { payGroup } = await heldLegalEntity({
      country: "HR",
      archived: true,
      ...closedOnFriday,
    });
    const ada = await heldWorker({ country: "HR", payGroupId: payGroup.id });

    expect((await asked(ada.id, "2026-07-06", "2026-07-10")).days).toBe(5);
  });

  it("are an EOR worker's Employer of record's, not their Account's", async () => {
    const account = await heldAccount({
      country: "HR",
      closures: [{ date: "2026-07-09", name: "Account shutdown" }],
    });
    // Our own Internal Legal Entity, employing them for the Account.
    const { payGroup } = await heldLegalEntity({
      country: "HR",
      accountId: null,
      ...closedOnFriday,
    });
    const ada = await heldWorker({
      country: "HR",
      accountId: account.id,
      payGroupId: payGroup.id,
    });

    // Friday's Closure only: the Account's Thursday counts.
    expect((await asked(ada.id, "2026-07-06", "2026-07-10")).days).toBe(4);
  });

  it("are an Unallocated Worker's in a Pay group of an Internal Legal Entity, Recounted when they change", async () => {
    const { legalEntity, payGroup } = await heldLegalEntity({
      country: "HR",
      accountId: null,
      ...closedOnFriday,
    });
    const ada = await heldWorker({
      country: "HR",
      accountId: null,
      payGroupId: payGroup.id,
    });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await announced();

    expect(leave.days).toBe(4);

    await receiveLegalEntity({
      ...legalEntity,
      closures: [
        ...closedOnFriday.closures,
        { date: "2026-07-09", name: null },
      ],
      version: 2,
    });

    expect((await changesOf(leave.id))[1]).toMatchObject({
      reason: "Closure changed",
      before: { days: 4, minutes: 1920 },
      after: { days: 3, minutes: 1440 },
    });
  });
});

describe("an Account's Closures, Worked Holidays and Archiving", () => {
  it("count for none of its Workers' days, and Recount nothing", async () => {
    const account = await heldAccount({ country: "SE" });
    const ada = await heldWorker({ country: "SE", accountId: account.id });
    await receiveHolidays("SE", 2026, 1, [holiday("2026-07-08")]);
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(4);

    await receiveAccount({
      ...account,
      closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
      version: 2,
    });
    await receiveAccount({
      ...account,
      workedHolidays: [{ date: "2026-07-08" }],
      version: 3,
    });
    await receiveAccount(
      { ...account, archived: true, version: 4 },
      entered,
      "Account archived",
    );
    await receiveAccount(
      {
        ...account,
        closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
        workedHolidays: [{ date: "2026-07-08" }],
        version: 5,
      },
      entered,
      "Account restored",
    );

    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await daysOf(leave.id)).toHaveLength(4);
    expect(await announced()).toEqual([]);
    expect((await asked(ada.id, "2026-07-13", "2026-07-17")).days).toBe(5);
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
        expect.objectContaining({
          reason: cause,
          after: { days: 5, minutes: 2400 },
        }),
      ]);
    },
  );

  it("Recounts their Time off when their Account changes, on an announced Event too", async () => {
    // The Account's Policy floats their Holidays; Closures aren't its.
    await receiveHolidays("SK", 2026, 1, [holiday("2026-07-08")]);
    const floating = await heldAccount({ country: "SK" });
    const policies = createPoliciesData(db, by, memoryPublisher());
    const policy = await policies.addPolicy({
      country: "SK",
      region: null,
      accountId: floating.id,
    });
    if (!policy.ok) throw new Error("The Policy wasn't added");
    const set = await policies.setHolidays(
      policy.value.id,
      { kind: "floating", typeId: annual.id },
      entered,
    );
    if (!set.ok) throw new Error("Refused");
    const ada = await heldWorker({ country: "SK" });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveWorker(
      { ...ada, accountId: floating.id, version: 2 },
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
        after: {
          days: 5,
          minutes: 2400,
          // A request starts its Approval steps again, in the same Change.
          steps: {
            why: "started_again",
            moved: { worker: "Ada Lovelace", account: "Northwind Traders" },
          },
        },
      }),
    ]);
  });
});

describe("a Worker moving Pay group", () => {
  it("Recounts their Time off by the new Legal Entity's dates, on an announced Event too; one with the same dates changes nothing", async () => {
    const open = await heldLegalEntity({ country: "GR" });
    const closed = await heldLegalEntity({
      country: "GR",
      closures: [{ date: "2026-07-10", name: "Summer shutdown" }],
    });
    // Another Pay group of the closed Legal Entity: the same dates.
    const sibling: PayGroupRecord = {
      ...closed.payGroup,
      id: idOf("P"),
      name: "Weekly",
    };
    await receivePayGroup(sibling);
    const ada = await heldWorker({
      country: "GR",
      payGroupId: open.payGroup.id,
    });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(5);
    await announced();

    await receiveWorker(
      { ...ada, payGroupId: closed.payGroup.id, version: 2 },
      entered,
      "Worker announced",
    );
    await receiveWorker({ ...ada, payGroupId: sibling.id, version: 3 });
    // A repeat, and an older version, change nothing.
    await receiveWorker({ ...ada, payGroupId: open.payGroup.id, version: 3 });
    await receiveWorker({ ...ada, payGroupId: open.payGroup.id, version: 1 });

    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        kind: "edited",
        by: system,
        reason: "Pay group changed",
        before: { days: 5, minutes: 2400 },
        after: { days: 4, minutes: 1920 },
      }),
    ]);
    expect(await daysOf(leave.id)).toHaveLength(4);
    expect(await announced()).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({ reason: "Pay group changed" }),
      }),
    ]);
  });
});

describe("a Pay group Archived then restored", () => {
  it("Recounts its Workers' Time off each time, keeping the days gone; a repeat or an older Event changes nothing", async () => {
    const { payGroup } = await heldLegalEntity({
      country: "AT",
      closures: [
        { date: "2026-07-07", name: null },
        { date: "2026-07-10", name: null },
      ],
    });
    const ada = await heldWorker({ country: "AT", payGroupId: payGroup.id });
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    expect(leave.days).toBe(3);
    await announced();

    // On Wednesday 8 July: Tuesday 7th is gone, so stays uncounted.
    const archived = { ...payGroup, archived: true, version: 2 };
    await receivePayGroup(archived, "Pay group archived", "2026-07-08");
    await receivePayGroup(archived, "Pay group archived", "2026-07-08");
    await receivePayGroup(payGroup, "Pay group restored", "2026-07-08");
    expect(await daysOf(leave.id)).toEqual([
      ["2026-07-06", 1],
      ["2026-07-08", 1],
      ["2026-07-09", 1],
      ["2026-07-10", 1],
    ]);

    await receivePayGroup(
      { ...payGroup, version: 3 },
      "Pay group restored",
      "2026-07-08",
    );

    expect(
      (await changesOf(leave.id)).slice(1).map(({ by, reason, after }) => ({
        by,
        reason,
        after,
      })),
    ).toEqual([
      {
        by: system,
        reason: "Pay group archived",
        after: { days: 4, minutes: 1920 },
      },
      {
        by: system,
        reason: "Pay group restored",
        after: { days: 3, minutes: 1440 },
      },
    ]);
    expect(await announced()).toEqual(
      ["Pay group archived", "Pay group restored"].map((reason) =>
        expect.objectContaining({
          detailType: "Time off changed",
          detail: expect.objectContaining({ reason }),
        }),
      ),
    );
  });

  it("writes its Workers' Open Absence up to today by the dates as they were, before applying", async () => {
    const { payGroup } = await heldLegalEntity({
      country: "CZ",
      closures: [
        { date: "2026-06-05", name: null },
        { date: "2026-06-12", name: null },
      ],
    });
    const ada = await heldWorker({ country: "CZ", payGroupId: payGroup.id });
    const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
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

    await receivePayGroup(
      { ...payGroup, archived: true, version: 2 },
      "Pay group archived",
      "2026-06-10",
    );

    // Written through the 10th, without the 5th, closed then.
    expect(await daysOf(opened.value.id)).toEqual(
      ["01", "02", "03", "04", "08", "09", "10"].map((day) => [
        `2026-06-${day}`,
        1,
      ]),
    );
    expect(await rowOf(opened.value.id)).toMatchObject({
      countedTo: "2026-06-10",
    });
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

  it("gives the days of the Requested Time off it cancels back to their Open Absence", async () => {
    const ada = await heldWorker({ country: "SI" });
    const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
    // Wednesday 10 June, and Friday 12th, after their Leaving date.
    for (const day of ["2026-06-10", "2026-06-12"]) {
      const requested = await data.addTimeOff(
        {
          workerId: ada.id,
          typeId: annual.id,
          firstDay: day,
          lastDay: day,
          startsAfternoon: false,
          endsMorning: false,
        },
        "2026-06-01",
      );
      if (!requested.ok) throw new Error("Refused");
    }
    const opened = await data.addOpenAbsence(
      {
        workerId: ada.id,
        typeId: sickness.id,
        firstDay: "2026-06-08",
        startsAfternoon: false,
      },
      entered,
    );
    if (!opened.ok) throw new Error("Refused");
    const { id } = opened.value;
    expect((await daysOf(id)).map(([date]) => date)).toEqual([
      "2026-06-08",
      "2026-06-09",
      "2026-06-11",
      "2026-06-15",
    ]);

    await receiveWorker(
      { ...ada, archived: true, leavingDate: "2026-06-11", version: 2 },
      entered,
      "Worker archived",
    );

    expect((await daysOf(id)).filter(([date]) => date! < "2026-06-15")).toEqual(
      [
        ["2026-06-08", 1],
        ["2026-06-09", 1],
        ["2026-06-10", 1],
        ["2026-06-11", 1],
      ],
    );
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

describe("deciding a request a Recount reached since the Approver opened it", () => {
  const approver = createTimeOffData(db, by, memoryPublisher<TimeEvent>());

  it.each<[string, string[], string[]]>([
    ["counts fewer days", [], ["2027-05-05"]],
    ["counts other days, as many as before", ["2027-05-05"], ["2027-05-06"]],
  ])("is refused where it %s", async (_, before, after) => {
    const { legalEntity, payGroup } = await heldLegalEntity();
    const { id: workerId } = await heldWorker({ payGroupId: payGroup.id });
    const closed = (dates: string[], version: number) =>
      receiveLegalEntity({
        ...legalEntity,
        version,
        closures: dates.map((date) => ({ date, name: null })),
      });
    await closed(before, 2);
    const { id } = await asked(workerId, "2027-05-03", "2027-05-07");
    const [card] = await approver.requestsToDecide(workerId);
    await closed(after, 3);

    for (const decision of ["approved", "declined"] as const) {
      expect(
        await approver.decideTimeOff(
          {
            id,
            workerId,
            decision,
            shown: card!.shown,
            roles: asWorkforceManager,
          },
          entered,
        ),
      ).toEqual({ ok: false, failure: "changed" });
    }
    const [now] = await approver.requestsToDecide(workerId);
    expect(now).toMatchObject({ state: "requested", days: 4 });
    expect(
      await approver.decideTimeOff(
        {
          id,
          workerId,
          decision: "approved",
          shown: now!.shown,
          roles: asWorkforceManager,
        },
        entered,
      ),
    ).toMatchObject({ ok: true });
  });
});
