import type { Country } from "@poc/ui/lib/countries";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import type { PoliciesData } from "../data/policies-data";
import { createTimeData } from "../data/workers.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import {
  choose,
  chosen,
  row,
  setHere,
  setupPage,
  type,
} from "../test/policy-setup";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Leaving a setting of a Policy being set up while something else is on its
// way: its Steps going, its Cases listed, a copy loading. Each case uses its
// own Country and Types, so none clashes with another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const perYear: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
};

/** Adds a Leave Type, offered in the Default 20 days a year if `inDefault`. */
async function aType(name: string, inDefault = true) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  if (inDefault) {
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, added.value.id, perYear, setUpDay);
  }
  return added.value;
}

async function setUp(country: Country, using: PoliciesData = policies) {
  renderAt(`/policies/set-up/${country}`, data, {
    email: alice.email,
    policies: using,
    entitlements,
  });
  return setupPage();
}

describe("leaving a setting", () => {
  it("shows a Type's Steps tab only while its form counts it per Leave year, set above or not", async () => {
    const counted = await aType("Leaving counted leave");
    const unset = await aType("Leaving unset leave", false);
    const page = await setUp("IE");
    const settings = await setHere(page, counted.name);
    const steps = () => page.queryByRole("button", { name: "Steps" });
    expect(steps()).toBeVisible();
    fireEvent.click(settings.getByRole("radio", { name: /^Doesn’t count/ }));
    expect(steps()).toBeNull();

    const other = await setHere(page, unset.name);
    fireEvent.click(other.getByRole("radio", { name: /^Per Leave year/ }));
    type(other, "Allowance", "9");
    await press(page, "Steps");
    await chosen(page, `${unset.name}’s Steps`);
    expect(row(page, unset.name).getByText(/^9 days a year/)).toBeVisible();
  });

  it("drops a Type's Steps, and goes back to its settings, once it's left as it is above", async () => {
    const leave = await aType("Leaving stepped leave");
    const page = await setUp("IE");
    await setHere(page, leave.name);
    await press(page, "Steps");
    const steps = await chosen(page, `${leave.name}’s Steps`);
    expect(page.getByRole("button", { name: "Review 1 change" })).toBeVisible();
    await press(steps, "Add a Step");
    await press(steps, /^As /);
    const settings = await chosen(page, leave.name);
    expect(settings.getByRole("button", { name: /^As / })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      page.getByRole("button", { name: "Review 0 changes" }),
    ).toBeVisible();
  });

  it("goes back past a Type by Case, keeping its Cases, once Back has listed them", async () => {
    const before = await aType("Leaving case A leave");
    const leave = await aType("Leaving case B leave");
    const page = await setUp("IL");
    const settings = await setHere(page, leave.name);
    fireEvent.click(settings.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(settings.getByRole("radio", { name: /^A list of Cases/ }));
    await press(page, "Back");
    await settings.findByRole("heading", { name: `${leave.name}’s Cases` });
    fireEvent.change(settings.getByLabelText("Case’s name"), {
      target: { value: "Marriage" },
    });
    type(settings, "Allowance", "5");
    await press(page, "Back");
    await chosen(page, before.name);
    expect(
      row(page, leave.name).getByText(/^Per Occasion, by Case, 1 Case/),
    ).toBeVisible();
  });

  it("waits for a copy to load, so it never replaces what's set after it", async () => {
    const source = await policies.addPolicy({
      country: "IQ",
      region: null,
      accountId: null,
    });
    if (!source.ok) throw new Error("Iraq was refused");
    await policies.setTimesheet(source.value.id, { state: "optional" });
    let load = () => {};
    const loading = new Promise<void>((resolve) => (load = resolve));
    const page = await setUp("IR", {
      ...policies,
      policyAt: async (layer) => {
        if (layer.country === "IQ") await loading;
        return policies.policyAt(layer);
      },
    });
    const start = await chosen(page, "Start from");
    fireEvent.click(start.getByRole("radio", { name: /^A copy/ }));
    await chooseOption(start, "Policy to copy", "Iraq");
    expect(await start.findByText("Loading…")).toBeVisible();
    for (const name of ["Next", /^Review/]) {
      expect(page.getByRole("button", { name })).toBeDisabled();
    }
    expect(row(page, "Holidays").getByRole("button")).toBeDisabled();
    load();
    await waitFor(() =>
      expect(page.getByRole("button", { name: "Next" })).toBeEnabled(),
    );
    expect(row(page, "Timesheet").getByText("Optional")).toBeVisible();
    await choose(page, "Holidays");
  });
});
