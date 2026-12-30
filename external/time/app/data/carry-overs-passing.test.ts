// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { balanceRowsOf } from "../lib/balance-rows.ts";
import { leavesOf } from "../lib/leaves.ts";
import { leavesText } from "../lib/leaves-text.ts";
import { yearEndText } from "../lib/balance-text.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;

let annual: { id: string };

const settings: TypeSettings = {
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: {
      tiers: [{ cap: "unlimited", expiryMonths: 24 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
};

async function records(firstDay: string, lastDay: string, on: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId: sione.id,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    on,
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

/** Sione's Carry-over of Annual leave out of the Leave year starting in `year`. */
const carryOverOut = async (year: number) =>
  (await readCarryOvers(db, [sione.id])).find(
    ({ yearFirstDay }) => yearFirstDay === `${year}-01-01`,
  )!;

/** Sione's Balance of Annual leave in `year`, as My time off reads it on `today`. */
async function balanceIn(year: number, today: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId: sione.id, year: String(year), path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === year && balance.type.id === annual.id,
  )!;
}

const partsOf = (carryOver: Awaited<ReturnType<typeof carryOverOut>>) =>
  (carryOver.parts ?? []).map(
    ({ protectorTypeId, passing, useBy, carriedFrom, days }) => ({
      protectorTypeId,
      passing,
      useBy,
      carriedFrom,
      days,
    }),
  );

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  await policies.setPolicyType(id, annual.id, settings, setUpDay);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await records("2026-06-01", "2026-06-12", "2026-06-01");
  await makeCarryOvers(db, "2027-01-05");
  await records("2027-06-01", "2027-06-28", "2027-06-01");
  await makeCarryOvers(db, "2028-01-05");
  await records("2028-01-10", "2028-01-12", "2028-01-10");
  await makeCarryOvers(db, "2029-01-05");
});

describe("Days carried that outlast the next Leave year", () => {
  it("pass into its Carry-over with their use-by date, outside the cap, and the rest carries by the Tier", async () => {
    const out2027 = await carryOverOut(2027);

    expect(out2027).toMatchObject({ leftOver: 20, days: 5 });
    expect(partsOf(out2027)).toEqual([
      {
        protectorTypeId: null,
        passing: true,
        useBy: "2028-12-31",
        carriedFrom: "2026-01-01",
        days: 15,
      },
    ]);
  });
});

describe("A Worker holding days carried from several years", () => {
  it("uses those that lapse in the year first, and each part lapses on its own date", async () => {
    const out2028 = await carryOverOut(2028);

    expect(out2028).toMatchObject({ leftOver: 30, days: 25 });
    expect(partsOf(out2028)).toEqual([
      {
        protectorTypeId: null,
        passing: true,
        useBy: "2029-12-31",
        carriedFrom: "2027-01-01",
        days: 5,
      },
    ]);
  });
});

describe("A Balance with days carried from more than one year", () => {
  it("has a row for each, labelled by the year it came from, used soonest to lapse first, the headline their total", async () => {
    const today = "2028-02-01";
    const balance = await balanceIn(2028, today);

    expect(balance.left).toBe(25 + 5 + 15 - 3);
    expect(balanceRowsOf(balance, today)).toEqual({
      carried: [
        {
          label: "Carried from 2026",
          days: 15,
          left: 12,
          date: "use by 31 December 2028",
          warn: true,
        },
      ],
      thisYears: { days: 25, left: 25 },
      outlasting: [
        {
          label: "Carried from 2027",
          days: 5,
          left: 5,
          date: "use by 31 December 2029",
          warn: true,
        },
      ],
    });
  });

  it("says what a request leaves of each, in the order it takes them", async () => {
    const balance = await balanceIn(2028, "2028-02-01");
    const day = (date: string) => ({ date, amount: 1, minutes: 480 });

    const [leaves] = leavesOf([balance], annual.id, [
      day("2028-03-01"),
      day("2028-03-02"),
    ]);
    expect(leaves).toMatchObject({
      left: 40,
      pots: {
        carried: [
          {
            days: 2,
            from: 12,
            to: 10,
            expiryDate: "2028-12-31",
            leftIn: { start: "2026-01-01", end: "2026-12-31" },
          },
        ],
        thisYears: { days: 0, from: 25, to: 25 },
      },
    });
    expect(leavesText("Annual leave", [leaves!]).leaves).toEqual([
      "In the Leave year to 31 Dec 2028: 2 carried from 2026 (use by 31 Dec): 12 → 10 left",
      "0 from this year’s: 25 → 25 left",
    ]);
  });

  it("labels a single part by its year too", async () => {
    const today = "2027-02-01";
    const rows = balanceRowsOf(await balanceIn(2027, today), today);

    expect(rows.outlasting).toMatchObject([{ label: "Carried from 2026" }]);
  });
});

describe("A Leave year's end", () => {
  it("forecasts the days carried that pass through apart from what the Tier would carry", async () => {
    const balance = await balanceIn(2029, "2029-10-01");

    expect(balance.yearEnd).toMatchObject({ left: 55, carried: 25, lapse: 5 });
    expect(yearEndText(balance.yearEnd!, "days").what).toBe(
      "25 days carried will pass through · 25 days will carry over · 5 days will lapse",
    );
  });

  it("once ended, says what passed through", async () => {
    const balance = await balanceIn(2027, "2028-02-01");

    expect(yearEndText(balance.yearEnd!, "days").what).toBe(
      "15 days carried passed through · 5 days carried over",
    );
  });
});

// Last: it changes 2026's Time off.
describe("Fixing a Carry-over again", () => {
  it("refills by the stored rule and runs on down the chain, carrying the passing part with it", async () => {
    const [june2026] = await db
      .selectFrom("timeOff")
      .select("id")
      .where("workerId", "=", sione.id)
      .where("firstDay", "=", "2026-06-01")
      .execute();
    const corrected = await timeOff.correctTimeOff(
      {
        roles: asWorkforceManager,
        id: june2026!.id,
        workerId: sione.id,
        firstDay: "2026-06-01",
        lastDay: "2026-06-05",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2029-01-11",
    );
    expect(corrected.ok).toBe(true);

    expect(await carryOverOut(2026)).toMatchObject({ leftOver: 20, days: 20 });
    const out2027 = await carryOverOut(2027);
    expect(out2027).toMatchObject({ leftOver: 25, days: 5 });
    expect(partsOf(out2027)).toEqual([
      expect.objectContaining({ carriedFrom: "2026-01-01", days: 20 }),
    ]);
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: out2027.id,
    });
    expect(changes[0]).toMatchObject({
      reason: "Carry-over into the year changed",
    });
    expect(await carryOverOut(2028)).toMatchObject({ leftOver: 30, days: 25 });
  });
});
