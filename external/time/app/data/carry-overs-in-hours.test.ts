// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { CarryOverExpiringEvent, TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { CarryOverRule, TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// Carry-overs of a Type counted in hours (ADR 0086): made, and fixed
// again, in minutes; Protected days measured by the minutes the
// protecting Time off stored; a Carry-over fixed in days converted into
// a Balance in hours at the average working day on its anchor; and the
// reminder in hours. Carry-overs out of 2026 are made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// Each alone in their Country's Policy, Monday to Friday.
const farah = worker("Farah Ismail");
const paolo = worker("Paolo Reyes");

const madeOn = "2027-01-05";

let hoursOff: { id: string };
let sickness: { id: string };
let daysOff: { id: string };
let philippines: string;

/** Adds the Policy for `country`, failing the case if it's refused. */
async function addedPolicy(country: Country) {
  const result = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!result.ok) throw new Error(`${country} was refused`);
  return result.value.id;
}

/** Adds a Type, offered by no Policy yet. */
async function addedType(name: string, family: "leave" | "absence" = "leave") {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

/** Sets `settings` for the Type in the Policy, failing the case if refused. */
async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await policies.setPolicyType(
    policyId,
    typeId,
    settings,
    setUpDay,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

/** Records whole days of Time off on `on`, failing the case if refused. */
async function records(
  who: { id: string },
  typeId: string,
  firstDay: string,
  lastDay: string,
  on: string,
) {
  const added = await timeOff.addTimeOff(
    {
      workerId: who.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    on,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** The Worker's Carry-over of `typeId` out of 2026. */
const carryOverOf = async (workerId: string, typeId: string) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;

/** The Worker's Balance of `typeId` in 2027, as My time off reads it on `today`. */
async function balance2027(workerId: string, typeId: string, today: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/2027`),
    { workerId, year: "2027", path: "/my-time-off" },
  );
  return view.balances.find(
    ({ year, type }) => year === 2027 && type.id === typeId,
  );
}

const rule = (
  cap: number,
  protectedBy: CarryOverRule["protectedBy"] = [],
): CarryOverRule => ({
  tiers: [{ cap, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy,
});

beforeAll(async () => {
  // Malaysia: 100h of Hours off, 5h of it carrying for 3 months, and
  // Sickness protecting what it covered for 12 months, at 7h 30m a day.
  const malaysia = await addedPolicy("MY");
  await policies.setStandardDay(malaysia, 450, "2026-01-01");
  hoursOff = await addedType("Hours off");
  sickness = await addedType("Sickness", "absence");
  await set(malaysia, sickness.id, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "none" },
  });
  await set(malaysia, hoursOff.id, {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      unit: "hours",
      allowance: 6000,
      carryOver: rule(300, [{ typeId: sickness.id, expiryMonths: 12 }]),
    },
  });
  // The Philippines: 20 days of Days off, 5 carrying, until it's in hours.
  philippines = await addedPolicy("PH");
  daysOff = await addedType("Days off");
  await set(philippines, daysOff.id, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 20, carryOver: rule(5) },
  });

  // Farah: 2 days of Sickness, 15h, and a day of Hours off, 7h 30m.
  await records(farah, sickness.id, "2026-03-02", "2026-03-03", "2026-03-04");
  await records(farah, hoursOff.id, "2026-06-01", "2026-06-01", "2026-06-02");

  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await makeCarryOvers(db, madeOn);
});

describe("a Carry-over of a Type counted in hours", () => {
  it("is fixed in minutes, its Protected days the minutes the protecting Time off stored", async () => {
    const carryOver = await carryOverOf(farah.id, hoursOff.id);

    expect(carryOver).toMatchObject({
      unit: "hours",
      allowance: 6000,
      rule: { tiers: [{ cap: 300 }] },
      leftOver: 6000 - 450,
      days: 300,
    });
    expect(carryOver.parts).toMatchObject([
      { protectorName: "Sickness", covered: 900, days: 900 },
    ]);
  });

  it("counts in the next Leave year's Balance in hours", async () => {
    expect(
      await balance2027(farah.id, hoursOff.id, "2027-01-11"),
    ).toMatchObject({
      unit: "hours",
      entitlement: { days: 6000 + 300 + 900 },
    });
  });

  it("is fixed again in minutes when the year's Time off changes", async () => {
    await records(farah, hoursOff.id, "2026-12-01", "2026-12-01", "2027-01-06");

    expect(await carryOverOf(farah.id, hoursOff.id)).toMatchObject({
      unit: "hours",
      leftOver: 6000 - 900,
      days: 300,
    });
  });

  it("reminds the Worker of its unused minutes, in hours", async () => {
    await remindCarryOvers(db, "2027-03-10");

    const reminded = await owner
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Carry-over expiring")
      .execute();
    const hers = reminded
      .map(({ detail }) => detail as CarryOverExpiringEvent["detail"])
      .filter(({ workerId }) => workerId === farah.id);
    expect(hers).toEqual([
      expect.objectContaining({
        workerId: farah.id,
        typeName: "Hours off",
        unit: "hours",
        unusedMinutes: 300,
        lastDay: "2027-03-31",
      }),
    ]);
    expect(hers[0]).not.toHaveProperty("unusedDays");
  });
});

describe("a Carry-over fixed in days, in a Balance in hours", () => {
  it("converts at the average working day on its anchor", async () => {
    expect(await carryOverOf(paolo.id, daysOff.id)).toMatchObject({
      leftOver: 20,
      days: 5,
    });
    await policies.setStandardDay(philippines, 450, "2027-01-11");
    await set(philippines, daysOff.id, {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        unit: "hours",
        allowance: 9000,
        carryOver: rule(600),
      },
    });

    // 5 days × 7h 30m.
    expect(await balance2027(paolo.id, daysOff.id, "2027-01-11")).toMatchObject(
      {
        unit: "hours",
        entitlement: { days: 9000 + 2250 },
      },
    );
  });
});
