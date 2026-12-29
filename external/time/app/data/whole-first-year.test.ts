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
} = await leaveYearPolicies({ startDate: "2026-05-04", allowance: 25 });

describe("a Policy that gives joiners the whole first Leave year", () => {
  it("gives someone joining Sweden's in May all 25 days, and a share once it's off", async () => {
    const typeId = await typeNamed("Swedish annual leave");
    const sweden = await policyAt("SE");
    await set(sweden, typeId, annual({ wholeFirstYear: true }));
    const { id } = await received("SE");

    expect(await entitled(id, typeId)).toMatchObject({
      days: 25,
      wholeFrom: "2026-05-04",
    });

    await set(sweden, typeId, annual());
    // 4 May to 31 December is 242 days: 25 × 242/365 = 16.6.
    expect((await entitled(id, typeId))?.days).toBe(17);
  });

  it("does so in calendar days too, a Leaving date still cutting it", async () => {
    const typeId = await typeNamed("Norwegian annual leave");
    await set(
      await policyAt("NO"),
      typeId,
      annual({ unit: "calendarDays", allowance: 30, wholeFirstYear: true }),
    );

    const joiner = await received("NO");
    const leaver = await received("NO", { leavingDate: "2026-09-30" });
    expect((await entitled(joiner.id, typeId))?.days).toBe(30);
    // 1 January to 30 September is 273 days: 30 × 273/365 = 22.4.
    expect((await entitled(leaver.id, typeId))?.days).toBe(23);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeFirstYear: true }));
    const denmark = await policyAt("DK");
    const { id } = await received("DK");

    await set(denmark, typeId, annual({ allowance: 28 }));
    expect((await entitled(id, typeId))?.days).toBe(28);

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, wholeFirstYear: false }),
    );
    // 28 × 242/365 = 18.6.
    expect((await entitled(id, typeId))?.days).toBe(19);

    await set(denmark, typeId, annual({ allowance: 28, accrual: "monthly" }));
    const monthly = await entitled(id, typeId);
    expect(monthly?.days).toBe(19);
    expect(monthly?.wholeFrom).toBeUndefined();
  });

  it("is refused where the layers above earn it monthly", async () => {
    const typeId = await typeNamed("Monthly annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const finland = await policyAt("FI");

    expect(
      await policies.setPolicyType(
        finland,
        typeId,
        annual({ wholeFirstYear: true }),
        today,
      ),
    ).toEqual({ ok: false, failure: "wholeFirstYearMonthly" });
    await set(
      finland,
      typeId,
      annual({ wholeFirstYear: true, accrual: "upfront" }),
    );
    expect(
      await policies.setPolicyType(
        finland,
        typeId,
        annual({ wholeFirstYear: true, accrual: "monthly" }),
        today,
      ),
    ).toEqual({ ok: false, failure: "wholeFirstYearMonthly" });
  });

  it("means nothing once the layer above makes it monthly", async () => {
    const typeId = await typeNamed("Later monthly leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual());
    const latvia = await policyAt("LV");
    await set(latvia, typeId, annual({ wholeFirstYear: true }));
    const { id } = await received("LV");
    expect((await entitled(id, typeId))?.days).toBe(25);

    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    expect((await entitled(id, typeId))?.days).toBe(17);

    const stepped = {
      wholeFirstYear: true,
      steps: { countFrom: "reachedIn", list: [{ months: 60, allowance: 28 }] },
    } as const;
    await set(latvia, typeId, annual(stepped));
    await set(byDefault, typeId, annual());
    expect((await entitled(id, typeId))?.days).toBe(25);
  });

  it("passes through a layer that earns it monthly, as pro-rating does", async () => {
    const typeId = await typeNamed("Passed-on leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeFirstYear: true }));
    await set(await policyAt("EE"), typeId, annual({ accrual: "monthly" }));
    const { rows } = await sql<{ id: string }>`
      select id from account_copies limit 1
    `.execute(owner);
    const accountId = rows[0]!.id;
    const added = await policies.addPolicy({
      country: "EE",
      region: null,
      accountId,
    });
    if (!added.ok) throw new Error("The Account Policy was refused");
    await set(added.value.id, typeId, annual({ accrual: "upfront" }));

    const other = await received("EE");
    const theirs = await received("EE", { accountId });
    expect((await entitled(other.id, typeId))?.days).toBe(17);
    expect((await entitled(theirs.id, typeId))?.days).toBe(25);
  });
});

describe("a Carry-over of a Leave year given whole", () => {
  it("keeps the year whole, its History saying so, whatever its Policy becomes and when the Start date is corrected", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const whole = await typeNamed("Whole-year leave");
    const shared = await typeNamed("Shared-year leave");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 20, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    await set(iceland, whole, annual({ ...carries, wholeFirstYear: true }));
    await set(iceland, shared, annual(carries));
    const joiner = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(joiner.id, whole))!;
    expect(made).toMatchObject({
      wholeFirstYear: true,
      allowance: 25,
      leftOver: 25,
      days: 20,
    });
    // 25 × 242/365 = 16.6, and 20 × 242/365 = 13.3.
    const cut = (await closingOf(joiner.id, shared))!;
    expect(cut).toMatchObject({ leftOver: 17, days: 13.5 });
    expect(cut).not.toHaveProperty("wholeFirstYear");
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ wholeFirstYear: true });

    await set(iceland, whole, annual(carries));
    await set(iceland, shared, annual({ ...carries, wholeFirstYear: true }));
    const later = "2027-01-10";
    expect((await entitled(joiner.id, whole, 2026, later))?.days).toBe(25);
    expect((await entitled(joiner.id, shared, 2026, later))?.days).toBe(17);

    await received("IS", { startDate: "2026-07-01" }, joiner);
    expect(await closingOf(joiner.id, whole)).toMatchObject({
      leftOver: 25,
      days: 20,
    });
    // 1 July to 31 December is 184 days: 25 × 184/365 = 12.6.
    expect(await closingOf(joiner.id, shared)).toMatchObject({ leftOver: 13 });
  });
});
