// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Payroll providers and their Closures and Worked Holidays,
// so they get their own database. Each case adds its own Payroll provider.
// A Legal Entity's are tested in full in legal-entity-holidays.test.ts:
// these show a Payroll provider's days are its own, kept the same way.
const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** Adds an External Payroll provider in GB, in `region` if given. */
async function addPayrollProvider(name: string, region: string | null = null) {
  const added = await data.addPayrollProvider({
    name,
    kind: "external",
    country: "GB",
    region,
  });
  if (!added.ok) throw new Error(added.failure);
  return { party: "payrollProvider", id: added.value.id } as const;
}

/** What the Payroll provider's Holidays tab lists for `year`, one line each. */
async function daysOf(
  party: { party: "payrollProvider"; id: string },
  year: number,
) {
  const found = await data.findPartyHolidays(party, year);
  if (!found) throw new Error("No Payroll provider");
  return found.days.map((day) =>
    day.kind === "holiday"
      ? `${day.date} ${day.name}${day.worked ? " Worked" : ""}`
      : day.kind === "closure"
        ? `${day.date} Closure${day.name ? ` ${day.name}` : ""}`
        : `${day.date} Worked, no Holiday`,
  );
}

/**
 * The Payroll provider's Changes to its Closures and Worked Holidays,
 * newest first: who made each, and of what.
 */
async function dayChanges(id: string) {
  const { changes } = await data.listPayrollProviderChanges(id);
  return changes
    .filter(({ after, before }) =>
      ["closure", "workedHoliday"].some(
        (field) => field in after || field in (before ?? {}),
      ),
    )
    .map(({ kind, by, before, after }) => ({ kind, by, before, after }));
}

describe("a Payroll provider's Holidays", () => {
  it("lists its Country's and its Region's Holidays", async () => {
    const provider = await addPayrollProvider("Scots Payroll", "GB-SCT");

    expect(await daysOf(provider, 2026)).toEqual([
      "2026-01-01 New Year's Day",
      "2026-01-02 Second Day of the New Year",
      "2026-04-03 Good Friday",
      "2026-05-04 Early May Bank Holiday",
      "2026-05-25 Spring Bank Holiday",
      "2026-06-15 World Cup Bank Holiday",
      "2026-08-03 Summer Bank Holiday",
      "2026-11-30 Saint Andrew's Day",
      "2026-12-25 Christmas Day",
      "2026-12-26 Boxing Day",
    ]);
    expect(await data.findPartyHolidays(provider, 2026)).toMatchObject({
      country: "GB",
      region: "GB-SCT",
      held: true,
    });
  });

  it("adds and removes Closures, and removes and restores Holidays, each an Edited Change in its History", async () => {
    const provider = await addPayrollProvider("Closing Payroll");

    expect(
      await data.addClosure(provider, { date: "2026-12-24", name: "Eve" }),
    ).toEqual({ ok: true, value: { date: "2026-12-24", name: "Eve" } });
    expect(await data.addWorkedHoliday(provider, "2026-12-25")).toEqual({
      ok: true,
      value: "2026-12-25",
    });
    expect(await daysOf(provider, 2026)).toEqual(
      expect.arrayContaining([
        "2026-12-24 Closure Eve",
        "2026-12-25 Christmas Day Worked",
      ]),
    );

    expect(await data.removeClosure(provider, "2026-12-24")).toMatchObject({
      ok: true,
    });
    expect(
      await data.removeWorkedHoliday(provider, "2026-12-25"),
    ).toMatchObject({ ok: true });
    expect(await daysOf(provider, 2026)).toEqual(
      expect.arrayContaining(["2026-12-25 Christmas Day"]),
    );
    expect(await daysOf(provider, 2026)).not.toContain(
      "2026-12-24 Closure Eve",
    );

    expect(await dayChanges(provider.id)).toEqual([
      {
        kind: "edited",
        by: alice,
        before: { workedHoliday: "2026-12-25" },
        after: { workedHoliday: null },
      },
      {
        kind: "edited",
        by: alice,
        before: { closure: { date: "2026-12-24", name: "Eve" } },
        after: { closure: null },
      },
      {
        kind: "edited",
        by: alice,
        before: { workedHoliday: null },
        after: { workedHoliday: "2026-12-25" },
      },
      {
        kind: "edited",
        by: alice,
        before: { closure: null },
        after: { closure: { date: "2026-12-24", name: "Eve" } },
      },
    ]);
  });

  it("refuses a date that's both a Closure and a Worked Holiday", async () => {
    const provider = await addPayrollProvider("Both Payroll");
    await data.addClosure(provider, { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(provider, "2026-12-25");

    expect(await data.addWorkedHoliday(provider, "2026-12-24")).toEqual({
      ok: false,
      failure: "closed",
    });
    expect(
      await data.addClosure(provider, { date: "2026-12-25", name: null }),
    ).toEqual({ ok: false, failure: "worked" });
  });

  it("keeps its days apart from a Legal Entity's with the same id", async () => {
    const provider = await addPayrollProvider("Apart Payroll");
    await data.addClosure(provider, { date: "2026-12-24", name: null });

    expect(
      await data.findPartyHolidays(
        { party: "legalEntity", id: provider.id },
        2026,
      ),
    ).toBeUndefined();
    expect(
      await data.addClosure(
        { party: "legalEntity", id: provider.id },
        { date: "2026-12-24", name: null },
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("refuses an Archived Payroll provider, and an unknown one", async () => {
    const provider = await addPayrollProvider("Archived Payroll");
    await data.archivePayrollProvider(provider.id);

    expect(
      await data.addClosure(provider, { date: "2026-12-24", name: null }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.addWorkedHoliday(provider, "2026-12-25")).toEqual({
      ok: false,
      failure: "archived",
    });
    const unknown = {
      party: "payrollProvider",
      id: "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ",
    } as const;
    expect(await data.findPartyHolidays(unknown, 2026)).toBeUndefined();
    expect(
      await data.addClosure(unknown, { date: "2026-12-24", name: null }),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});
