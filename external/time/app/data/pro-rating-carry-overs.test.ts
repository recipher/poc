// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { workingPatternsOf } from "./held-patterns.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// A Carry-over's cap is pro-rated by the ratio Working patterns gave the
// ended Leave year's Allowance (ADR 0069), worked out when it's made and
// whenever it's fixed again; it stores the rule's cap whole.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
const today = "2026-06-15";

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;

/** 20 days a Leave year, up to 5 carrying over. */
const capped = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 20,
    carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
  },
} as const satisfies TypeSettings;

/** The Worker's Balance of `typeId` in the Leave year `year`, as My time off reads it. */
async function balanceOf(workerId: string, typeId: string, year: number) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year: String(year), path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === year && balance.type.id === typeId,
  );
}

describe("a Carry-over cap pro-rated by Working pattern", () => {
  it("is pro-rated by the ratio the ended year gave its Allowance, and fixed again when the pattern changes", async () => {
    const netherlands = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    const carried = await policies.addType({
      name: "Carried leave",
      family: "leave",
    });
    if (!netherlands.ok || !carried.ok) throw new Error("Refused");
    await policies.setPolicyType(
      netherlands.value.id,
      carried.value.id,
      capped,
      setUpDay,
    );
    const sanne = worker("Sanne Visser");
    // Mon to Wed at 8h, all of 2026.
    const added = await patterns.addPattern(
      {
        workerId: sanne.id,
        from: "2025-12-29",
        weeks: 1,
        minutes: [480, 480, 480, 0, 0, 0, 0],
      },
      today,
    );
    expect(added.ok).toBe(true);
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );

    await makeCarryOvers(db, "2027-01-01");

    // 20 × 3/5 = 12 left, the cap 5 × 3/5 = 3.
    const made = (await readCarryOvers(db, [sanne.id])).find(
      ({ typeId }) => typeId === carried.value.id,
    );
    expect(made).toMatchObject({ allowance: 20, leftOver: 12, days: 3 });
    expect(
      (await balanceOf(sanne.id, carried.value.id, 2026))?.entitlement.days,
    ).toEqual(12);

    // Made full-time all along: 20 left, the whole cap of 5.
    const [held] = await workingPatternsOf(db, sanne.id);
    const edited = await patterns.editPattern(
      {
        id: held!.id,
        workerId: sanne.id,
        from: held!.from,
        weeks: 1,
        minutes: [480, 480, 480, 480, 480, 0, 0],
      },
      "2027-01-02",
    );
    expect(edited.ok).toBe(true);
    expect(
      (await readCarryOvers(db, [sanne.id])).find(
        ({ typeId }) => typeId === carried.value.id,
      ),
    ).toMatchObject({ allowance: 20, leftOver: 20, days: 5 });
  });
});
