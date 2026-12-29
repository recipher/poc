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
} = await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });

const leaver = { leavingDate: "2026-06-30" };

describe("a Policy that gives leavers the whole last Leave year", () => {
  it("gives someone of some years leaving Sweden's on 30 June all 20 days, and a share once it's off", async () => {
    const typeId = await typeNamed("Swedish annual leave");
    const sweden = await policyAt("SE");
    await set(sweden, typeId, annual({ wholeLastYearFrom: "first" }));
    const { id } = await received("SE", leaver);

    expect(await entitled(id, typeId)).toMatchObject({
      days: 20,
      wholeTo: "2026-06-30",
    });

    await set(sweden, typeId, annual());
    // 1 January to 30 June is 181 days: 20 × 181/365 = 9.9.
    expect((await entitled(id, typeId))?.days).toBe(10);
  });

  it("gives a share to someone leaving before the Leave year it's given from", async () => {
    const typeId = await typeNamed("Portuguese annual leave");
    const portugal = await policyAt("PT");
    await set(portugal, typeId, annual({ wholeLastYearFrom: "second" }));
    const second = await received("PT", { ...leaver, startDate: "2025-11-03" });
    const first = await received("PT", {
      startDate: "2026-01-01",
      ...leaver,
      serviceDate: "2015-01-01",
    });

    expect((await entitled(second.id, typeId))?.days).toBe(20);
    expect((await entitled(first.id, typeId))?.days).toBe(10);
    await set(portugal, typeId, annual({ wholeLastYearFrom: "third" }));
    expect((await entitled(second.id, typeId))?.days).toBe(10);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeLastYearFrom: "third" }));
    const denmark = await policyAt("DK");
    const { id } = await received("DK", leaver);

    await set(denmark, typeId, annual({ allowance: 28 }));
    expect((await entitled(id, typeId))?.days).toBe(28);

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, wholeLastYearFrom: "off" }),
    );
    // 28 × 181/365 = 13.9.
    expect((await entitled(id, typeId))?.days).toBe(14);
  });

  it("is refused where it, or the layers above, earn it monthly, and means nothing once they do", async () => {
    const typeId = await typeNamed("Monthly annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const finland = await policyAt("FI");
    const given = annual({ wholeLastYearFrom: "first" });

    for (const settings of [
      given,
      annual({ wholeLastYearFrom: "first", accrual: "monthly" }),
    ]) {
      expect(
        await policies.setPolicyType(finland, typeId, settings, today),
      ).toEqual({ ok: false, failure: "wholeLastYearMonthly" });
    }
    await set(
      finland,
      typeId,
      annual({ wholeLastYearFrom: "off", accrual: "monthly" }),
    );

    await set(byDefault, typeId, annual());
    await set(finland, typeId, given);
    const { id } = await received("FI", leaver);
    expect((await entitled(id, typeId))?.days).toBe(20);
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const monthly = await entitled(id, typeId);
    expect(monthly?.days).toBe(10);
    expect(monthly?.wholeTo).toBeUndefined();
  });
});

describe("a Carry-over of a Leave year a Policy gave leavers whole", () => {
  it("keeps it, so a Leaving date entered late goes by the rule its closed year had", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const whole = await typeNamed("Whole-year leave");
    const shared = await typeNamed("Shared-year leave");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    const given = { ...carries, wholeLastYearFrom: "second" } as const;
    await set(iceland, whole, annual(given));
    await set(
      iceland,
      shared,
      annual({ ...carries, wholeLastYearFrom: "off" }),
    );
    const worker = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(worker.id, whole))!;
    expect(made).toMatchObject({ wholeLastYearFrom: "second", leftOver: 20 });
    expect(await closingOf(worker.id, shared)).not.toHaveProperty(
      "wholeLastYearFrom",
    );
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ wholeLastYearFrom: "second" });

    // Each the other way round, then the Leaving date is entered.
    await set(iceland, whole, annual(carries));
    await set(iceland, shared, annual(given));
    const left = await received("IS", leaver, worker);
    const later = "2027-01-10";
    expect(await entitled(worker.id, whole, 2026, later)).toMatchObject({
      days: 20,
      wholeTo: "2026-06-30",
    });
    expect((await entitled(worker.id, shared, 2026, later))?.days).toBe(10);
    // Nobody employed after the year carries anything.
    expect(await closingOf(worker.id, whole)).toMatchObject({
      leftOver: 20,
      days: 0,
    });
    expect(await closingOf(worker.id, shared)).toMatchObject({
      leftOver: 10,
      days: 0,
    });

    // Corrected to start in 2026, it's their first, cut at both ends:
    // 1 February to 30 June is 150 days, 20 × 150/365 = 8.2.
    await received("IS", { startDate: "2026-02-01" }, left);
    expect(await closingOf(worker.id, whole)).toMatchObject({ leftOver: 8.5 });
  });

  it("is fixed again when a corrected Start date, before the closed year, moves which Leave year it is", async () => {
    const typeId = await typeNamed("Third-year leave");
    await set(
      await policyAt("LV"),
      typeId,
      annual({ wholeLastYearFrom: "third" }),
    );
    const worker = await received("LV", { startDate: "2024-03-04" });
    await makeCarryOvers(db, "2027-01-01");
    const left = await received("LV", leaver, worker);
    expect(await closingOf(worker.id, typeId)).toMatchObject({ leftOver: 20 });

    // 2025 is then their first, and 2026 their second.
    await received("LV", { startDate: "2025-02-03" }, left);
    expect(await closingOf(worker.id, typeId)).toMatchObject({ leftOver: 10 });
  });
});
