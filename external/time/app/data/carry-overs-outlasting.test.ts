// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { balanceRowsOf } from "../lib/balance-rows.ts";
import { leavesOf } from "../lib/leaves.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Tier that lasts beyond the next Leave year (ADR 0088), as Italy's 18
// months do: its days carried are used after the year's own, soonest to
// lapse first, and outlast it. Sione's Leave year runs from 1 January
// under the Default Policy: 25 days of Annual leave, of which 10 carry for
// 18 months, and 25 of Open leave, all of which carries, for 18 months.
// Carry-overs out of 2026 are made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

// In Tonga, which Time holds no Holidays for: Monday to Friday.
const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;

const today = "2027-04-12";

let annual: { id: string };
let open: { id: string };

/** Leave of 25 days a year, carried by `cap` for 18 months. */
const settings = (cap: number | "unlimited"): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: {
      tiers: [{ cap, expiryMonths: 18 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

/** Records Sione's whole days of `typeId`, failing the case if refused. */
async function records(typeId: string, firstDay: string, lastDay: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId: sione.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2027-01-11",
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** Sione's Carry-over of `typeId` out of 2026. */
const carryOverOf = async (typeId: string) =>
  (await readCarryOvers(db, [sione.id])).find(
    (carryOver) => carryOver.typeId === typeId,
  )!;

/** Sione's Balance of `typeId` in 2027, as My time off reads it on `today`. */
async function balance2027(typeId: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/2027`),
    { workerId: sione.id, year: "2027", path: "/my-time-off" },
  );
  return view.balances.find(
    ({ year, type }) => year === 2027 && type.id === typeId,
  )!;
}

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const add = async (name: string) => {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value;
  };
  annual = await add("Annual leave");
  open = await add("Open leave");
  await policies.setPolicyType(id, annual.id, settings(10), setUpDay);
  await policies.setPolicyType(id, open.id, settings("unlimited"), setUpDay);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  // 10 days of each in 2026, leaving 15.
  await records(annual.id, "2026-06-01", "2026-06-12");
  await records(open.id, "2026-07-06", "2026-07-17");
  await makeCarryOvers(db, "2027-01-05");
  // 28 days of Annual leave in 2027, from 1 February to 10 March: the
  // year's own 25, then 3 of the 10 carried.
  await records(annual.id, "2027-02-01", "2027-03-10");
});

describe("A Carry-over made by an 18-month Tier", () => {
  it("lasts 18 months from its anchor, less a day", async () => {
    const carryOver = await carryOverOf(annual.id);

    expect(carryOver).toMatchObject({
      anchor: "2027-01-01",
      days: 10,
      rule: { tiers: [{ cap: 10, expiryMonths: 18 }] },
    });
    expect(
      await owner
        .selectFrom("carryOverTierParts")
        .select(["useBy", "days"])
        .where("carryOverId", "=", carryOver.id)
        .execute(),
    ).toEqual([{ useBy: "2028-06-30", days: "10.0" }]);
  });

  it("with no limit, carries everything left", async () => {
    expect(await carryOverOf(open.id)).toMatchObject({
      days: 15,
      leftOver: 15,
      rule: { tiers: [{ cap: "unlimited", expiryMonths: 18 }] },
    });
  });
});

describe("Days carried that outlast the year", () => {
  it("are used after the year's own, lapsing nothing in it", async () => {
    const balance = await balance2027(annual.id);

    expect(balance.left).toBe(25 + 10 - 28);
    expect(balance.entitlement.lapse).toBe(0);
    expect(balance.entitlement.uses).toEqual([
      {
        expiryDate: "2028-06-30",
        used: 3,
        unused: 7,
        expired: false,
        lapse: 0,
      },
    ]);
  });

  it("are a row of their own after This year's", async () => {
    const rows = balanceRowsOf(await balance2027(annual.id), today);

    expect(rows.carried).toEqual([]);
    expect(rows.thisYears).toEqual({ days: 25, left: 0 });
    expect(rows.outlasting).toEqual([
      {
        label: "Carried from 2026",
        days: 10,
        left: 7,
        date: "use by 30 June 2028",
        warn: true,
      },
    ]);
  });

  it("are what a request takes once the year's own are used, as what it leaves says", async () => {
    const balance = await balance2027(annual.id);

    const [leaves] = leavesOf([balance], annual.id, [
      { date: "2027-05-03", amount: 1, minutes: 480 },
      { date: "2027-05-04", amount: 1, minutes: 480 },
    ]);
    expect(leaves).toMatchObject({
      left: 5,
      pots: {
        carried: [],
        thisYears: { days: 0, from: 0, to: 0 },
        outlasting: [
          {
            days: 2,
            from: 7,
            to: 5,
            expiryDate: "2028-06-30",
            afterExpiry: false,
          },
        ],
      },
    });
  });

  it("with no limit and none used, are all left beside the year's own", async () => {
    const balance = await balance2027(open.id);

    expect(balance.left).toBe(25 + 15);
    expect(balanceRowsOf(balance, today)).toMatchObject({
      carried: [],
      thisYears: { days: 25, left: 25 },
      outlasting: [{ label: "Carried from 2026", days: 15, left: 15 }],
    });
  });
});
