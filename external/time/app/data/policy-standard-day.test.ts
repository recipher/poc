// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Policy's Standard day: how long each Working day is for a Worker with
// no Working pattern, 8h on the Default, set to the minute or left to the
// layer above, each a Change in its History. Each case uses its own
// Countries, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
/** What a Policy's writes announce: a Standard day's Recounts. */
const announced = memoryPublisher<TimeEvent>();
const data = createPoliciesData(db, alice, announced);

const today = "2026-06-15";

/** A well-formed id nothing has. */
const unknown = "01KZ00000000000000000000ZZ";

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await data.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("the Default Policy's Standard day", () => {
  it("ships as 8h", async () => {
    expect((await data.defaultPolicy()).standardDay).toBe(480);
  });

  it("is never left blank", async () => {
    const policy = await data.defaultPolicy();

    expect(await data.setStandardDay(policy.id, null, today)).toEqual({
      ok: false,
      failure: "standardDayRequired",
    });
    expect((await data.defaultPolicy()).standardDay).toBe(480);
  });

  it("never loses it, by the check", async () => {
    await expect(
      sql`update policies set standard_day_minutes = null where country is null`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_default_standard_day_check/);
  });
});

describe("setting a Policy's Standard day", () => {
  it("sets it to the minute, then leaves it to the layer above, each an Edited Change", async () => {
    const policy = await addedPolicy("LA");
    expect(policy.standardDay).toBeNull();

    const set = await data.setStandardDay(policy.id, 450, today);

    expect(set).toMatchObject({
      ok: true,
      value: { standardDay: 450, version: 2 },
    });
    expect(
      await data.policyAt({ country: "LA", region: null, accountId: null }),
    ).toMatchObject({
      standardDay: 450,
    });
    const [setChange] = await policyHistory(policy.id);
    expect(setChange).toMatchObject({
      kind: "edited",
      by: alice,
      version: 2,
      before: { standardDay: null },
      after: { standardDay: 450 },
    });

    const cleared = await data.setStandardDay(policy.id, null, today);

    expect(cleared).toMatchObject({ ok: true, value: { standardDay: null } });
    const [clearChange] = await policyHistory(policy.id);
    expect(clearChange).toMatchObject({
      before: { standardDay: 450 },
      after: { standardDay: null },
    });
  });

  it("writes nothing for the Standard day it has", async () => {
    const policy = await addedPolicy("MV");
    await data.setStandardDay(policy.id, 420, today);
    const changes = (await policyHistory(policy.id)).length;

    const again = await data.setStandardDay(policy.id, 420, today);

    expect(again).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await policyHistory(policy.id)).toHaveLength(changes);
  });

  it("takes more than nothing and at most 24h, in whole minutes", async () => {
    const policy = await addedPolicy("BT");

    expect(await data.setStandardDay(policy.id, 1, today)).toMatchObject({
      ok: true,
      value: { standardDay: 1 },
    });
    expect(await data.setStandardDay(policy.id, 1440, today)).toMatchObject({
      ok: true,
      value: { standardDay: 1440 },
    });
    for (const minutes of [0, -30, 1441, 450.5]) {
      expect(await data.setStandardDay(policy.id, minutes, today)).toEqual({
        ok: false,
        failure: "standardDayOutOfRange",
      });
    }
    expect(
      (await data.policyAt({ country: "BT", region: null, accountId: null }))
        ?.standardDay,
    ).toBe(1440);
  });

  it("refuses a Policy that isn't there", async () => {
    expect(await data.setStandardDay(unknown, 450, today)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("removing a Policy that sets its Standard day", () => {
  it("refuses one that sets only its Standard day, and removes it once it's left to the layer above", async () => {
    const policy = await addedPolicy("NP");
    await data.setStandardDay(policy.id, 450, today);

    expect(await data.removePolicy(policy.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });

    await data.setStandardDay(policy.id, null, today);
    expect(await data.removePolicy(policy.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("counting by the Standard day", () => {
  const worker = (name: string) =>
    seededWorkers.find((worker) => worker.name === name)!;
  const sione = worker("Sione Taufa");
  const catalina = worker("Catalina Muñoz");
  const acme = seededAccount("Acme Construction");
  const publisher = memoryPublisher<TimeEvent>();
  const timeOffData = createTimeOffData(
    db,
    { id: "auth0|sione", name: "Sione Taufa", email: "sione@example.com" },
    publisher,
  );

  /** Adds a Type, offered in the Default as `settings`. */
  async function offered(name: string, settings: TypeSettings) {
    const added = await data.addType({ name, family: "absence" });
    if (!added.ok) throw new Error(`${name} was refused`);
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, added.value.id, settings, setUpDay);
    return added.value;
  }

  let annual: { id: string };
  let sickness: { id: string };

  beforeAll(async () => {
    annual = await offered("Standard annual leave", {
      approval: false,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    });
    sickness = await offered("Standard sickness", {
      approval: false,
      backdating: 7,
      counting: doesNotCount,
    });
  });

  /** Adds Time off on `on`, failing the case if it's refused. */
  async function added(input: Omit<NewTimeOff, "typeId">, on: string) {
    const result = await timeOffData.addTimeOff(
      { typeId: annual.id, ...input },
      on,
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    return result.value;
  }

  /** The counted days of the Time off with `id`, with both figures. */
  const figuresOf = (id: string) =>
    db
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute();

  it("gives each Working day the Effective Policy's Standard day, a Half day half of it", async () => {
    const tonga = await addedPolicy("TO");
    await data.setStandardDay(tonga.id, 450, today);

    // Monday 2 in the afternoon to Tuesday 3 August.
    const { id } = await added(
      {
        workerId: sione.id,
        firstDay: "2027-08-02",
        lastDay: "2027-08-03",
        startsAfternoon: true,
        endsMorning: false,
      },
      today,
    );

    expect(await figuresOf(id)).toEqual([
      { date: "2027-08-02", amount: "0.5", minutes: 225 },
      { date: "2027-08-03", amount: "1.0", minutes: 450 },
    ]);
  });

  it("takes an Account Policy's over its Country's, and the layer above's where it sets none", async () => {
    const chile = await addedPolicy("CL");
    await data.setStandardDay(chile.id, 450, today);
    const account = await addedPolicy("CL", acme);
    await data.setStandardDay(account.id, 420, today);
    const whole = {
      workerId: catalina.id,
      startsAfternoon: false,
      endsMorning: false,
    };

    const first = await added(
      { ...whole, firstDay: "2027-08-02", lastDay: "2027-08-02" },
      today,
    );
    await data.setStandardDay(account.id, null, today);
    const second = await added(
      { ...whole, firstDay: "2027-08-03", lastDay: "2027-08-03" },
      today,
    );

    expect(await figuresOf(first.id)).toEqual([
      { date: "2027-08-02", amount: "1.0", minutes: 420 },
    ]);
    expect(await figuresOf(second.id)).toEqual([
      { date: "2027-08-03", amount: "1.0", minutes: 450 },
    ]);
  });

  it("keeps the days gone of Open Absence at the day they were, and counts those after at the new one", async () => {
    const policy = await addedPolicy("WS");
    const sefo = worker("Sefo Tuilagi");
    // Reported on Wednesday 10 June.
    const reported = await timeOffData.addOpenAbsence(
      {
        workerId: sefo.id,
        typeId: sickness.id,
        firstDay: "2026-06-10",
        startsAfternoon: false,
      },
      "2026-06-10",
    );
    const { id } = (reported as { value: { id: string } }).value;

    // Changed on Friday 12 June, ended on Tuesday 16 June.
    await data.setStandardDay(policy.id, 450, "2026-06-12");
    const ended = await timeOffData.endOpenAbsence(
      { id, workerId: sefo.id, lastDay: "2026-06-16", endsMorning: false },
      "2026-06-16",
    );

    expect(ended.ok).toBe(true);
    expect(await figuresOf(id)).toEqual([
      { date: "2026-06-10", amount: "1.0", minutes: 480 },
      { date: "2026-06-11", amount: "1.0", minutes: 480 },
      { date: "2026-06-12", amount: "1.0", minutes: 480 },
      { date: "2026-06-15", amount: "1.0", minutes: 450 },
      { date: "2026-06-16", amount: "1.0", minutes: 450 },
    ]);
  });

  it("Recounts the Time off still to come of a Type counted in hours, its days gone kept, each announced by System with its minutes", async () => {
    const policy = await addedPolicy("TZ");
    const hourly = await offered("Standard hourly leave", {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        unit: "hours",
        allowance: 150 * 60,
        carryOver: noCarryOver,
      },
    });
    const neema = worker("Neema Mushi");
    // Friday 12 to Tuesday 16 June, today Monday 15.
    const { id } = await timeOffData
      .addTimeOff(
        {
          workerId: neema.id,
          typeId: hourly.id,
          firstDay: "2026-06-12",
          lastDay: "2026-06-16",
          startsAfternoon: false,
          endsMorning: true,
        },
        today,
      )
      .then((result) => {
        if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
        return result.value;
      });
    announced.published.length = 0;

    await data.setStandardDay(policy.id, 450, today);

    expect(await figuresOf(id)).toEqual([
      { date: "2026-06-12", amount: "1.0", minutes: 480 },
      { date: "2026-06-15", amount: "1.0", minutes: 480 },
      { date: "2026-06-16", amount: "0.5", minutes: 225 },
    ]);
    expect(announced.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: SYSTEM,
          reason: "Standard day changed",
          unit: "hours",
          timeOff: expect.objectContaining({ id, days: 2.5, minutes: 1185 }),
        }),
      }),
    ]);
  });

  it("Recounts leave for an Occasion or an Arrival by the hours it fixed, though its Type no longer counts in them, and leaves what fixed days alone", async () => {
    const policy = await addedPolicy("CM");
    const brice = worker("Brice Ngono");
    const { id: defaultId } = await data.defaultPolicy();
    const perOccasion = (unit: "hours" | "days"): TypeSettings => ({
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit,
        proRate: false,
        gives: { allowance: null, deadline: null, mostBlocks: null },
      },
    });
    const perArrival = (unit: "hours" | "days"): TypeSettings => ({
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit,
        allowance: unit === "hours" ? 40 * 60 : 5,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    });
    const inHours = await offered("Hourly caring", perOccasion("hours"));
    const inDays = await offered("Daily caring", perOccasion("days"));
    const hourlyArrival = await offered("Hourly birth", perArrival("hours"));
    const oneDay = async (
      typeId: string,
      day: string,
      what: Partial<NewTimeOff>,
    ) => {
      const result = await timeOffData.addTimeOff(
        {
          workerId: brice.id,
          typeId,
          firstDay: day,
          lastDay: day,
          startsAfternoon: false,
          endsMorning: false,
          ...what,
        },
        today,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
      return result.value.id;
    };
    const newOccasion = { date: "2026-07-01" };
    const hours = await oneDay(inHours.id, "2026-07-06", { newOccasion });
    const days = await oneDay(inDays.id, "2026-07-07", { newOccasion });
    const birth = await oneDay(hourlyArrival.id, "2026-07-08", {
      newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-08" },
    });
    // Each Type's unit changes; what was fixed doesn't.
    await data.setPolicyType(
      defaultId,
      inHours.id,
      perOccasion("days"),
      setUpDay,
    );
    await data.setPolicyType(
      defaultId,
      inDays.id,
      perOccasion("hours"),
      setUpDay,
    );
    await data.setPolicyType(
      defaultId,
      hourlyArrival.id,
      perArrival("days"),
      setUpDay,
    );

    await data.setStandardDay(policy.id, 450, today);

    const minutesOf = async (id: string) => (await figuresOf(id))[0]!.minutes;
    expect(await minutesOf(hours)).toBe(450);
    expect(await minutesOf(birth)).toBe(450);
    expect(await minutesOf(days)).toBe(480);
  });

  it("Recounts nothing counted in days: Time off to come keeps its count and minutes, and nothing is announced", async () => {
    const policy = await addedPolicy("UG");
    const grace = worker("Grace Nakato");
    const { id } = await added(
      {
        workerId: grace.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-07",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    const version = (
      await db
        .selectFrom("timeOff")
        .select("version")
        .where("id", "=", id)
        .executeTakeFirstOrThrow()
    ).version;
    announced.published.length = 0;

    await data.setStandardDay(policy.id, 450, today);

    expect(await figuresOf(id)).toEqual([
      { date: "2026-07-06", amount: "1.0", minutes: 480 },
      { date: "2026-07-07", amount: "1.0", minutes: 480 },
    ]);
    expect(
      await db
        .selectFrom("timeOff")
        .select("version")
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ version });
    expect(announced.published).toEqual([]);
  });
});
