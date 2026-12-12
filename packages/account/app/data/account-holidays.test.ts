import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";
import { applyCountryYear } from "./holiday-country-years.server.ts";

// Writes get their own database, so they don't disturb other tests.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher();
const data = createAccountData(db, alice, publisher, fakeWriter());

// GB's 2026 as Holidays announces it: Boxing Day is taken on the 28th, and
// one Holiday is Scotland's alone.
await applyCountryYear(db, {
  country: "GB",
  year: 2026,
  version: 3,
  holidays: [
    { name: "New Year's Day", date: "2026-01-01", regions: [] },
    { name: "Saint Andrew's Day", date: "2026-11-30", regions: ["GB-SCT"] },
    { name: "Christmas Day", date: "2026-12-25", regions: [] },
    {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
      regions: [],
    },
  ],
});
// Held, with no Holidays at all.
await applyCountryYear(db, {
  country: "GB",
  year: 2027,
  version: 1,
  holidays: [],
});

let n = 0;
/** A new Account in GB, resolving to its id. */
async function added(fields: Partial<AccountInput> = {}) {
  n += 1;
  const result = await data.addAccount({
    name: `Novak Painting ${n}`,
    country: "GB",
    region: null,
    plan: "Team",
    status: "Active",
    ownerEmail: `mia${n}@novak.test`,
    customerSince: "2026-02-02",
    seats: 12,
    ...fields,
  });
  if (!result.ok) throw new Error("not added");
  return result.value.id;
}

/** The Events published since `from`, as `published.slice(from)`. */
const lastEvent = () => publisher.published.at(-1)!;

describe("an Account's Holidays", () => {
  it("lists its Country's whole-Country Holidays for the year, beside its Closures, by date", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });

    expect(await data.findAccountHolidays(id, 2026)).toEqual({
      country: "GB",
      year: 2026,
      held: true,
      years: [2026, 2027],
      days: [
        {
          kind: "holiday",
          name: "New Year's Day",
          date: "2026-01-01",
          observed: null,
          worked: false,
        },
        { kind: "closure", date: "2026-12-24", name: "Christmas Eve" },
        {
          kind: "holiday",
          name: "Christmas Day",
          date: "2026-12-25",
          observed: null,
          worked: false,
        },
        {
          kind: "holiday",
          name: "Boxing Day",
          date: "2026-12-26",
          observed: "2026-12-28",
          worked: false,
        },
      ],
    });
  });
});

describe("a change to an Account's Closures or Worked Holidays", () => {
  it("is a Change to the Account, announced carrying both lists, with those it changed before", async () => {
    const id = await added();
    await data.addWorkedHoliday(id, "2026-12-28");

    const result = await data.addClosure(id, {
      date: "2026-12-24",
      name: " Christmas Eve ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
        workedHolidays: [{ date: "2026-12-28" }],
      },
    });
    const { changes } = await data.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: { closures: [] },
      after: { closures: [{ date: "2026-12-24", name: "Christmas Eve" }] },
    });
    expect(changes[0]!.after).not.toHaveProperty("workedHolidays");
    expect(lastEvent()).toMatchObject({
      detailType: "Account changed",
      detail: {
        by: alice,
        account: {
          id,
          version: 3,
          members: [],
          closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
          workedHolidays: [{ date: "2026-12-28" }],
        },
        before: { closures: [] },
      },
    });
  });

  it("removes a Closure, and a Worked Holiday, each as a Change", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(id, "2026-12-28");

    expect(await data.removeClosure(id, "2026-12-24")).toEqual({
      ok: true,
      value: { closures: [], workedHolidays: [{ date: "2026-12-28" }] },
    });
    expect(lastEvent().detail).toMatchObject({
      before: { closures: [{ date: "2026-12-24", name: null }] },
    });
    expect(await data.removeWorkedHoliday(id, "2026-12-28")).toEqual({
      ok: true,
      value: { closures: [], workedHolidays: [] },
    });
    expect(lastEvent().detail).toMatchObject({
      account: { version: 5, closures: [], workedHolidays: [] },
      before: { workedHolidays: [{ date: "2026-12-28" }] },
    });
    const { changes } = await data.listChanges(id);
    expect(changes.map(({ before }) => before)).toEqual([
      { workedHolidays: [{ date: "2026-12-28" }] },
      { closures: [{ date: "2026-12-24", name: null }] },
      { workedHolidays: [] },
      { closures: [] },
      null,
    ]);
  });

  it("is carried by every Account Event after, as the write left them", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });

    await data.archiveAccount(id);

    expect(lastEvent()).toMatchObject({
      detailType: "Account archived",
      detail: {
        account: {
          closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
          workedHolidays: [],
        },
      },
    });
  });
});

describe("the rules for Closures and Worked Holidays", () => {
  it("refuses a second Closure, or Worked Holiday, on one date", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(id, "2026-12-28");

    expect(
      await data.addClosure(id, { date: "2026-12-24", name: "Again" }),
    ).toEqual({ ok: false, failure: "alreadyClosed" });
    expect(await data.addWorkedHoliday(id, "2026-12-28")).toEqual({
      ok: false,
      failure: "alreadyWorked",
    });
  });

  it("refuses a date that would be both a Closure and a Worked Holiday", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(id, "2026-12-28");

    expect(
      await data.addClosure(id, { date: "2026-12-28", name: null }),
    ).toEqual({ ok: false, failure: "worked" });
    expect(await data.addWorkedHoliday(id, "2026-12-24")).toEqual({
      ok: false,
      failure: "closed",
    });
  });

  it("accepts past dates, and a Worked Holiday with no Holiday on its date", async () => {
    const id = await added();

    expect(
      await data.addClosure(id, { date: "2019-05-06", name: null }),
    ).toMatchObject({ ok: true });
    expect(await data.addWorkedHoliday(id, "2026-03-03")).toMatchObject({
      ok: true,
    });
  });

  it("refuses to remove what isn't there, writing nothing", async () => {
    const id = await added();
    const before = publisher.published.length;

    expect(await data.removeClosure(id, "2026-12-24")).toEqual({
      ok: false,
      failure: "notClosed",
    });
    expect(await data.removeWorkedHoliday(id, "2026-12-28")).toEqual({
      ok: false,
      failure: "notWorked",
    });
    expect(publisher.published).toHaveLength(before);
  });

  it("refuses any change to an Archived Account, or one there isn't", async () => {
    const id = await added();
    await data.archiveAccount(id);

    expect(
      await data.addClosure(id, { date: "2026-12-24", name: null }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.addWorkedHoliday(id, "2026-12-28")).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(
      await data.addClosure("01KH00000000000000000000ZZ", {
        date: "2026-12-24",
        name: null,
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("an Account's Holidays tab", () => {
  it("marks a Holiday Worked by its Observed date, and shows a Worked Holiday with no Holiday by its date", async () => {
    const id = await added();
    await data.addWorkedHoliday(id, "2026-12-28");
    await data.addWorkedHoliday(id, "2026-12-26");
    await data.addWorkedHoliday(id, "2026-01-01");

    const holidays = await data.findAccountHolidays(id, 2026);

    expect(holidays?.days).toEqual([
      {
        kind: "holiday",
        name: "New Year's Day",
        date: "2026-01-01",
        observed: null,
        worked: true,
      },
      {
        kind: "holiday",
        name: "Christmas Day",
        date: "2026-12-25",
        observed: null,
        worked: false,
      },
      {
        kind: "holiday",
        name: "Boxing Day",
        date: "2026-12-26",
        observed: "2026-12-28",
        worked: true,
      },
      // Boxing Day is taken on the 28th, so its date is no Holiday.
      { kind: "workedHoliday", date: "2026-12-26" },
    ]);
  });

  it("matches a Worked Holiday to a Holiday of the year either side that's Observed in this one", async () => {
    // The US takes New Year's Day 2028, a Saturday, on the Friday before.
    await applyCountryYear(db, {
      country: "US",
      year: 2028,
      version: 1,
      holidays: [
        {
          name: "New Year's Day",
          date: "2028-01-01",
          observed: "2027-12-31",
          regions: [],
        },
      ],
    });
    const id = await added({ country: "US" });
    await data.addWorkedHoliday(id, "2027-12-31");

    expect((await data.findAccountHolidays(id, 2027))?.days).toEqual([]);
    expect((await data.findAccountHolidays(id, 2028))?.days).toEqual([
      {
        kind: "holiday",
        name: "New Year's Day",
        date: "2028-01-01",
        observed: "2027-12-31",
        worked: true,
      },
    ]);
  });

  it("says a Country-year the Copy doesn't hold isn't held, still listing the year's Closures, and offers the years it has any in", async () => {
    const id = await added();
    await data.addClosure(id, { date: "2031-01-02", name: "Shutdown" });

    expect(await data.findAccountHolidays(id, 2031)).toEqual({
      country: "GB",
      year: 2031,
      held: false,
      years: [2026, 2027, 2031],
      days: [{ kind: "closure", date: "2031-01-02", name: "Shutdown" }],
    });
    expect(await data.findAccountHolidays(id, 2027)).toMatchObject({
      held: true,
      days: [],
    });
  });

  it("is undefined for an Account there isn't", async () => {
    expect(
      await data.findAccountHolidays("01KH00000000000000000000ZZ", 2026),
    ).toBeUndefined();
  });
});
