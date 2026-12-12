// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Legal Entities and their Closures, so they get their own
// database. Each case adds its own Legal Entity.
const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** Adds a Legal Entity in GB, in `region` if given, returning its id. */
async function addLegalEntity(legalName: string, region: string | null = null) {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "GB",
    region,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return { party: "legalEntity", id: added.value.id } as const;
}

/** What the Legal Entity's Holidays tab lists for `year`, as one line each. */
async function daysOf(
  party: { party: "legalEntity"; id: string },
  year: number,
) {
  const found = await data.findPartyHolidays(party, year);
  if (!found) throw new Error("No Legal Entity");
  return found.days.map((day) =>
    day.kind === "holiday"
      ? `${day.date} ${day.name}${day.observed ? ` (observed ${day.observed})` : ""}`
      : `${day.date} Closure${day.name ? ` ${day.name}` : ""}`,
  );
}

/** The seeded GB 2026 Holidays the whole Country keeps. */
const wholeGb2026 = [
  "2026-01-01 New Year's Day",
  "2026-04-03 Good Friday",
  "2026-05-04 Early May Bank Holiday",
  "2026-05-25 Spring Bank Holiday",
  "2026-12-25 Christmas Day",
  "2026-12-26 Boxing Day (observed 2026-12-28)",
];

describe("findPartyHolidays", () => {
  it("lists a Legal Entity's Country's whole-Country Holidays for the year, in date order, with their Observed dates", async () => {
    const recipher = await addLegalEntity("Recipher Holidays Ltd");

    expect(await daysOf(recipher, 2026)).toEqual(wholeGb2026);
    expect(await data.findPartyHolidays(recipher, 2026)).toMatchObject({
      country: "GB",
      region: null,
      year: 2026,
      held: true,
    });
  });

  it("lists its Region's Holidays beside them, but no other Region's", async () => {
    const scotland = await addLegalEntity("Recipher Scotland Ltd", "GB-SCT");

    expect(await daysOf(scotland, 2026)).toEqual([
      "2026-01-01 New Year's Day",
      "2026-01-02 Second Day of the New Year",
      "2026-04-03 Good Friday",
      "2026-05-04 Early May Bank Holiday",
      "2026-05-25 Spring Bank Holiday",
      "2026-06-15 World Cup Bank Holiday",
      "2026-08-03 Summer Bank Holiday",
      "2026-11-30 Saint Andrew's Day",
      "2026-12-25 Christmas Day",
      "2026-12-26 Boxing Day (observed 2026-12-28)",
    ]);
  });

  it("says a Country-year the Copy doesn't hold isn't held, listing no Holidays", async () => {
    const recipher = await addLegalEntity("Recipher Unheld Ltd");

    expect(await data.findPartyHolidays(recipher, 2031)).toMatchObject({
      held: false,
      days: [],
    });
  });

  it("offers the years the Copy holds of its Country and those it has Closures in", async () => {
    const recipher = await addLegalEntity("Recipher Years Ltd");
    await data.addClosure(recipher, { date: "2020-12-24", name: null });

    const found = await data.findPartyHolidays(recipher, 2026);
    expect(found?.years).toEqual([2020, 2026, 2027, 2028]);
  });

  it("is undefined for an unknown or malformed id", async () => {
    for (const id of ["01KJ4M8Z2B3W5Q6R7T8V9XYZZZ", "nope"]) {
      expect(
        await data.findPartyHolidays({ party: "legalEntity", id }, 2026),
      ).toBeUndefined();
    }
  });
});

describe("addClosure", () => {
  it("lists a Closure, with or without a name, among the Holidays in date order", async () => {
    const recipher = await addLegalEntity("Recipher Closures Ltd");

    expect(
      await data.addClosure(recipher, {
        date: "2026-12-24",
        name: "Christmas Eve",
      }),
    ).toEqual({
      ok: true,
      value: { date: "2026-12-24", name: "Christmas Eve" },
    });
    await data.addClosure(recipher, { date: "2026-08-14", name: null });

    expect(await daysOf(recipher, 2026)).toEqual([
      "2026-01-01 New Year's Day",
      "2026-04-03 Good Friday",
      "2026-05-04 Early May Bank Holiday",
      "2026-05-25 Spring Bank Holiday",
      "2026-08-14 Closure",
      "2026-12-24 Closure Christmas Eve",
      "2026-12-25 Christmas Day",
      "2026-12-26 Boxing Day (observed 2026-12-28)",
    ]);
    // Another year's Holidays don't list it.
    expect(await daysOf(recipher, 2027)).not.toContain(
      "2026-12-24 Closure Christmas Eve",
    );
  });

  it("lists Closures in a year the Copy doesn't hold", async () => {
    const recipher = await addLegalEntity("Recipher Unheld Closures Ltd");

    await data.addClosure(recipher, { date: "2031-01-02", name: null });

    expect(await data.findPartyHolidays(recipher, 2031)).toMatchObject({
      held: false,
      days: [{ kind: "closure", date: "2031-01-02", name: null }],
    });
  });

  it("accepts a past date, and one that's already a Holiday", async () => {
    const recipher = await addLegalEntity("Recipher Past Ltd");

    for (const date of ["2019-03-01", "2026-12-25"]) {
      expect(await data.addClosure(recipher, { date, name: null })).toEqual({
        ok: true,
        value: { date, name: null },
      });
    }
  });

  it("refuses a second Closure on the same date, adding no Change", async () => {
    const recipher = await addLegalEntity("Recipher Twice Ltd");
    await data.addClosure(recipher, { date: "2026-12-24", name: "Eve" });

    expect(
      await data.addClosure(recipher, { date: "2026-12-24", name: "Again" }),
    ).toEqual({ ok: false, failure: "alreadyClosed" });
    expect(await daysOf(recipher, 2026)).toContain("2026-12-24 Closure Eve");
    expect(await closureChanges(recipher.id)).toHaveLength(1);
  });

  it("lets two Legal Entities close on the same date", async () => {
    const one = await addLegalEntity("Recipher One Ltd");
    const two = await addLegalEntity("Recipher Two Ltd");

    await data.addClosure(one, { date: "2026-12-24", name: null });
    expect(
      await data.addClosure(two, { date: "2026-12-24", name: null }),
    ).toMatchObject({ ok: true });
  });

  it("records an Edited Change of the Legal Entity, by the User, of the Closure added", async () => {
    const recipher = await addLegalEntity("Recipher History Ltd");

    await data.addClosure(recipher, {
      date: "2026-12-24",
      name: "Christmas Eve",
    });

    expect(await closureChanges(recipher.id)).toEqual([
      {
        kind: "edited",
        by: alice,
        before: { closure: null },
        after: { closure: { date: "2026-12-24", name: "Christmas Eve" } },
      },
    ]);
  });

  it("refuses an Archived Legal Entity, and an unknown one", async () => {
    const recipher = await addLegalEntity("Recipher Archived Ltd");
    await data.archiveLegalEntity(recipher.id);

    expect(
      await data.addClosure(recipher, { date: "2026-12-24", name: null }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(
      await data.addClosure(
        { party: "legalEntity", id: "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ" },
        { date: "2026-12-24", name: null },
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("removeClosure", () => {
  it("takes the Closure off the list, with an Edited Change of the Closure removed", async () => {
    const recipher = await addLegalEntity("Recipher Remove Ltd");
    await data.addClosure(recipher, { date: "2026-12-24", name: "Eve" });

    expect(await data.removeClosure(recipher, "2026-12-24")).toEqual({
      ok: true,
      value: { date: "2026-12-24", name: "Eve" },
    });

    expect(await daysOf(recipher, 2026)).toEqual(wholeGb2026);
    expect((await closureChanges(recipher.id))[0]).toEqual({
      kind: "edited",
      by: alice,
      before: { closure: { date: "2026-12-24", name: "Eve" } },
      after: { closure: null },
    });
  });

  it("refuses a date that isn't a Closure, adding no Change", async () => {
    const recipher = await addLegalEntity("Recipher Not Closed Ltd");

    expect(await data.removeClosure(recipher, "2026-12-24")).toEqual({
      ok: false,
      failure: "notClosed",
    });
    expect(await closureChanges(recipher.id)).toEqual([]);
  });

  it("refuses an Archived Legal Entity", async () => {
    const recipher = await addLegalEntity("Recipher Archived Remove Ltd");
    await data.addClosure(recipher, { date: "2026-12-24", name: null });
    await data.archiveLegalEntity(recipher.id);

    expect(await data.removeClosure(recipher, "2026-12-24")).toEqual({
      ok: false,
      failure: "archived",
    });
  });
});

/**
 * The Legal Entity's Changes to its Closures, newest first: who made each,
 * and of what.
 */
async function closureChanges(id: string) {
  const { changes } = await data.listChanges(id);
  return changes
    .filter(
      ({ record, before, after }) =>
        record === "legal-entity" &&
        ("closure" in after || "closure" in (before ?? {})),
    )
    .map(({ kind, by, before, after }) => ({ kind, by, before, after }));
}
