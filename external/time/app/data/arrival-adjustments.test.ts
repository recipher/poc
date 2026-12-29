// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { ArrivalSetting, TypeSettings } from "../lib/policies.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Adjustments to an Arrival (ADR 0083): an Administrator's amount in the
// Type's fixed unit, an extension of its Window, or both, with a reason;
// insert-only, naming its Author, announced to nobody. Each case takes its
// own Worker.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const policies = createPoliciesData(db, alice, memoryPublisher());
let publisher = memoryPublisher<TimeEvent>();
/** What Entitlements announce: never anything. */
let announced = memoryPublisher<TimeEvent>();
const entitlements = () => createEntitlementsData(db, alice, announced);
const asWorker = (name: string) =>
  createTimeOffData(
    db,
    { id: `auth0|${name}`, name, email: `${name}@example.com` },
    publisher,
  );

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  announced = memoryPublisher<TimeEvent>();
});

const unused = seededWorkers.filter(
  ({ name, leavingDate, startDate }) =>
    !["Sanne Visser", "Kenji Watanabe"].includes(name) &&
    leavingDate === null &&
    startDate < "2026-01-01",
);
let next = 0;
const aWorker = () => unused[(next += 1) + 10]!;

const perArrival = (setting: ArrivalSetting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "arrival", ...setting },
});

let maternity: { id: string };
let sweden: { id: string };
let unlimited: { id: string };
let inHours: { id: string };

async function offered(name: string, setting: ArrivalSetting) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    added.value.id,
    perArrival(setting),
    setUpDay,
  );
  return added.value;
}

beforeAll(async () => {
  // 52 weeks, from 11 weeks before a birth due 10 March 2027 to 9 March 2028.
  maternity = await offered("Maternity leave", {
    unit: "weeks",
    allowance: 52,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
  });
  sweden = await offered("Paternity days", {
    unit: "days",
    allowance: 10,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 60, unit: "weeks" } },
    mostBlocks: null,
  });
  inHours = await offered("Paternity hours", {
    unit: "hours",
    allowance: 4800,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 60, unit: "weeks" } },
    mostBlocks: null,
  });
  unlimited = await offered("Parental leave", {
    unit: "weeks",
    allowance: null,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 8, unit: "years" } },
    mostBlocks: null,
  });
});

const today = "2026-12-15";
const birth = {
  kind: "birth" as const,
  children: 1,
  expectedDate: "2027-03-10",
};

const ask = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
  arrival: Pick<NewTimeOff, "arrivalId" | "newArrival">,
): NewTimeOff => ({
  workerId,
  typeId,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...arrival,
});

/** A new Arrival of `workerId`'s with Time off of `typeId`, its id. */
async function arrivalWith(workerId: string, typeId: string) {
  const made = await asWorker("robin").addTimeOff(
    ask(workerId, typeId, "2027-03-10", "2027-03-16", { newArrival: birth }),
    today,
  );
  if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return made.value.arrivalId!;
}

const adjustment = {
  amount: null,
  extension: null,
  reason: "Born at 30 weeks",
};

describe("an Adjustment to an Arrival", () => {
  it("extends the Window, by its Author, so days past the Policy's close may be asked for, and announces nothing", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, maternity.id);
    const late = ask(robin.id, maternity.id, "2028-03-06", "2028-03-19", {
      arrivalId,
    });
    expect(await asWorker("robin").addTimeOff(late, today)).toMatchObject({
      ok: false,
      failure: "outsideWindow",
      window: { last: "2028-03-09" },
    });

    const made = await entitlements().addArrivalAdjustment({
      workerId: robin.id,
      arrivalId,
      typeId: maternity.id,
      ...adjustment,
      extension: 42,
    });

    expect(made).toEqual({
      ok: true,
      value: {
        id: ulid,
        amount: null,
        extension: 42,
        reason: "Born at 30 weeks",
        madeAt: iso,
        madeBy: alice,
      },
    });
    expect(announced.published).toEqual([]);
    const [arrival] = await asWorker("robin").arrivals(robin.id, today);
    expect(arrival!.types[0]!.adjustments).toEqual([made.ok && made.value]);
    expect(await asWorker("robin").addTimeOff(late, today)).toMatchObject({
      ok: true,
    });
  });

  it("adds or takes away days in the Type's unit: whole days of leave in weeks, halves of Working days", async () => {
    const robin = aWorker();
    const weeks = await arrivalWith(robin.id, maternity.id);
    const other = aWorker();
    const days = await arrivalWith(other.id, sweden.id);
    const add = (arrivalId: string, typeId: string, amount: number) =>
      entitlements().addArrivalAdjustment({
        workerId: arrivalId === weeks ? robin.id : other.id,
        arrivalId,
        typeId,
        ...adjustment,
        amount,
      });

    expect(await add(weeks, maternity.id, 8)).toMatchObject({
      ok: true,
      value: { amount: 8 },
    });
    expect(await add(weeks, maternity.id, 1.5)).toEqual({
      ok: false,
      failure: "notWhole",
    });
    expect(await add(days, sweden.id, -1.5)).toMatchObject({
      ok: true,
      value: { amount: -1.5 },
    });
    expect(await add(days, sweden.id, 0.25)).toEqual({
      ok: false,
      failure: "notWhole",
    });
  });

  it("adds or takes away whole minutes for a Type the Arrival fixed in hours, which its figures add", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, inHours.id);
    const add = (amount: number) =>
      entitlements().addArrivalAdjustment({
        workerId: robin.id,
        arrivalId,
        typeId: inHours.id,
        ...adjustment,
        amount,
      });

    expect(await add(90)).toMatchObject({ ok: true, value: { amount: 90 } });
    expect(await add(0.5)).toEqual({ ok: false, failure: "notWhole" });
    const [arrival] = await asWorker("robin").arrivals(robin.id, today);
    expect(arrival!.types[0]!.adjustments).toMatchObject([{ amount: 90 }]);
  });

  it("takes an extension alone for a Type with no limit but its Window", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, unlimited.id);
    const make = (over: { amount?: number; extension?: number }) =>
      entitlements().addArrivalAdjustment({
        workerId: robin.id,
        arrivalId,
        typeId: unlimited.id,
        ...adjustment,
        ...over,
      });

    expect(await make({ amount: 7 })).toEqual({
      ok: false,
      failure: "noLimit",
    });
    expect(await make({ amount: 7, extension: 7 })).toEqual({
      ok: false,
      failure: "noLimit",
    });
    expect(await make({ extension: 7 })).toMatchObject({ ok: true });
  });

  it("shortens an extension, never to before the close the Policy gave", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, maternity.id);
    const extend = (extension: number) =>
      entitlements().addArrivalAdjustment({
        workerId: robin.id,
        arrivalId,
        typeId: maternity.id,
        ...adjustment,
        extension,
      });

    expect(await extend(14)).toMatchObject({ ok: true });
    expect(await extend(-15)).toEqual({
      ok: false,
      failure: "beforePolicyClose",
    });
    expect(await extend(-14)).toMatchObject({ ok: true });
    expect(await extend(-1)).toEqual({
      ok: false,
      failure: "beforePolicyClose",
    });
  });

  it("is refused without an amount or an extension, or a reason", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, maternity.id);
    const make = (over: object) =>
      entitlements().addArrivalAdjustment({
        workerId: robin.id,
        arrivalId,
        typeId: maternity.id,
        ...adjustment,
        ...over,
      });

    expect(await make({})).toEqual({ ok: false, failure: "nothing" });
    expect(await make({ amount: 0, extension: 0 })).toEqual({
      ok: false,
      failure: "nothing",
    });
    expect(await make({ extension: 7, reason: "  " })).toEqual({
      ok: false,
      failure: "noReason",
    });
  });

  it("is refused for another Worker's Arrival, or a Type it fixed no setting for", async () => {
    const robin = aWorker();
    const other = aWorker();
    const arrivalId = await arrivalWith(robin.id, maternity.id);
    const make = (workerId: string, typeId: string) =>
      entitlements().addArrivalAdjustment({
        workerId,
        arrivalId,
        typeId,
        ...adjustment,
        extension: 7,
      });

    expect(await make(other.id, maternity.id)).toEqual({
      ok: false,
      failure: "arrivalNotFound",
    });
    expect(await make(robin.id, sweden.id)).toEqual({
      ok: false,
      failure: "arrivalNotFound",
    });
  });

  it("is refused while the Worker is Archived", async () => {
    const robin = aWorker();
    const arrivalId = await arrivalWith(robin.id, maternity.id);
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", robin.id)
      .execute();

    try {
      expect(
        await entitlements().addArrivalAdjustment({
          workerId: robin.id,
          arrivalId,
          typeId: maternity.id,
          ...adjustment,
          extension: 7,
        }),
      ).toEqual({ ok: false, failure: "workerNotFound" });
    } finally {
      await owner
        .updateTable("workerCopies")
        .set({ archived: false })
        .where("id", "=", robin.id)
        .execute();
    }
  });
});
