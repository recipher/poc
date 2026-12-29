// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, TimeOffEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { beforeEach, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Type's unit (ADR 0086): days by default, hours or, per Arrival, weeks,
// set on any Policy and inherited down its layers where a Policy leaves it
// to the layer above, never with an amount in another unit. In hours, a
// Working day costs its length and a Half day half of it, and a Balance
// sums the counted days' minutes. Each case uses its own Countries.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const publisher = memoryPublisher<TimeEvent>();
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-06-15";

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;

beforeEach(() => {
  publisher.published.length = 0;
});

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await policies.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

/** Adds a Type, offered by no Policy yet. */
async function addedType(name: string) {
  const added = await policies.addType({ name, family: "leave" });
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

/** 187h 30m a Leave year, up to 5h carrying over for 3 months. */
const inHours = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "hours",
    allowance: 187 * 60 + 30,
    carryOver: { ...noCarryOver, tiers: [{ cap: 300, expiryMonths: 3 }] },
  },
} as const satisfies TypeSettings;

/** Adds whole days of Time off of `typeId`, failing the case if refused. */
async function added(
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
  startsAfternoon = false,
) {
  const result = await timeOff.addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon,
      endsMorning: false,
    },
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The Worker's Balance of `typeId` in the Leave year 2027, as My time off reads it. */
async function balance2027(workerId: string, typeId: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/2027`),
    { workerId, year: "2027", path: "/my-time-off" },
  );
  return view.balances.find(
    ({ year, type }) => year === 2027 && type.id === typeId,
  );
}

/** What the last Event published says of the Time off and its unit. */
const lastAnnounced = () => {
  const event = publisher.published.at(-1) as TimeOffEvent;
  return {
    unit: event.detail.unit,
    days: event.detail.timeOff.days,
    minutes: event.detail.timeOff.minutes,
  };
};

describe("a Type counted in hours", () => {
  it("is set on a Policy with its Allowance and Carry-over cap in minutes, an Edited Change saying so", async () => {
    const policy = await addedPolicy("KZ");
    const type = await addedType("Hourly leave");

    await set(policy.id, type.id, inHours);

    expect(
      (
        await policies.policyAt({
          country: "KZ",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toEqual(inHours);
    const [change] = (
      await readHistory(db, { record: "policy", id: policy.id })
    ).changes;
    expect(change?.after).toMatchObject({
      [type.id]: {
        unit: "hours",
        allowance: null,
        allowanceMinutes: 11250,
        carryOverCap: null,
        carryOverCapMinutes: 300,
      },
    });
  });

  it("costs a Working day its length and a Half day half, announced in hours, and its Balance sums the minutes", async () => {
    const policy = await addedPolicy("CM");
    await policies.setStandardDay(policy.id, 450, today);
    const type = await addedType("Hours off");
    await set(policy.id, type.id, inHours);
    const brice = worker("Brice Ngono");

    // Monday 2 August 2027 in the afternoon to Tuesday 3.
    await added(brice.id, type.id, "2027-08-02", "2027-08-03", true);

    expect(lastAnnounced()).toEqual({ unit: "hours", days: 1.5, minutes: 675 });
    expect(await balance2027(brice.id, type.id)).toMatchObject({
      unit: "hours",
      entitlement: { allowance: 11250, days: 11250 },
      booked: 675,
      left: 11250 - 675,
    });
  });
});

describe("a Type's unit down a Policy's layers", () => {
  it("is inherited by a Policy that leaves it, for a Type that doesn't count", async () => {
    const colombia = await addedPolicy("CO");
    const granite = await addedPolicy("CO", seededAccount("Granite & Co"));
    const type = await addedType("Hourly absence");
    const offered = { approval: false, backdating: "unlimited" } as const;
    await set(colombia.id, type.id, {
      ...offered,
      counting: { per: "none", unit: "hours" },
    });
    await set(granite.id, type.id, {
      ...offered,
      backdating: 30,
      counting: doesNotCount,
    });

    await added(
      worker("Juliana Ospina").id,
      type.id,
      "2027-08-02",
      "2027-08-02",
    );

    expect(lastAnnounced()).toEqual({ unit: "hours", days: 1, minutes: 480 });
  });

  it("is inherited by a Policy that leaves it, for a Type that counts, its amounts in the unit it inherits", async () => {
    const philippines = await addedPolicy("PH");
    const cobalt = await addedPolicy("PH", seededAccount("Cobalt Facilities"));
    const type = await addedType("Leave by the hour");
    await set(philippines.id, type.id, inHours);
    // 150h, in the hours it inherits.
    await set(cobalt.id, type.id, {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance: 150 * 60,
        carryOver: noCarryOver,
      },
    });
    const paolo = worker("Paolo Reyes");

    await added(paolo.id, type.id, "2027-08-02", "2027-08-03");

    expect(lastAnnounced()).toEqual({ unit: "hours", days: 2, minutes: 960 });
    expect(await balance2027(paolo.id, type.id)).toMatchObject({
      unit: "hours",
      entitlement: { allowance: 9000, days: 9000 },
      booked: 960,
    });
    expect(
      await db
        .selectFrom("policyTypes")
        .select(["unit", "allowance", "allowanceMinutes"])
        .where("policyId", "=", cobalt.id)
        .where("typeId", "=", type.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ unit: null, allowance: null, allowanceMinutes: 9000 });
  });

  it("is days on the Default where it leaves it, written as left", async () => {
    const { id: defaultId } = await policies.defaultPolicy();
    const type = await addedType("Leave by the day, by default");

    await set(defaultId, type.id, {
      approval: false,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
    });

    expect(
      await db
        .selectFrom("policyTypes")
        .select(["unit", "allowance", "allowanceMinutes"])
        .where("policyId", "=", defaultId)
        .where("typeId", "=", type.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ unit: null, allowance: "20.0", allowanceMinutes: null });
    expect(await balance2027(worker("Aminata Diop").id, type.id)).toMatchObject(
      { unit: "days", entitlement: { allowance: 20 } },
    );
  });

  it("is kept by a Policy that sets its own, in days under hours", async () => {
    const malaysia = await addedPolicy("MY");
    const type = await addedType("Leave by the day, here");
    await set(malaysia.id, type.id, {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        unit: "days",
        allowance: 20,
        carryOver: noCarryOver,
      },
    });
    const { id: defaultId } = await policies.defaultPolicy();

    await set(defaultId, type.id, inHours);

    const siti = seededWorkers.find(({ country }) => country === "MY")!;
    expect(await balance2027(siti.id, type.id)).toMatchObject({
      unit: "days",
      entitlement: { allowance: 20, days: 20 },
    });
  });
});

describe("the refusal to inherit an amount in another unit", () => {
  /** 20 days a Leave year, its unit left to the layers above. */
  const leftToAbove = {
    approval: false,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
  } as const satisfies TypeSettings;

  it("refuses a unit changed above a Policy that inherits it, naming the Policy, until it sets its own", async () => {
    const { id: defaultId } = await policies.defaultPolicy();
    const ecuador = await addedPolicy("EC");
    const type = await addedType("Leave inherited in days");
    await set(defaultId, type.id, leftToAbove);
    await set(ecuador.id, type.id, leftToAbove);

    expect(
      await policies.setPolicyType(defaultId, type.id, inHours, setUpDay),
    ).toEqual({
      ok: false,
      failure: "unitInherited",
      policies: ["Ecuador"],
    });

    await set(ecuador.id, type.id, {
      ...leftToAbove,
      counting: { ...leftToAbove.counting, unit: "days" },
    });
    expect(
      (await policies.setPolicyType(defaultId, type.id, inHours, setUpDay)).ok,
    ).toBe(true);
  });

  it("refuses handing a Type back where it leaves a Policy below inheriting another unit", async () => {
    const vanuatu = await addedPolicy("VU");
    const account = seededWorkers.find(
      ({ country, accountId }) => country === "VU" && accountId,
    )!.accountId!;
    const below = await addedPolicy("VU", account);
    const type = await addedType("Leave handed back");
    await set(vanuatu.id, type.id, inHours);
    await set(below.id, type.id, {
      ...leftToAbove,
      counting: { ...leftToAbove.counting, allowance: 150 * 60 },
    });

    const refused = await policies.clearPolicyType(
      vanuatu.id,
      type.id,
      setUpDay,
    );

    expect(refused).toMatchObject({ ok: false, failure: "unitInherited" });
  });

  it("refuses a unit changed above a Policy the server a deploy behind wrote, its amounts in days", async () => {
    const { id: defaultId } = await policies.defaultPolicy();
    const guatemala = await addedPolicy("GT");
    const type = await addedType("Leave from before units");
    await set(defaultId, type.id, leftToAbove);
    // As the server a deploy behind writes it: no unit, its amounts in days.
    await owner
      .insertInto("policyTypes")
      .values({
        policyId: guatemala.id,
        typeId: type.id,
        withdrawn: false,
        approval: false,
        backdating: "unlimited",
        counts: true,
        allowance: "25",
        carryOverDeficit: false,
      })
      .execute();

    expect(
      await policies.setPolicyType(defaultId, type.id, inHours, setUpDay),
    ).toEqual({
      ok: false,
      failure: "unitInherited",
      policies: ["Guatemala"],
    });
  });
});
