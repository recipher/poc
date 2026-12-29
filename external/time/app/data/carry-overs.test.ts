// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { balancesOf } from "../lib/balances.ts";
import {
  doesNotCount,
  noCarryOver,
  type CarryOverRule,
  type TypeSettings,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { yearFrom } from "../test/leave-years.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Fixing a Leave year when it ends (ADR 0073): making the missing
// Carry-overs, the carry sum as stored, go-live, who gets one, running it
// twice, the History, what a closed year then reads, the refused
// Adjustment, and the table's checks. One run on 5 January 2027 closes
// 2026 for everyone; each case reads its own Worker's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// In the Default Policy, the Leave year from 1 January.
const luka = worker("Luka Kovačević");
const oliver = worker("Oliver Bennett");
const hannah = worker("Hannah Price");
// Started 13 April 2026.
const moussa = worker("Moussa Ndiaye");
// Left 31 March 2026.
const jose = worker("José Alvarado");
// Under the Netherlands' Policy, which carries a deficit.
const sanne = worker("Sanne Visser");
// Under Japan's, whose Leave year from 1 April last ended 31 March 2026.
const kenji = worker("Kenji Watanabe");

const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const timeOffFor = (user: { name: string; email: string }) =>
  createTimeOffData(
    db,
    { id: `auth0|${user.name}`, name: user.name, email: user.email },
    memoryPublisher(),
  );

/** What System adds when it makes Carry-overs. */
const fixedOn = "2027-01-05";

const settings = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver },
});
const notCounting: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: doesNotCount,
};
const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

let annual: { id: string };
let lieu: { id: string };
let study: { id: string };
let sickness: { id: string };
let netherlands: string;
let made: number;

/** Adds a Type, for `family`. */
async function addType(name: string, family: "leave" | "absence" = "leave") {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

/** Asks for Leave of `typeId` from `firstDay` to `lastDay`, on that day. */
async function asks(
  who: { id: string; name: string; email: string },
  typeId: string,
  firstDay: string,
  lastDay = firstDay,
) {
  const added = await timeOffFor(who).addTimeOff(
    {
      workerId: who.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    firstDay,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

/** The Worker's Carry-overs, by Type. */
/** A Carry-over's deficit, as it's stored. */
const storedDeficit = (id: string) =>
  owner
    .selectFrom("carryOvers")
    .select(["deficit"])
    .where("id", "=", id)
    .executeTakeFirst();

async function carryOversOf(workerId: string) {
  const carried = await readCarryOvers(db, [workerId]);
  return new Map(carried.map((carryOver) => [carryOver.typeId, carryOver]));
}

beforeAll(async () => {
  annual = await addType("Annual leave");
  lieu = await addType("Time off in lieu");
  study = await addType("Study leave");
  sickness = await addType("Sickness", "absence");
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    annual.id,
    settings(25, fiveForThreeMonths),
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    lieu.id,
    settings(2, fiveForThreeMonths),
    setUpDay,
  );
  await policies.setPolicyType(id, study.id, settings(3), setUpDay);
  await policies.setPolicyType(
    id,
    sickness.id,
    {
      ...notCounting,
      approval: false,
      backdating: "unlimited",
    },
    setUpDay,
  );
  const nl = await policies.addPolicy({
    country: "NL",
    region: null,
    accountId: null,
  });
  if (!nl.ok) throw new Error("The Netherlands was refused");
  netherlands = nl.value.id;
  await policies.setPolicyType(
    netherlands,
    annual.id,
    settings(2, {
      tiers: [{ cap: null, expiryMonths: null }],
      deficitCarries: true,
      protectedBy: [],
    }),
    setUpDay,
  );
  const japan = await policies.addPolicy({
    country: "JP",
    region: null,
    accountId: null,
  });
  if (!japan.ok) throw new Error("Japan was refused");
  await policies.setLeaveYear(japan.value.id, { day: 1, month: 4 });

  // Luka asked for 22 days of Annual leave and 1 of Time off in lieu,
  // undecided; Oliver for 3 days of Time off in lieu, 1 over; Sanne for 3
  // of Annual leave, 1 over the Netherlands' 2.
  await asks(luka, annual.id, "2026-06-01", "2026-06-30");
  await asks(luka, lieu.id, "2026-07-01");
  await asks(oliver, lieu.id, "2026-07-01", "2026-07-03");
  await asks(sanne, annual.id, "2026-07-01", "2026-07-03");

  // Carry-overs went live on 1 December 2026.
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  made = await makeCarryOvers(db, fixedOn);
});

describe("Making the missing Carry-overs", () => {
  it("fixes the Leave year that ended for each Type that counts, by the rule and Allowance of the Effective Policy that day", async () => {
    const luka2026 = await carryOversOf(luka.id);

    // 25 less 22 days asked for leaves 3, under the cap of 5.
    expect(luka2026.get(annual.id)).toEqual({
      id: ulid,
      workerId: luka.id,
      typeId: annual.id,
      yearFirstDay: "2026-01-01",
      yearLastDay: "2026-12-31",
      anchor: "2027-01-01",
      rule: fiveForThreeMonths,
      allowance: 25,
      leftOver: 3,
      days: 3,
    });
    // Sickness doesn't count, so has none.
    expect([...luka2026.keys()].sort()).toEqual(
      [annual.id, lieu.id, study.id].sort(),
    );
  });

  it("counts Requested Leave as used", async () => {
    // 2 less the 1 day asked for, undecided.
    expect((await carryOversOf(luka.id)).get(lieu.id)).toMatchObject({
      leftOver: 1,
      days: 1,
    });
  });

  it("carries the lesser of what was left and the cap", async () => {
    // Hannah took nothing: 25 left, 5 carried.
    expect((await carryOversOf(hannah.id)).get(annual.id)).toMatchObject({
      leftOver: 25,
      days: 5,
    });
  });

  it("makes one even when nothing carries, without a cap", async () => {
    expect((await carryOversOf(hannah.id)).get(study.id)).toMatchObject({
      rule: noCarryOver,
      allowance: 3,
      leftOver: 3,
      days: 0,
    });
  });

  it("writes a deficit off where the Policy doesn't carry one", async () => {
    const carryOver = (await carryOversOf(oliver.id)).get(lieu.id)!;

    expect(carryOver).toMatchObject({ leftOver: -1, days: 0 });
    expect(await storedDeficit(carryOver.id)).toEqual({ deficit: "0.0" });
  });

  it("carries a deficit in full where the Policy carries one, in its own column", async () => {
    const carryOver = (await carryOversOf(sanne.id)).get(annual.id)!;

    expect(carryOver).toMatchObject({
      rule: {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: true,
        protectedBy: [],
      },
      allowance: 2,
      leftOver: -1,
      days: -1,
    });
    expect(await storedDeficit(carryOver.id)).toEqual({ deficit: "-1.0" });
  });

  it("pro-rates the cap for a part-year Worker by the share of the year employed", async () => {
    // From 13 April: 263 of 365 days of 25 is 18.5, and of the cap of 5
    // is 3.6, rounded up to 4 carrying (ADR 0088).
    expect((await carryOversOf(moussa.id)).get(annual.id)).toMatchObject({
      allowance: 25,
      leftOver: 18.5,
      days: 4,
    });
  });

  it("makes none for a Worker not employed on the anchor day", async () => {
    expect(await readCarryOvers(db, [jose.id])).toEqual([]);
  });

  it("makes none for a Leave year that ended before go-live", async () => {
    // Kenji's Leave year last ended on 31 March 2026.
    expect(await readCarryOvers(db, [kenji.id])).toEqual([]);
  });

  it("adds a Change by System for each one it makes", async () => {
    const carryOver = (await carryOversOf(luka.id)).get(annual.id)!;
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: carryOver.id,
    });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          workerId: luka.id,
          typeId: annual.id,
          yearFirstDay: "2026-01-01",
          yearLastDay: "2026-12-31",
          anchor: "2027-01-01",
          cap: 5,
          expiryMonths: 3,
          deficitCarries: false,
          allowance: 25,
          leftOver: 3,
          days: 3,
        },
      }),
    ]);
    const { rows } = await sql<{ count: string }>`
      select count(*) from history where record_kind = 'carry-over'
    `.execute(db);
    expect(Number(rows[0]!.count)).toBe(made);
  });

  it("changes nothing run again, even when the Policy has", async () => {
    const before = await readCarryOvers(db, [luka.id, hannah.id]);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      annual.id,
      settings(30, noCarryOver),
      setUpDay,
    );

    expect(await makeCarryOvers(db, fixedOn)).toBe(0);
    expect(await makeCarryOvers(db, "2027-02-01")).toBe(0);
    expect(await readCarryOvers(db, [luka.id, hannah.id])).toEqual(before);
    const { rows } = await sql<{ count: string }>`
      select count(*) from history where record_kind = 'carry-over'
    `.execute(db);
    expect(Number(rows[0]!.count)).toBe(made);
    await policies.setPolicyType(
      id,
      annual.id,
      settings(25, fiveForThreeMonths),
      setUpDay,
    );
  });
});

describe("A Leave year with a Carry-over", () => {
  it("reads its stored Allowance, and the next counts its days carried, whatever the Policy says now", async () => {
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      annual.id,
      settings(30, fiveForThreeMonths),
      setUpDay,
    );
    const carryOvers = await readCarryOvers(db, [luka.id]);
    const balances = (year: number) =>
      balancesOf({
        leaveYear: yearFrom({ day: 1, month: 1 }, year),
        types: [
          {
            type: { id: annual.id, name: "Annual leave", family: "leave" },
            settings: settings(30, fiveForThreeMonths),
          },
        ],
        startDate: luka.startDate,
        days: [],
        today: fixedOn,
        carryOvers,
      })[0]!.entitlement;

    expect(balances(2026)).toMatchObject({ allowance: 25, days: 25 });
    expect(balances(2027)).toMatchObject({ allowance: 30, days: 33 });
    // A year that ended without one reads today's Policy.
    expect(balances(2025)).toMatchObject({ allowance: 30, days: 30 });
    await policies.setPolicyType(
      id,
      annual.id,
      settings(25, fiveForThreeMonths),
      setUpDay,
    );
  });

  it("refuses a new Adjustment", async () => {
    const adjust = (leaveYear: "this" | "next", today = fixedOn) =>
      entitlements.addAdjustment(
        {
          workerId: sanne.id,
          typeId: annual.id,
          days: 1,
          reason: "Worked a Holiday",
          leaveYear,
        },
        today,
      );

    expect(await adjust("this", "2026-12-31")).toEqual({
      ok: false,
      failure: "yearClosed",
    });
    // The Netherlands' Leave year moves to 1 April, so the one 5 January
    // 2027 falls in is cut down to start the day after the one that ended.
    await policies.setLeaveYear(netherlands, { day: 1, month: 4 });
    expect(await adjust("this")).toMatchObject({
      ok: true,
      value: { leaveYearStart: "2027-01-01" },
    });
    expect(await adjust("next")).toMatchObject({
      ok: true,
      value: { leaveYearStart: "2027-04-01" },
    });
    await policies.setLeaveYear(netherlands, { day: 1, month: 1 });
  });
});

describe("The carry_overs table", () => {
  /** A row as the job writes one, for Hannah's Sickness, changed by `row`. */
  const insert = (row: Record<string, unknown>) =>
    owner
      .insertInto("carryOvers")
      .values({
        id: "01KH00000000000000000000C0",
        workerId: hannah.id,
        typeId: sickness.id,
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        anchor: "2026-01-01",
        deficitCarries: false,
        allowance: 25,
        leftOver: 3,
        deficit: 0,
        ...row,
      })
      .execute();

  /** Its Tier part as the job writes one, changed by `row`, in `trx`. */
  const withTierPart = (row: Record<string, unknown>) =>
    owner.transaction().execute(async (trx) => {
      await trx
        .insertInto("carryOvers")
        .values({
          id: "01KH00000000000000000000C7",
          workerId: hannah.id,
          typeId: sickness.id,
          yearFirstDay: "2023-01-01",
          yearLastDay: "2023-12-31",
          anchor: "2024-01-01",
          deficitCarries: false,
          allowance: 25,
          leftOver: 3,
          deficit: 0,
        })
        .execute();
      await trx
        .insertInto("carryOverTierParts")
        .values({
          carryOverId: "01KH00000000000000000000C7",
          tier: 1,
          cap: "5",
          expiryMonths: 3,
          useBy: "2024-03-31",
          days: "3",
          ...row,
        })
        .execute();
      // Undone, whatever it held.
      throw new Error("Written");
    });

  it("keeps the rule whole, in its Tier part", async () => {
    await expect(withTierPart({ cap: null, days: "0" })).rejects.toThrow(
      /carry_over_tier_parts_expiry_check/,
    );
    await expect(withTierPart({ expiryMonths: 61 })).rejects.toThrow(
      /carry_over_tier_parts_expiry_months_check/,
    );
    await expect(withTierPart({ cap: "0.25", days: "0.25" })).rejects.toThrow(
      /carry_over_tier_parts_cap_check/,
    );
    await expect(withTierPart({})).rejects.toThrow("Written");
    await expect(insert({ anchor: "2026-01-02" })).rejects.toThrow(
      /carry_overs_year_check/,
    );
  });

  it("keeps the days carried within their Tier's cap, and a deficit all that was left where one carries", async () => {
    await expect(withTierPart({ days: "5.5" })).rejects.toThrow(
      /carry_over_tier_parts_within_cap_check/,
    );
    await expect(insert({ leftOver: -2, deficit: -2 })).rejects.toThrow(
      /carry_overs_deficit_carries_check/,
    );
    await expect(
      insert({ leftOver: -2, deficit: -1, deficitCarries: true }),
    ).rejects.toThrow(/carry_overs_deficit_carries_check/);
    await expect(insert({ leftOver: 2.25 })).rejects.toThrow(
      /carry_overs_left_over_check/,
    );
  });

  it("carries nothing at all, whatever was left, for a Worker no longer employed on the anchor day", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000C9",
        yearFirstDay: "2024-01-01",
        yearLastDay: "2024-12-31",
        anchor: "2025-01-01",
      }),
    ).resolves.toBeDefined();
  });

  it("holds one per Worker, Type and anchor", async () => {
    await insert({});

    await expect(insert({ id: "01KH00000000000000000000C1" })).rejects.toThrow(
      /carry_overs_worker_type_anchor_key/,
    );
  });

  it("goes live on one day, held in one row", async () => {
    await expect(
      sql`insert into carry_over_go_live (go_live) values ('2027-01-01')`.execute(
        owner,
      ),
    ).rejects.toThrow(/carry_over_go_live_one_row/);
  });
});
