// @vitest-environment node
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import {
  type CarryOverRule,
  noCarryOver,
  type PerLeaveYear,
  unlimited,
} from "../lib/policies.ts";
import { leaveYearPolicies, today } from "../test/leave-year-policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";

// Leave earned in one Leave year and taken in the next (ADR 0125), as a
// Policy sets it and a Carry-over stores it.

const {
  db,
  owner,
  policies,
  received,
  annual,
  typeNamed,
  policyAt,
  set,
  entitled,
  closingOf,
} = await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });

const lasting = (expiryMonths: number | null): CarryOverRule => ({
  ...noCarryOver,
  tiers: [{ cap: unlimited, expiryMonths }],
});
const monthly = {
  accrual: "monthly",
  carryOver: lasting(12),
} satisfies Partial<PerLeaveYear>;
const nextYear = {
  ...monthly,
  canBeTaken: "nextYear",
} satisfies Partial<PerLeaveYear>;

const refused = async (...asked: Parameters<typeof set>) =>
  policies.setPolicyType(...asked, today);
const tooSmall = (...names: unknown[]) => ({
  ok: false,
  failure: "carryOverTooSmall",
  policies: names,
});

describe("a Policy whose earned leave can be taken only from the next Leave year", () => {
  it("keeps it out of the Entitlement of the year it's earned, and changes nothing without it", async () => {
    const typeId = await typeNamed("Belgian annual leave");
    const belgium = await policyAt("BE");
    const { id } = await received("BE");
    await set(belgium, typeId, annual(monthly));
    const before = await entitled(id, typeId);
    expect(before?.days).toBe(20);
    expect(before).not.toHaveProperty("forNextYear");

    await set(belgium, typeId, annual(nextYear));
    expect(await entitled(id, typeId)).toMatchObject({
      days: 0,
      forNextYear: { days: 20, usableFrom: "2027-01-01" },
    });

    // Upfront, the choice is kept and means nothing.
    await set(belgium, typeId, annual({ ...nextYear, accrual: "upfront" }));
    expect((await entitled(id, typeId))?.days).toBe(20);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual(nextYear));
    const denmark = await policyAt("DK");
    const { id } = await received("DK");

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, carryOver: lasting(null) }),
    );
    expect((await entitled(id, typeId))?.forNextYear?.days).toBe(28);

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, canBeTaken: "asEarned" }),
    );
    expect((await entitled(id, typeId))?.days).toBe(28);
  });

  it("is refused without a Carry-over of everything for 12 months or for good", async () => {
    const typeId = await typeNamed("Swedish annual leave");
    const sweden = await policyAt("SE");
    for (const carryOver of [
      noCarryOver,
      lasting(11),
      { ...noCarryOver, tiers: [{ cap: 20, expiryMonths: 12 }] },
    ] satisfies CarryOverRule[]) {
      expect(
        await refused(sweden, typeId, annual({ ...nextYear, carryOver })),
      ).toEqual(tooSmall());
    }
    await set(
      sweden,
      typeId,
      annual({ ...nextYear, carryOver: lasting(null) }),
    );
    await set(sweden, typeId, annual(nextYear));
    // Nor may the Carry-over it needs then go.
    expect(
      await refused(
        sweden,
        typeId,
        annual({ ...nextYear, carryOver: noCarryOver }),
      ),
    ).toEqual(tooSmall());
  });

  it("goes by the settings in force together: a lower Policy's, and a higher one's others inherit from", async () => {
    const typeId = await typeNamed("Shared annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    const finland = await policyAt("FI");
    await set(byDefault, typeId, annual(monthly));
    // Finland leaves Accrual and when it can be taken to the Default.
    await set(finland, typeId, annual({ carryOver: noCarryOver }));

    const above = await refused(byDefault, typeId, annual(nextYear));
    expect(above).toEqual(tooSmall(expect.stringContaining("Finland")));
    expect((await policies.defaultPolicy()).entries[typeId]).not.toHaveProperty(
      "counting.canBeTaken",
    );

    await set(finland, typeId, annual({ carryOver: lasting(12) }));
    await set(byDefault, typeId, annual(nextYear));
    // And the lower one can't then lose it.
    expect(
      await refused(finland, typeId, annual({ carryOver: noCarryOver })),
    ).toEqual(tooSmall());
  });
});

describe("a Carry-over of a Leave year whose leave is taken in the next", () => {
  it("passes all that's left on, stores the choice, and is fixed again by it whatever the Policy says now", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const next = await typeNamed("Next-year leave");
    const same = await typeNamed("Same-year leave");
    const iceland = await policyAt("IS");
    await set(iceland, next, annual(nextYear));
    await set(iceland, same, annual(monthly));
    const worker = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(worker.id, next))!;
    expect(made).toMatchObject({ takenNextYear: true, leftOver: 20, days: 20 });
    expect(await closingOf(worker.id, same)).not.toHaveProperty(
      "takenNextYear",
    );
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ takenNextYear: true });

    // Usable from the first day, while 2027's builds up for 2028.
    expect(await entitled(worker.id, next, 2027, "2027-01-01")).toMatchObject({
      days: 20,
      forNextYear: { days: 20, usableFrom: "2028-01-01" },
    });

    // Each the other way round, then a corrected Start date fixes them again:
    // 1 July to 31 December is 184 days, 20 × 184/365 = 10.1.
    await set(iceland, next, annual(monthly));
    await set(iceland, same, annual(nextYear));
    await received("IS", { startDate: "2026-07-01" }, worker);
    const again = await closingOf(worker.id, next);
    expect(again).toMatchObject({ takenNextYear: true, days: 10.5 });
    const other = await closingOf(worker.id, same);
    expect(other).toMatchObject({ days: 10.5 });
    expect(other).not.toHaveProperty("takenNextYear");
  });
});
