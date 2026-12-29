import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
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
import { press } from "../test/press";
import { chooseOption } from "../test/select";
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

/** The open dialog. */
const dialog = async () => within(await screen.findByRole("dialog"));
type Wizard = Awaited<ReturnType<typeof dialog>>;

/** Opens the wizard for `country`, and maybe Acme's Policy in it. */
async function setUp(country: string, account?: string) {
  renderAt("/policies", data, { email: alice.email, policies, entitlements });
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("combobox", { name: "Country" }));
  fireEvent.click(await screen.findByRole("option", { name: country }));
  if (account) await chooseOption(form, "Account", account);
  fireEvent.click(form.getByRole("button", { name: "Set it up…" }));
  const wizard = await dialog();
  await wizard.findByRole("heading", { name: /^Set up the/ });
  return wizard;
}

/** Starts from a copy of `source`, which sets one Type. */
async function copyFrom(wizard: Wizard, source: string) {
  fireEvent.click(
    await wizard.findByRole("radio", {
      name: "A copy of what another Policy sets itself",
    }),
  );
  await chooseOption(wizard, "Policy to copy", source);
  await wizard.findByText(new RegExp(`^Copies 1 setting from ${source}`));
}

/** Goes to the step named `name`, once its button can be pressed. */
async function goTo(wizard: Wizard, name: string) {
  const step = within(
    wizard.getByRole("navigation", { name: "Steps" }),
  ).getByRole("button", { name: new RegExp(`${name}$`) });
  await waitFor(() => expect(step).toBeEnabled());
  fireEvent.click(step);
}

/** The row of the Type named `name` in the Leave step. */
const row = (wizard: Wizard, name: string) =>
  within(wizard.getByRole("listitem", { name }));

/** The Review's one change. */
const change = (wizard: Wizard) =>
  within(
    within(wizard.getByRole("list", { name: "Changes" })).getByRole("listitem"),
  );

/** The dialog named `name`, open in front of the wizard. */
const editor = async (name: string) =>
  within(await screen.findByRole("dialog", { name }));

/** Presses Done in the dialog named `name`, and waits for it to close. */
async function done(name: string) {
  await press(await editor(name), "Done");
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name })).toBeNull(),
  );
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
    const wizard = await setUp("Portugal");
    await copyFrom(wizard, "Belgium");
    await goTo(wizard, "Leave");
    expect(
      row(wizard, leave.name).getByText(/^170h, then by Step, /),
    ).toBeVisible();
    expect(
      row(wizard, leave.name).getByText(
        "1 year · 180h. Counts from the next Leave year",
      ),
    ).toBeVisible();
    expect(wizard.queryByText(/^Counts in hours here/)).toBeNull();

    // Its Steps changed in their own dialog, its unit is still left to them.
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: /Steps$/ }),
    );
    const steps = `${leave.name}’s Steps in Portugal`;
    fireEvent.change(
      (await editor(steps)).getByRole("spinbutton", {
        name: "Step 1, years",
      }),
      { target: { value: "2" } },
    );
    await done(steps);
    await row(wizard, leave.name).findByText(/^2 years · 180h\./);

    await goTo(wizard, "Review");
    expect(
      change(wizard).getByText(/^170h, then 180h at 2 years /),
    ).toBeVisible();
    expect(wizard.queryByText(/^Counts in hours here/)).toBeNull();
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/PT"));
    const stored = await countingAt("PT", null, leave.id);
    expect(stored).toMatchObject({
      allowance: 10200,
      steps: { list: [{ months: 24, allowance: 10800 }] },
    });
    expect(stored?.unit ?? null).toBeNull();
  });

  it("is set to hours where the Country Policy above counts in days, saying so on its step and the review", async () => {
    const leave = await offered("Copied hours leave", perYear(9600, "hours"));
    await countryPolicy("LU", leave.id, perYear(10200));
    await countryPolicy("AT", leave.id, perYear(25, "days"));
    const wizard = await setUp("Austria", "Acme Construction");
    await copyFrom(wizard, "Luxembourg");
    const note =
      "Counts in hours here, as in Luxembourg; the Austria Policy counts in days";
    await goTo(wizard, "Leave");
    expect(row(wizard, leave.name).getByText(/^170h a year, /)).toBeVisible();
    expect(row(wizard, leave.name).getByText(note)).toBeVisible();
    await goTo(wizard, "Review");
    expect(change(wizard).getByText(/^170h a year, /)).toBeVisible();
    expect(change(wizard).getByText(note)).toBeVisible();
    await press(wizard, "Add Policy");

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
    const wizard = await setUp("Switzerland", "Acme Construction");
    await copyFrom(wizard, "Spain");
    await goTo(wizard, "Leave");
    expect(
      row(wizard, leave.name).getByText(/^25 days a year, /),
    ).toBeVisible();
    expect(
      row(wizard, leave.name).getByText(
        "Counts in days here, as in Spain; the Switzerland Policy counts in hours",
      ),
    ).toBeVisible();
    await goTo(wizard, "Review");
    await press(wizard, "Add Policy");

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
    const wizard = await setUp("Poland", "Acme Construction");
    await copyFrom(wizard, "Czechia");
    await goTo(wizard, "Leave");
    expect(
      row(wizard, leave.name).getByText("Counts in hours here, as in Czechia"),
    ).toBeVisible();
    await goTo(wizard, "Review");
    expect(
      change(wizard).getByText("Counts in hours here, as in Czechia"),
    ).toBeVisible();
  });

  it("is no longer noted once it's edited, the Type is handed back, or the copy is dropped", async () => {
    const leave = await offered("Copied edited leave", perYear(9600, "hours"));
    await countryPolicy("SK", leave.id, perYear(10200));
    await countryPolicy("SI", leave.id, perYear(25, "days"));
    const wizard = await setUp("Slovenia", "Acme Construction");
    const own = `${leave.name} in Acme Construction in Slovenia`;
    const noted = () =>
      wizard.queryByText(/^Counts in hours here, as in Slovakia/) !== null;
    const edit = async (change: (form: Wizard) => void) => {
      fireEvent.click(
        row(wizard, leave.name).getByRole("button", {
          name: /^(Change|Edit)$/,
        }),
      );
      change(await editor(own));
      await done(own);
    };
    const inUnit = (unit: RegExp, allowance: string) => (form: Wizard) => {
      fireEvent.click(form.getByRole("radio", { name: unit }));
      fireEvent.change(
        form.getByRole("spinbutton", { name: /^Allowance(, hours)?$/ }),
        {
          target: { value: allowance },
        },
      );
    };
    await copyFrom(wizard, "Slovakia");
    await goTo(wizard, "Leave");
    expect(noted()).toBe(true);

    // Edited but for its unit, it's still as it was copied.
    await edit((form) =>
      fireEvent.click(
        form.getByRole("checkbox", { name: "Needs approval in advance" }),
      ),
    );
    expect(noted()).toBe(true);
    // Not counting, it has no amounts to say it of.
    await edit((form) =>
      fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ })),
    );
    expect(noted()).toBe(false);
    await goTo(wizard, "Start");
    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));
    await copyFrom(wizard, "Slovakia");
    await goTo(wizard, "Leave");
    expect(noted()).toBe(true);
    await edit(inUnit(/^Days/, "24"));
    await row(wizard, leave.name).findByText(/^24 days a year/);
    expect(noted()).toBe(false);

    await goTo(wizard, "Start");
    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));
    await copyFrom(wizard, "Slovakia");
    await goTo(wizard, "Leave");
    expect(noted()).toBe(true);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Use Slovenia" }),
    );
    expect(noted()).toBe(false);
    // Set afresh in hours, it isn't the copy's.
    await edit(inUnit(/^Hours/, "160"));
    await row(wizard, leave.name).findByText(/^160h a year/);
    expect(noted()).toBe(false);

    await goTo(wizard, "Start");
    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));
    await copyFrom(wizard, "Slovakia");
    // Slovenia's Policy sets its own unit, so its copy needs none set.
    await chooseOption(wizard, "Policy to copy", "Slovenia");
    await wizard.findByText(/^Copies 1 setting from Slovenia/);
    await goTo(wizard, "Leave");
    expect(
      row(wizard, leave.name).getByText(/^25 days a year, /),
    ).toBeVisible();
    expect(noted()).toBe(false);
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
    const wizard = await setUp("Romania");
    const noted = () =>
      wizard.queryByText(
        "Counts in hours here, as in Acme Construction in Hungary; the Default Policy counts in days",
      ) !== null;
    await copyFrom(wizard, "Acme Construction in Hungary");
    await goTo(wizard, "Leave");
    expect(row(wizard, leave.name).getByText(/^180h a year, /)).toBeVisible();
    expect(noted()).toBe(true);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Withdraw" }),
    );
    expect(noted()).toBe(false);

    await goTo(wizard, "Start");
    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));
    await copyFrom(wizard, "Acme Construction in Hungary");
    await goTo(wizard, "Review");
    expect(noted()).toBe(true);
    await goTo(wizard, "Start");
    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));
    await goTo(wizard, "Leave");
    expect(noted()).toBe(false);
  });

  it("stays as it was shown while the Policy above changes its own, which refuses the setup", async () => {
    const leave = await offered("Copied moved leave", perYear(9600, "hours"));
    await countryPolicy("BG", leave.id, perYear(300));
    const above = await countryPolicy("GR", leave.id, perYear(9600, "hours"));
    const wizard = await setUp("Greece", "Acme Construction");
    await copyFrom(wizard, "Bulgaria");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );

    // Checking any dialog's fields loads the Policy above again.
    await goTo(wizard, "Base Policy");
    fireEvent.click(
      row(wizard, "Timesheet").getByRole("button", { name: "Change" }),
    );
    const timesheet = "Timesheet in Acme Construction in Greece";
    fireEvent.click(
      (await editor(timesheet)).getByRole("radio", { name: /^Optional/ }),
    );
    await done(timesheet);
    await row(wizard, "Timesheet").findByText("Optional");
    await goTo(wizard, "Leave");
    expect(row(wizard, leave.name).getByText(/^5h a year, /)).toBeVisible();
    await goTo(wizard, "Review");
    await press(wizard, "Add Policy");

    expect(await wizard.findByRole("alert")).toHaveTextContent(
      "Copied moved leave: the Policy above now counts it in days. Close this and set the Policy up again",
    );
    expect(
      await policies.policyAt({ country: "GR", region: null, accountId: acme }),
    ).toBeUndefined();
  });
});

describe("a Type changed in the wizard once the Policy above counts it in another unit", () => {
  const changedAbove =
    "The Policy above has changed since you started: close this setup and set the Policy up again";

  it("is refused by its own dialog, rather than read its Steps' minutes as days", async () => {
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
    const wizard = await setUp("Iceland", "Acme Construction");
    await copyFrom(wizard, "Norway");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );
    await goTo(wizard, "Leave");
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Edit" }),
    );
    const own = `${leave.name} in Acme Construction in Iceland`;
    const form = await editor(own);
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "25" },
    });
    await press(form, "Done");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });

  it("is refused by its Steps' dialog, keeping the setup", async () => {
    const leave = await offered("Moved steps leave", perYear(9600, "hours"));
    await countryPolicy("MT", leave.id, perYear(10200));
    const above = await countryPolicy("LV", leave.id, perYear(9600, "hours"));
    const wizard = await setUp("Latvia", "Acme Construction");
    await copyFrom(wizard, "Malta");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(25, "days"),
      setUpDay,
    );
    await goTo(wizard, "Leave");
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: /Steps$/ }),
    );
    const form = await editor(
      `${leave.name}’s Steps in Acme Construction in Latvia`,
    );
    await press(form, "Done");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });

  it("is refused where the setup says nothing of it yet", async () => {
    const leave = await offered("Moved unset leave", perYear(20, "days"));
    const above = await countryPolicy("LT", leave.id, perYear(25, "days"));
    const wizard = await setUp("Lithuania", "Acme Construction");
    await goTo(wizard, "Leave");
    await policies.setPolicyType(
      above,
      leave.id,
      perYear(9600, "hours"),
      setUpDay,
    );
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: /Steps$/ }),
    );
    const form = await editor(
      `${leave.name}’s Steps in Acme Construction in Lithuania`,
    );
    await press(form, "Done");
    expect(await form.findByText(changedAbove)).toBeVisible();
  });
});

describe("the unit of a Type set in the wizard's own dialogs", () => {
  it("is hours under a layer that counts in hours", async () => {
    const leave = await offered("Set hours leave", perYear(9600, "hours"));
    const wizard = await setUp("Croatia");
    await goTo(wizard, "Leave");
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const own = `${leave.name} in Croatia`;
    fireEvent.change(
      (await editor(own)).getByRole("spinbutton", {
        name: /^Allowance(, hours)?$/,
      }),
      { target: { value: "170" } },
    );
    await done(own);
    expect(
      await row(wizard, leave.name).findByText(/^170h a year, /),
    ).toBeVisible();
    await goTo(wizard, "Review");
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/HR"));
    expect(await countingAt("HR", null, leave.id)).toMatchObject({
      unit: "hours",
      allowance: 10200,
    });
  });

  it("is left to the layers above where only its Steps are set and they say none", async () => {
    const leave = await offered("Set steps leave", perYear(20));
    const wizard = await setUp("Estonia");
    await goTo(wizard, "Leave");
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: /Steps$/ }),
    );
    const own = `${leave.name}’s Steps in Estonia`;
    const steps = await editor(own);
    fireEvent.click(steps.getByRole("button", { name: "Add a Step" }));
    fireEvent.change(
      steps.getByRole("spinbutton", { name: "Step 1, Allowance" }),
      { target: { value: "22" } },
    );
    await done(own);
    await row(wizard, leave.name).findByText(/^1 year · 22 days\./);
    await goTo(wizard, "Review");
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/EE"));
    const stored = await countingAt("EE", null, leave.id);
    expect(stored).toMatchObject({
      allowance: 20,
      steps: { list: [{ months: 12, allowance: 22 }] },
    });
    expect(stored?.unit ?? null).toBeNull();
  });
});
