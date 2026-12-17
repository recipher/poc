// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { makeCarryOvers, readCarryOvers } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Carry-over Tiers (ADR 0088), as the expand stores them: a Type's rule as
// one Tier and a Carry-over's days carried as one Tier part, the old
// columns written beside them for the server a deploy behind. Sione's
// Leave year runs from 1 January under the Default Policy: 25 days of
// Annual leave, of which 5 carry for 3 months. Carry-overs out of 2026 are
// made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());

// In Tonga, which Time holds no Holidays for: Monday to Friday.
const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;

let annual: { id: string };
let defaultPolicy: string;

const annualSettings = {
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
} satisfies TypeSettings;

/** Records Annual leave for Sione, failing the case if refused. */
async function records(firstDay: string, lastDay: string) {
  const added = await approver.addTimeOff(
    {
      workerId: sione.id,
      typeId: annual.id,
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

/** Sione's Carry-over of Annual leave out of 2026. */
const carryOver = async () =>
  (await readCarryOvers(db, [sione.id])).find(
    ({ typeId }) => typeId === annual.id,
  )!;

/** Sione's Carry-over's Tier parts, as they're stored. */
const tierParts = (carryOverId: string) =>
  owner
    .selectFrom("carryOverTierParts")
    .select(["tier", "cap", "expiryMonths", "useBy", "days", "remindedAt"])
    .where("carryOverId", "=", carryOverId)
    .orderBy("tier")
    .execute();

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  await policies.setPolicyType(defaultPolicy, annual.id, annualSettings);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  // 18 days of Annual leave, leaving 7.
  await records("2026-06-01", "2026-06-24");
  await makeCarryOvers(db, "2027-01-05");
});

describe("A Type's carry-over rule", () => {
  it("is stored as one Tier, and in the old columns beside it", async () => {
    const where = { policyId: defaultPolicy, typeId: annual.id };

    expect(
      await owner
        .selectFrom("policyTypeTiers")
        .select(["tier", "cap", "capMinutes", "expiryMonths"])
        .where("policyId", "=", where.policyId)
        .where("typeId", "=", where.typeId)
        .execute(),
    ).toEqual([{ tier: 1, cap: "5.0", capMinutes: null, expiryMonths: 3 }]);
    expect(
      await owner
        .selectFrom("policyTypes")
        .select(["carryOverCap", "carryOverExpiryMonths", "carryOverDeficit"])
        .where("policyId", "=", where.policyId)
        .where("typeId", "=", where.typeId)
        .executeTakeFirst(),
    ).toEqual({
      carryOverCap: "5.0",
      carryOverExpiryMonths: 3,
      carryOverDeficit: false,
    });
  });

  it("is read from its Tiers", async () => {
    await sql`update policy_type_tiers set cap = 4, expiry_months = 18 where type_id = ${annual.id}`.execute(
      owner,
    );
    try {
      expect((await policies.defaultPolicy()).entries[annual.id]).toMatchObject(
        {
          counting: { carryOver: { tiers: [{ cap: 4, expiryMonths: 18 }] } },
        },
      );
    } finally {
      await sql`update policy_type_tiers set cap = 5, expiry_months = 3 where type_id = ${annual.id}`.execute(
        owner,
      );
    }
  });
});

describe("A Carry-over's days carried", () => {
  it("are stored as one Tier part with its use-by date, and in the old columns beside it", async () => {
    const { id } = await carryOver();

    expect(await tierParts(id)).toEqual([
      {
        tier: 1,
        cap: "5.0",
        expiryMonths: 3,
        useBy: "2027-03-31",
        days: "5.0",
        remindedAt: null,
      },
    ]);
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["cap", "expiryMonths", "leftOver", "days"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ cap: "5.0", expiryMonths: 3, leftOver: "7.0", days: "5.0" });
  });

  it("are read with their rule from their Tier part", async () => {
    const { id } = await carryOver();
    await sql`update carry_over_tier_parts set cap = 6, expiry_months = 2, use_by = '2027-02-28' where carry_over_id = ${id}`.execute(
      owner,
    );
    try {
      expect(await carryOver()).toMatchObject({
        rule: { tiers: [{ cap: 6, expiryMonths: 2 }] },
        days: 5,
      });
    } finally {
      await sql`update carry_over_tier_parts set cap = 5, expiry_months = 3, use_by = '2027-03-31' where carry_over_id = ${id}`.execute(
        owner,
      );
    }
  });

  it("are fixed again in their Tier part and the old columns both", async () => {
    // 2 more days in the closed year, leaving 5, all carried.
    await records("2026-07-01", "2026-07-02");
    const { id, days } = await carryOver();

    expect(days).toBe(5);
    await records("2026-07-06", "2026-07-07");

    expect(await carryOver()).toMatchObject({ leftOver: 3, days: 3 });
    expect(await tierParts(id)).toMatchObject([{ tier: 1, days: "3.0" }]);
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["days"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ days: "3.0" });
  });

  it("are reminded once, by their Tier part's mark, written in the old column too", async () => {
    const { id } = await carryOver();
    await sql`update carry_over_tier_parts set reminded_at = now() where carry_over_id = ${id}`.execute(
      owner,
    );

    // Everyone else's are reminded; Sione's, marked, isn't.
    await remindCarryOvers(db, "2027-03-10");
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["remindedAt"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ remindedAt: null });

    await sql`update carry_over_tier_parts set reminded_at = null where carry_over_id = ${id}`.execute(
      owner,
    );

    expect(await remindCarryOvers(db, "2027-03-10")).toBe(1);
    expect(await tierParts(id)).toMatchObject([
      { tier: 1, remindedAt: expect.any(Date) },
    ]);
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["remindedAt"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ remindedAt: expect.any(Date) });
  });
});
