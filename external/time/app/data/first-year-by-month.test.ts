// @vitest-environment node
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { noCarryOver, type PerLeaveYear } from "../lib/policies.ts";
import { leaveYearPolicies, today } from "../test/leave-year-policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";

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
} = await leaveYearPolicies({ startDate: "2026-07-01", allowance: 22 });

const byMonth = {
  wholeFirstYear: false,
  firstYearByMonth: { amount: 2, most: 20 },
} satisfies Partial<PerLeaveYear>;

describe("a Policy that gives joiners an amount for each full month", () => {
  it("gives nobody it until it's chosen, and its History says when it was", async () => {
    const typeId = await typeNamed("Monthly amount leave");
    const portugal = await policyAt("PT");
    await set(portugal, typeId, annual());
    const { id } = await received("PT");
    // 1 July to 31 December is 184 days: 22 × 184/365 = 11.1.
    expect((await entitled(id, typeId))?.days).toBe(11.5);

    await set(portugal, typeId, annual(byMonth));
    expect((await entitled(id, typeId))?.days).toBe(12);
    const { changes } = await readHistory(db, {
      record: "policy",
      id: portugal,
    });
    expect(changes[0]!.after).toMatchObject({
      [typeId]: { firstYearByMonth: { amount: 2, most: 20 } },
    });
  });

  it("is left to the layer above with the rest of the choice, and never carried into another unit", async () => {
    const typeId = await typeNamed("Layered amount leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual(byMonth));
    const spain = await policyAt("ES");
    const { id } = await received("ES");

    await set(spain, typeId, annual({ allowance: 24 }));
    expect((await entitled(id, typeId))?.days).toBe(12);
    await set(spain, typeId, annual({ allowance: 24, wholeFirstYear: true }));
    expect((await entitled(id, typeId))?.days).toBe(24);
    await set(spain, typeId, annual({ allowance: 24, wholeFirstYear: false }));
    // 24 × 184/365 = 12.1.
    expect((await entitled(id, typeId))?.days).toBe(12.5);
    await set(spain, typeId, annual({ allowance: 24, accrual: "monthly" }));
    expect((await entitled(id, typeId))?.days).toBe(12.5);
    await set(
      spain,
      typeId,
      annual({ unit: "calendarDays", proRate: null, allowance: 30 }),
    );
    // 30 × 184/365 = 15.1.
    expect((await entitled(id, typeId))?.days).toBe(16);
  });

  it("is refused where the layers above earn it monthly", async () => {
    const typeId = await typeNamed("Monthly above leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    expect(
      await policies.setPolicyType(
        await policyAt("FI"),
        typeId,
        annual(byMonth),
        today,
      ),
    ).toEqual({ ok: false, failure: "firstYearByMonthMonthly" });
  });
});

describe("a Carry-over of a joiner's Leave year given by the month", () => {
  it("keeps the choice it closed with, whatever its Policy becomes and when the Start date is corrected", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const monthly = await typeNamed("Closed by the month");
    const shared = await typeNamed("Closed by the day");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 20, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    await set(iceland, monthly, annual({ ...carries, ...byMonth }));
    await set(iceland, shared, annual(carries));
    const joiner = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(joiner.id, monthly))!;
    // The cap is cut to 20 × 184/365 = 10.1, as a share's is.
    expect(made).toMatchObject({
      firstYearByMonth: { amount: 2, most: 20 },
      allowance: 22,
      leftOver: 12,
      days: 10.5,
    });
    const cut = (await closingOf(joiner.id, shared))!;
    expect(cut).toMatchObject({ leftOver: 11.5, days: 10.5 });
    expect(cut).not.toHaveProperty("firstYearByMonth");
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({
      firstYearByMonth: { amount: 2, most: 20 },
    });

    await set(iceland, monthly, annual(carries));
    await set(iceland, shared, annual({ ...carries, ...byMonth }));
    const later = "2027-01-10";
    expect((await entitled(joiner.id, monthly, 2026, later))?.days).toBe(12);
    expect((await entitled(joiner.id, shared, 2026, later))?.days).toBe(11.5);

    await received("IS", { startDate: "2026-04-01" }, joiner);
    expect(await closingOf(joiner.id, monthly)).toMatchObject({ leftOver: 18 });
    // 1 April to 31 December is 275 days: 22 × 275/365 = 16.6.
    expect(await closingOf(joiner.id, shared)).toMatchObject({ leftOver: 17 });
  });
});
