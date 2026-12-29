// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { CarryOverExpiringEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { balanceRowsOf } from "../lib/balance-rows.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { createTimeData } from "./workers.server.ts";

// A carry-over rule with two Tiers (ADR 0088), as the Netherlands has it,
// in hours: up to the statutory days (4 weeks, 160h) for 6 months, then up
// to the extra days (5 days, 40h) for 60 months. What's left fills the
// longest-lasting Tier first. Under the Default Policy, at 8h a day:
// Vakantie, 200h (25 days) a Leave year from 1 January. Carry-overs are
// made on 5 January each year.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Full-time, Monday to Friday. */
const sanne = worker("Sanne Visser");
/** Part-time: 24 hours a week, three days of 8h. */
const sione = worker("Sione Taufa");
/** Full-time, with Sickness protecting what it covers. */
const tendai = worker("Tendai Moyo");

const hour = 60;

let vakantie: { id: string };
let annual: { id: string };
let sickness: { id: string };
let shortTiers: { id: string };

/** Records whole days of Time off of `typeId`, failing the case if refused. */
async function records(
  who: { id: string },
  typeId: string,
  firstDay: string,
  lastDay: string,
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
    firstDay,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** The Worker's Carry-over of `typeId` out of the Leave year starting in `year`. */
const carryOverOut = async (
  who: { id: string },
  year: number,
  typeId = vakantie.id,
) =>
  (await readCarryOvers(db, [who.id])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearFirstDay === `${year}-01-01`,
  )!;

/** Each part of a Carry-over beyond its first Tier, as the test reads it. */
const partsOf = (carryOver: Awaited<ReturnType<typeof carryOverOut>>) =>
  (carryOver.parts ?? []).map(
    ({ protectorTypeId, passing, useBy, carriedFrom, days }) => ({
      protectorTypeId,
      passing,
      useBy,
      ...(passing ? { carriedFrom } : {}),
      days,
    }),
  );

/** The Worker's Balance of `typeId` in `year`, as My time off reads it on `today`. */
async function balanceIn(
  who: { id: string },
  year: number,
  today: string,
  typeId = vakantie.id,
) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId: who.id, year: String(year), path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === year && balance.type.id === typeId,
  )!;
}

beforeAll(async () => {
  const { id: defaultPolicy } = await policies.defaultPolicy();
  await policies.setStandardDay(defaultPolicy, 8 * hour, "2026-01-01");
  const added = async (name: string, family: "leave" | "absence") => {
    const result = await policies.addType({ name, family });
    if (!result.ok) throw new Error(`${name} was refused`);
    return result.value;
  };
  vakantie = await added("Vakantie", "leave");
  annual = await added("Annual leave", "leave");
  sickness = await added("Sickness", "absence");
  shortTiers = await added("Short-tier leave", "leave");
  const set = async (typeId: string, settings: TypeSettings) => {
    const result = await policies.setPolicyType(
      defaultPolicy,
      typeId,
      settings,
      setUpDay,
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  };
  await set(vakantie.id, {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      unit: "hours",
      allowance: 200 * hour,
      carryOver: {
        tiers: [
          { cap: 160 * hour, expiryMonths: 6 },
          { cap: 40 * hour, expiryMonths: 60 },
        ],
        deficitCarries: false,
        protectedBy: [],
      },
    },
  });
  await set(sickness.id, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "none" },
  });
  await set(annual.id, {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: {
        tiers: [
          { cap: 4, expiryMonths: 6 },
          { cap: 2, expiryMonths: 60 },
        ],
        deficitCarries: false,
        protectedBy: [{ typeId: sickness.id, expiryMonths: 18 }],
      },
    },
  });
  // Both Tiers lapse within the next year: up to 2 days for 3 months,
  // then up to 3 for 9 months.
  await set(shortTiers.id, {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      allowance: 10,
      carryOver: {
        tiers: [
          { cap: 2, expiryMonths: 3 },
          { cap: 3, expiryMonths: 9 },
        ],
        deficitCarries: false,
        protectedBy: [],
      },
    },
  });
  // Monday to Wednesday, 8h a day: 24 of the Full-time week's 40 hours.
  const pattern = await patterns.addPattern(
    {
      workerId: sione.id,
      from: "2025-12-29",
      weeks: 1,
      minutes: [480, 480, 480, 0, 0, 0, 0],
    },
    "2025-12-01",
  );
  if (!pattern.ok) throw new Error(`Refused: ${JSON.stringify(pattern)}`);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );

  // 2026: Sanne uses 22 of her 25 days, leaving 3 (24h). Tendai takes 10
  // days of Annual leave and is off sick for 3. Sione takes nothing.
  await records(sanne, vakantie.id, "2026-09-01", "2026-09-30");
  await records(tendai, annual.id, "2026-09-01", "2026-09-14");
  await records(tendai, sickness.id, "2026-10-05", "2026-10-07");
  await makeCarryOvers(db, "2027-01-05");
  // Tendai takes 3 days of Short-tier leave: the first Tier's 2, which
  // lapse first, then 1 of the second's.
  await records(tendai, shortTiers.id, "2027-02-01", "2027-02-03");
  // 2027: Sanne uses 15 days (120h), all of the year's own.
  await records(sanne, vakantie.id, "2027-09-01", "2027-09-21");
  await makeCarryOvers(db, "2028-01-05");
  // 2028: 2 days (16h) in January, of the statutory 40h that lapse on 30
  // June, then the whole year's own 25 days in the autumn.
  await records(sanne, vakantie.id, "2028-01-10", "2028-01-11");
  await records(sanne, vakantie.id, "2028-09-01", "2028-10-05");
  await makeCarryOvers(db, "2029-01-05");
  // 2029 to 2031: nothing taken.
  await makeCarryOvers(db, "2030-01-05");
  await makeCarryOvers(db, "2031-01-05");
  await makeCarryOvers(db, "2032-01-05");
  // Six Leave years closed, more than a hook's default time on a busy
  // machine.
}, 60_000);

describe("A rule with two Tiers", () => {
  it("fills the longest-lasting Tier first: 3 days left carry for 5 years, none for 6 months", async () => {
    const out2026 = await carryOverOut(sanne, 2026);

    expect(out2026).toMatchObject({
      unit: "hours",
      rule: {
        tiers: [
          { cap: 160 * hour, expiryMonths: 6 },
          { cap: 40 * hour, expiryMonths: 60 },
        ],
      },
      leftOver: 24 * hour,
      days: 0,
    });
    expect(partsOf(out2026)).toEqual([
      {
        protectorTypeId: null,
        passing: false,
        useBy: "2031-12-31",
        days: 24 * hour,
      },
    ]);
  });

  it("fills each Tier up to its cap, the extra days passing through and the statutory ones kept 6 months", async () => {
    const out2027 = await carryOverOut(sanne, 2027);

    // 80h of the year's own left, and the 24h carried from 2026 unused.
    expect(out2027).toMatchObject({ leftOver: 104 * hour, days: 40 * hour });
    expect(partsOf(out2027)).toEqual([
      {
        protectorTypeId: null,
        passing: true,
        useBy: "2031-12-31",
        carriedFrom: "2026-01-01",
        days: 24 * hour,
      },
      {
        protectorTypeId: null,
        passing: false,
        useBy: "2032-12-31",
        days: 40 * hour,
      },
    ]);
  });

  it("lapses the statutory days unused 6 months on, using them first, each Tier its own row", async () => {
    const balance = await balanceIn(sanne, 2028, "2028-07-01");

    expect(balanceRowsOf(balance, "2028-07-01")).toMatchObject({
      carried: [
        {
          label: "Carried from 2027",
          days: 40 * hour,
          left: 0,
        },
      ],
      outlasting: [
        {
          label: "Carried from 2026",
          days: 24 * hour,
          left: 24 * hour,
          date: "use by 31 December 2031",
        },
        {
          label: "Carried from 2027",
          days: 40 * hour,
          left: 40 * hour,
          date: "use by 31 December 2032",
        },
      ],
    });
    // 24h of the statutory 40h lapsed; the extra days all pass through.
    const out2028 = await carryOverOut(sanne, 2028);
    expect(out2028).toMatchObject({ leftOver: 64 * hour, days: 0 });
    expect(partsOf(out2028)).toEqual([
      {
        protectorTypeId: null,
        passing: true,
        useBy: "2032-12-31",
        carriedFrom: "2027-01-01",
        days: 40 * hour,
      },
      {
        protectorTypeId: null,
        passing: true,
        useBy: "2031-12-31",
        carriedFrom: "2026-01-01",
        days: 24 * hour,
      },
      {
        protectorTypeId: null,
        passing: false,
        useBy: "2033-12-31",
        days: 0,
      },
    ]);
  });

  it("keeps the extra days 5 years, then lapses them, over 5+ years", async () => {
    const out2030 = await carryOverOut(sanne, 2030);
    // 200h of its own and 264h carried in, less 2029's statutory 160h
    // that lapsed: 3 years' extra days pass, 2030's fill both Tiers.
    expect(out2030).toMatchObject({ leftOver: 304 * hour, days: 160 * hour });
    expect(
      partsOf(out2030).map(({ passing, useBy, days }) => ({
        passing,
        useBy,
        days,
      })),
    ).toEqual([
      { passing: true, useBy: "2034-12-31", days: 40 * hour },
      { passing: true, useBy: "2032-12-31", days: 40 * hour },
      { passing: true, useBy: "2031-12-31", days: 24 * hour },
      { passing: false, useBy: "2035-12-31", days: 40 * hour },
    ]);

    // 2026's extra days lapse at the end of 2031, never passing on.
    const balance = await balanceIn(sanne, 2031, "2031-12-01");
    expect(balanceRowsOf(balance, "2031-12-01").carried).toEqual([
      {
        label: "Carried from 2030",
        days: 160 * hour,
        left: 0,
        date: "160h lapsed on 30 Jun",
        warn: false,
      },
      {
        label: "Carried from 2026",
        days: 24 * hour,
        left: 24 * hour,
        date: "use by 31 December 2031",
        warn: true,
      },
    ]);
    const out2031 = await carryOverOut(sanne, 2031);
    expect(
      partsOf(out2031)
        .filter(({ passing }) => passing)
        .map(({ carriedFrom }) => carriedFrom)
        .sort(),
    ).toEqual(["2027-01-01", "2029-01-01", "2030-01-01"]);
  });

  it("cuts a part-timer's caps by their Working pattern, so the line between their Tiers moves with them", async () => {
    // 24 of 40 hours: 120h of Allowance, all left; 96h statutory, 24h extra.
    const out2026 = await carryOverOut(sione, 2026);

    expect(out2026).toMatchObject({
      rule: { tiers: [{ cap: 160 * hour }, { cap: 40 * hour }] },
      leftOver: 120 * hour,
      days: 96 * hour,
    });
    expect(partsOf(out2026)).toEqual([
      {
        protectorTypeId: null,
        passing: false,
        useBy: "2031-12-31",
        days: 24 * hour,
      },
    ]);
  });

  it("fills newly Protected days before either Tier, then the longest-lasting, the rest lapsing", async () => {
    // 15 left: 3 Protected by Sickness, then 2 extra, then 4 statutory.
    const out2026 = await carryOverOut(tendai, 2026, annual.id);

    expect(out2026).toMatchObject({ leftOver: 15, days: 4 });
    expect(partsOf(out2026)).toEqual([
      {
        protectorTypeId: sickness.id,
        passing: false,
        useBy: "2028-06-30",
        days: 3,
      },
      {
        protectorTypeId: null,
        passing: false,
        useBy: "2031-12-31",
        days: 2,
      },
    ]);
  });
});

describe("Reminding a rule's Tiers", () => {
  it("reminds a second Tier lapsing in its own year of what's unused of it alone", async () => {
    await remindCarryOvers(db, "2027-09-10");

    const reminded = await owner
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Carry-over expiring")
      .execute();
    expect(
      reminded
        .map(({ detail }) => detail as CarryOverExpiringEvent["detail"])
        .filter(
          ({ workerId, typeId }) =>
            workerId === tendai.id && typeId === shortTiers.id,
        ),
    ).toEqual([
      expect.objectContaining({
        unusedDays: 2,
        lastDay: "2027-09-30",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      }),
    ]);
  });
});
