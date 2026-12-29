import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import type { DayCount } from "../lib/day-counts";
import { type Counting, noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// The note that a Policy gives less than the layer above, of a Type both
// count in calendar days, by the same Day count and by others (ADR 0119).
// Each case takes its own Type and Country.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const exceptHolidays: DayCount = { days: "exceptHolidays" };

/**
 * The dialog `cell` opens in `country`'s Policy, which gives `own` where the
 * Default gives `above`.
 */
async function dialogOf(
  country: Country,
  name: string,
  { own, above }: { own: Counting; above: Counting },
  cell: RegExp,
) {
  const type = await policies.addType({ name, family: "leave" });
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!type.ok || !added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  for (const [policyId, counting] of [
    [id, above],
    [added.value.id, own],
  ] as const) {
    const set = await policies.setPolicyType(
      policyId,
      type.value.id,
      {
        approval: true,
        backdating: counting.per === "arrival" ? "unlimited" : "none",
        counting,
      },
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }
  renderAt(`/policies/${country}`, data, {
    email: alice.email,
    policies,
    entitlements,
  });
  const table = await screen.findByRole("table");
  // Its own column is the last.
  fireEvent.click(within(table).getAllByRole("button", { name: cell }).at(-1)!);
  return within(await screen.findByRole("dialog"));
}

const chooseDays = (form: ReturnType<typeof within>, name: RegExp) =>
  fireEvent.click(form.getByRole("radio", { name }));
const everyDay = /^Every day Weekends/;
const butHolidays = /^Every day except Holidays Weekends/;

describe("the note of a Policy that gives less, by which days each side counts", () => {
  it("compares a Rolling period's amounts only by the same Day count, as it's chosen", async () => {
    const rolling = (allowance: number, months: number): Counting => ({
      per: "rolling",
      unit: "calendarDays",
      allowance,
      length: { count: months, unit: "months" },
      runs: "backward",
      proRate: false,
    });
    const form = await dialogOf(
      "AO",
      "Rolling days",
      { own: rolling(28, 12), above: rolling(30, 6) },
      /^Rolling days: /,
    );
    const note = () => form.getByText(/^Less than/);
    expect(note()).toHaveTextContent(
      "28 calendar days, not 30 calendar days; in any 12 months, not 6 months",
    );

    chooseDays(form, butHolidays);
    expect(note()).toHaveTextContent(
      "Less than Default gives: in any 12 months, not 6 months.",
    );
    chooseDays(form, everyDay);
    expect(note()).toHaveTextContent("28 calendar days, not 30 calendar days");
  });

  it("compares an Occasion's amounts only by the same Day count, as it's chosen", async () => {
    const occasion = (allowance: number): Counting => ({
      per: "occasion",
      unit: "calendarDays",
      proRate: false,
      gives: { allowance, deadline: null, mostBlocks: null },
    });
    const form = await dialogOf(
      "BJ",
      "Occasion days",
      { own: occasion(28), above: occasion(30) },
      /^Occasion days: /,
    );
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "28 calendar days, not 30 calendar days",
    );

    chooseDays(form, butHolidays);
    expect(form.queryByText(/^Less than/)).toBeNull();
  });

  it("says an Arrival's Allowances can't be compared by another Day count, as it's chosen", async () => {
    const arrival = (allowance: number): Counting => ({
      per: "arrival",
      unit: "calendarDays",
      allowance,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    });
    const form = await dialogOf(
      "CG",
      "Arrival days",
      { own: arrival(28), above: arrival(30) },
      /^Arrival days: /,
    );
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "28 calendar days, not 30 calendar days",
    );

    chooseDays(form, butHolidays);
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "counts every day except Holidays, not every day, so the Allowances can’t be compared",
    );
  });

  it("compares Steps, and Cases, by the Day count each layer has", async () => {
    const stepped = (allowance: number, dayCount?: DayCount): Counting => ({
      per: "leaveYear",
      unit: "calendarDays",
      ...(dayCount && { dayCount }),
      allowance,
      steps: {
        countFrom: "reachedIn",
        list: [{ months: 12, allowance: allowance + 5 }],
      },
      carryOver: noCarryOver,
    });
    const byCase = (allowance: number, dayCount?: DayCount): Counting => ({
      per: "occasion",
      unit: "calendarDays",
      ...(dayCount && { dayCount }),
      proRate: false,
      gives: {
        cases: [
          { name: "Marriage", allowance, deadline: null, mostBlocks: null },
        ],
      },
    });
    const note = async (...asked: Parameters<typeof dialogOf>) => {
      const form = await dialogOf(...asked);
      const said = form.queryByText(/^Less than/)?.textContent;
      cleanup();
      return said;
    };

    expect(
      await note(
        "CV",
        "Same steps",
        { own: stepped(28), above: stepped(30) },
        /^Same steps’s Steps/,
      ),
    ).toMatch(/28 calendar days here and 30 calendar days there/);
    expect(
      await note(
        "CD",
        "Other steps",
        { own: stepped(28, exceptHolidays), above: stepped(30) },
        /^Other steps’s Steps/,
      ),
    ).toBeUndefined();
    expect(
      await note(
        "GA",
        "Same cases",
        { own: byCase(28), above: byCase(30) },
        /^Same cases’s Cases/,
      ),
    ).toMatch(/Marriage: 28 calendar days, not 30 calendar days/);
    expect(
      await note(
        "GM",
        "Other cases",
        { own: byCase(28, exceptHolidays), above: byCase(30) },
        /^Other cases’s Cases/,
      ),
    ).toBeUndefined();
  });
});
