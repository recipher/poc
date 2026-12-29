import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, waitFor, within } from "@testing-library/react";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import {
  type DayUnit,
  noCarryOver,
  type PolicyEntry,
  type TypeSettings,
} from "../lib/policies";
import { location, renderAt } from "../test/render";
import {
  choose,
  chooseSteps,
  copyFrom,
  review,
  row,
  type Scope,
  setHere,
  setupPage,
  type,
} from "../test/policy-setup";
import { press } from "../test/press";
import { setUpDay } from "../test/set-up-day.ts";

// The unit of a Type's amounts in a Policy set up in one go from a copy of
// another that leaves its unit to the layers above it. Each case uses its
// own Countries and Types, so none clashes with another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

/** Counted per Leave year, in `unit`, or left to the layers above. */
const perYear = (allowance: number, unit?: DayUnit): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    ...(unit && { unit }),
    allowance,
    carryOver: noCarryOver,
  },
});

/** Adds a Leave Type offered in the Default as `settings`. */
async function offered(name: string, settings: TypeSettings) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}

/** Adds `country`'s Policy, saying `entry` of the Type with `typeId`. */
async function countryPolicy(
  country: Country,
  typeId: string,
  entry: PolicyEntry,
) {
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(`${country} was refused`);
  const { id } = added.value;
  const set =
    entry === "withdrawn"
      ? await policies.withdrawPolicyType(id, typeId, setUpDay)
      : await policies.setPolicyType(id, typeId, entry, setUpDay);
  if (!set.ok) throw new Error(`${country}'s Type was refused`);
  return id;
}

/** Opens the page that sets up `country`'s Policy, or Acme's in it. */
async function setUp(country: Country, account?: string) {
  renderAt(`/policies/set-up/${country}${account ? `/${account}` : ""}`, data, {
    email: alice.email,
    policies,
    entitlements,
  });
  return setupPage();
}

/** The Review's one change. */
const change = (page: Scope) =>
  within(
    within(page.getByRole("list", { name: "Changes" })).getByRole("listitem"),
  );

/** Adds a Step to those `form` has none of, or one, and gives its Allowance's name. */
function addAStep(form: Scope) {
  fireEvent.click(form.getByRole("button", { name: "Add a Step" }));
  const added = form.getAllByRole("button", { name: /^Remove Step/ }).length;
  return new RegExp(`^Step ${added}, Allowance(, hours)?$`);
}

/** What's stored of how the Type with `typeId` counts, at a layer. */
async function countingAt(
  country: Country,
  accountId: string | null,
  typeId: string,
) {
  const entry = (await policies.policyAt({ country, region: null, accountId }))
    ?.entries[typeId];
  return entry === undefined || entry === "withdrawn"
    ? undefined
    : entry.counting;
}

describe("the unit of a Type copied from another Policy", () => {
  it("is left to the layers above where they count in the same, hours, its amounts and Steps said in hours", async () => {
    const leave = await offered(
      "Copied matching leave",
      perYear(9600, "hours"),
    );
    const { counting, ...rest } = perYear(10200);
    await countryPolicy("BE", leave.id, {
      ...rest,
      counting: {
        ...counting,
        steps: { countFrom: "next", list: [{ months: 12, allowance: 10800 }] },
      } as TypeSettings["counting"],
    });
    const page = await setUp("PT");
    await copyFrom(page, "Belgium");
    expect(
      row(page, leave.name).getByText(/^170h, then by Step, /),
    ).toBeVisible();
    expect(page.queryByText(/^Counts in hours here/)).toBeNull();

    // Its Steps changed in their own form, its unit is still left to them.
    const steps = await chooseSteps(page, leave.name);
    expect(steps.queryByText(/^Counts in hours here/)).toBeNull();
    type(steps, "Step 1, years", "2");
    await review(page);
    expect(
      change(page).getByText(/^170h, then 180h at 2 years /),
    ).toBeVisible();
    expect(page.queryByText(/^Counts in hours here/)).toBeNull();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/PT"));
    const stored = await countingAt("PT", null, leave.id);
    expect(stored).toMatchObject({
      allowance: 10200,
      steps: { list: [{ months: 24, allowance: 10800 }] },
    });
    expect(stored?.unit ?? null).toBeNull();
  });

  it("is set to hours where the Country Policy above counts in days, saying so on it and in the review", async () => {
    const leave = await offered("Copied hours leave", perYear(9600, "hours"));
    await countryPolicy("LU", leave.id, perYear(10200));
    await countryPolicy("AT", leave.id, perYear(25, "days"));
    const page = await setUp("AT", acme);
    await copyFrom(page, "Luxembourg");
    const note =
      "Counts in hours here, as in Luxembourg; the Austria Policy counts in days";
    expect(row(page, leave.name).getByText(/^170h a year, /)).toBeVisible();
    expect((await choose(page, leave.name)).getByText(note)).toBeVisible();
    await review(page);
    expect(change(page).getByText(/^170h a year, /)).toBeVisible();
    expect(change(page).getByText(note)).toBeVisible();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe(`/policies/AT/${acme}`));
    expect(await countingAt("AT", acme, leave.id)).toMatchObject({
      unit: "hours",
      allowance: 10200,
    });
  });

  it("is set to days where the Country Policy above counts in hours", async () => {
    const leave = await offered("Copied days leave", perYear(20));
    await countryPolicy("ES", leave.id, perYear(25));
    await countryPolicy("CH", leave.id, perYear(10200, "hours"));
    const page = await setUp("CH", acme);
    await copyFrom(page, "Spain");
    expect(row(page, leave.name).getByText(/^25 days a year, /)).toBeVisible();
    expect(
      (await choose(page, leave.name)).getByText(
        "Counts in days here, as in Spain; the Switzerland Policy counts in hours",
      ),
    ).toBeVisible();
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe(`/policies/CH/${acme}`));
    expect(await countingAt("CH", acme, leave.id)).toMatchObject({
      unit: "days",
      allowance: 25,
    });
  });

  it("says nothing of the Policy above where that doesn't offer the Type", async () => {
    const leave = await offered(
      "Copied withdrawn leave",
      perYear(9600, "hours"),
    );
    await countryPolicy("CZ", leave.id, perYear(10200));
    await countryPolicy("PL", leave.id, "withdrawn");
    const page = await setUp("PL", acme);
    await copyFrom(page, "Czechia");
    expect(
      (await choose(page, leave.name)).getByText(
        "Counts in hours here, as in Czechia",
      ),
    ).toBeVisible();
    await review(page);
    expect(
      change(page).getByText("Counts in hours here, as in Czechia"),
    ).toBeVisible();
  });

  it("is no longer noted once it's edited, the Type is handed back, or the copy is dropped", async () => {
    const leave = await offered("Copied edited leave", perYear(9600, "hours"));
    await countryPolicy("SK", leave.id, perYear(10200));
    await countryPolicy("SI", leave.id, perYear(25, "days"));
    const page = await setUp("SI", acme);
    /** Whether it's said of the Type, chosen afresh. */
    const noted = async () => {
      const type = await choose(page, leave.name);
      return type.queryByText(/^Counts in hours here, as in Slovakia/) !== null;
    };
    /** Changes it in its form, and leaves for the Holidays. */
    const edit = async (change: (form: Scope) => void) => {
      change(await setHere(page, leave.name));
      await choose(page, "Holidays");
    };
    const inUnit = (unit: RegExp, allowance: string) => (form: Scope) => {
      fireEvent.click(form.getByRole("radio", { name: unit }));
      type(form, /^Allowance(, hours)?$/, allowance);
    };
    const copyAfresh = async () => {
      const start = await choose(page, "Start from");
      fireEvent.click(start.getByRole("radio", { name: /^Nothing/ }));
      await copyFrom(page, "Slovakia");
    };
    await copyFrom(page, "Slovakia");
    expect(await noted()).toBe(true);

    // Edited but for its unit, it's still as it was copied.
    await edit((form) =>
      fireEvent.click(
        form.getByRole("checkbox", { name: "Needs approval in advance" }),
      ),
    );
    expect(await noted()).toBe(true);
    // Not counting, it has no amounts to say it of.
    await edit((form) =>
      fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ })),
    );
    expect(await noted()).toBe(false);
    await copyAfresh();
    expect(await noted()).toBe(true);
    await edit(inUnit(/^Days/, "24"));
    expect(row(page, leave.name).getByText(/^24 days a year/)).toBeVisible();
    expect(await noted()).toBe(false);

    await copyAfresh();
    expect(await noted()).toBe(true);
    await press(page, "As Slovenia");
    expect(await noted()).toBe(false);
    // Set afresh in hours, it isn't the copy's.
    await edit(inUnit(/^Hours/, "160"));
    expect(row(page, leave.name).getByText(/^160h a year/)).toBeVisible();
    expect(await noted()).toBe(false);

    await copyAfresh();
    // Slovenia's Policy sets its own unit, so its copy needs none set. It's
    // the Policy above too, so its copy changes nothing.
    await copyFrom(page, "Slovenia");
    expect(
      await row(page, leave.name).findByText("Set here, the same"),
    ).toBeVisible();
    expect(await noted()).toBe(false);
  });

  it("is no longer noted once the Type is withdrawn, or nothing is copied", async () => {
    const leave = await offered("Copied dropped leave", perYear(20, "days"));
    await countryPolicy("HU", leave.id, perYear(10200, "hours"));
    const account = await policies.addPolicy({
      country: "HU",
      region: null,
      accountId: acme,
    });
    if (!account.ok) throw new Error("Acme in Hungary was refused");
    await policies.setPolicyType(
      account.value.id,
      leave.id,
      perYear(10800),
      setUpDay,
    );
    const page = await setUp("RO");
    const note =
      "Counts in hours here, as in Acme Construction in Hungary; the Default Policy counts in days";
    await copyFrom(page, "Acme Construction in Hungary");
    expect(row(page, leave.name).getByText(/^180h a year, /)).toBeVisible();
    const setting = await choose(page, leave.name);
    expect(setting.getByText(note)).toBeVisible();
    await press(setting, "Withdrawn");
    expect(setting.queryByText(note)).toBeNull();

    const startAfresh = async () =>
      fireEvent.click(
        (await choose(page, "Start from")).getByRole("radio", {
          name: /^Nothing/,
        }),
      );
    await startAfresh();
    await copyFrom(page, "Acme Construction in Hungary");
    expect((await review(page)).getByText(note)).toBeVisible();
    await startAfresh();
    expect((await choose(page, leave.name)).queryByText(note)).toBeNull();
  });

  it("stays as it was shown while the Policy above changes its own, which refuses the setup", async () => {
    const leave = await offered("Copied moved leave", perYear(9600, "hours"));
    await countryPolicy("BG", leave.id, perYear(300));
    const above = await countryPolicy("GR", leave.id, perYear(9600, "hours"));
    const page = await setUp("GR", acme);
    await copyFrom(page, "Bulgaria");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );

    // Checking a setting has the server read the Policy above again.
    fireEvent.click(
      (await setHere(page, "Timesheet")).getByRole("radio", {
        name: /^Optional/,
      }),
    );
    await choose(page, "Holidays");
    expect(row(page, "Timesheet").getByText("Optional")).toBeVisible();
    expect(row(page, leave.name).getByText(/^5h a year, /)).toBeVisible();
    await review(page);
    await press(page, "Add Policy");

    expect(await page.findByRole("alert")).toHaveTextContent(
      "Copied moved leave: the Policy above now counts it in days. Reload this page and set the Policy up again",
    );
    expect(
      await policies.policyAt({ country: "GR", region: null, accountId: acme }),
    ).toBeUndefined();
  });
});

describe("a Type changed as a Policy is set up once the Policy above counts it in another unit", () => {
  const changedAbove =
    "The Policy above has changed since you started: reload this page and set the Policy up again";

  it("is refused by its own form, rather than read its Steps' minutes as days", async () => {
    const leave = await offered("Moved own leave", perYear(9600, "hours"));
    const { counting, ...rest } = perYear(300);
    await countryPolicy("NO", leave.id, {
      ...rest,
      counting: {
        ...counting,
        steps: { countFrom: "next", list: [{ months: 12, allowance: 360 }] },
      } as TypeSettings["counting"],
    });
    const above = await countryPolicy("IS", leave.id, perYear(9600, "hours"));
    const page = await setUp("IS", acme);
    await copyFrom(page, "Norway");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );
    const form = await choose(page, leave.name);
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    type(form, "Allowance", "25");
    await press(page, "Next");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });

  it("is refused by its Steps' form, keeping the setup", async () => {
    const leave = await offered("Moved steps leave", perYear(9600, "hours"));
    await countryPolicy("MT", leave.id, perYear(10200));
    const above = await countryPolicy("LV", leave.id, perYear(9600, "hours"));
    const page = await setUp("LV", acme);
    await copyFrom(page, "Malta");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );
    const form = await chooseSteps(page, leave.name);
    type(form, addAStep(form), "26");
    await press(page, "Next");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });

  it("is refused where the setup says nothing of it yet", async () => {
    const leave = await offered("Moved unset leave", perYear(20, "days"));
    const above = await countryPolicy("LT", leave.id, perYear(25, "days"));
    const page = await setUp("LT", acme);
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(9600, "hours"),
      setUpDay,
    );
    const form = await chooseSteps(page, leave.name);
    type(form, addAStep(form), "26");
    await press(page, "Next");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });
});

describe("the unit of a Type set in its own form", () => {
  it("is hours under a layer that counts in hours", async () => {
    const leave = await offered("Set hours leave", perYear(9600, "hours"));
    const page = await setUp("HR");
    type(await setHere(page, leave.name), /^Allowance(, hours)?$/, "170");
    await choose(page, "Holidays");
    expect(row(page, leave.name).getByText(/^170h a year, /)).toBeVisible();
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/HR"));
    expect(await countingAt("HR", null, leave.id)).toMatchObject({
      unit: "hours",
      allowance: 10200,
    });
  });

  it("is left to the layers above where only its Steps are set and they say none", async () => {
    const leave = await offered("Set steps leave", perYear(20));
    const page = await setUp("EE");
    const steps = await chooseSteps(page, leave.name);
    type(steps, addAStep(steps), "22");
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/EE"));
    const stored = await countingAt("EE", null, leave.id);
    expect(stored).toMatchObject({
      allowance: 20,
      steps: { list: [{ months: 12, allowance: 22 }] },
    });
    expect(stored?.unit ?? null).toBeNull();
  });
});
