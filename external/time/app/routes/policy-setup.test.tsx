import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import type { PoliciesData } from "../data/policies-data";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import type { SchedulingRule } from "../lib/scheduling";
import { location, renderAt } from "../test/render";
import { press } from "../test/press";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Adding a Policy set up in one go, from Add a Policy's "Set it up…".
// Each case uses its own Countries and Types, so none clashes with
// another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

const perYear = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver: noCarryOver },
});

/** Adds a Leave Type offered in the Default as `settings`. */
async function offered(name: string, settings: TypeSettings = perYear(20)) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}

/** The open dialog. */
const dialog = async () => within(await screen.findByRole("dialog"));

/** Opens Add a Policy, picks `country` and maybe an Account, and Sets it up. */
async function setUp(
  country: string,
  account?: string,
  using: PoliciesData = policies,
) {
  renderAt("/policies", data, {
    email: alice.email,
    policies: using,
    entitlements,
  });
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("combobox", { name: "Country" }));
  fireEvent.click(await screen.findByRole("option", { name: country }));
  if (account) await chooseOption(form, "Account", account);
  fireEvent.click(form.getByRole("button", { name: "Set it up…" }));
  const wizard = await dialog();
  await wizard.findByRole("heading", { name: new RegExp(`Set up the`) });
  return wizard;
}

/** Goes on to the next step, once its button can be pressed. */
const next = (wizard: Awaited<ReturnType<typeof dialog>>) =>
  press(wizard, "Next");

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

/** The row of the setting named `name` in the step shown. */
const row = (wizard: Awaited<ReturnType<typeof dialog>>, name: string) =>
  within(wizard.getByRole("listitem", { name }));

describe("setting a Policy up in one go", () => {
  it("adds a Country Policy with a new Leave year and a Type's settings, each checked as it's changed", async () => {
    const leave = await offered("Wizard annual leave");
    const wizard = await setUp("Rwanda");

    await next(wizard);
    fireEvent.click(
      row(wizard, "Leave year starts").getByRole("button", { name: "Change" }),
    );
    const leaveYear = await editor("Leave year in Rwanda");
    fireEvent.change(leaveYear.getByRole("spinbutton", { name: "Day" }), {
      target: { value: "6" },
    });
    await chooseOption(leaveYear, "Month", "April");
    await done("Leave year in Rwanda");
    expect(
      await row(wizard, "Leave year starts").findByText("6 April"),
    ).toBeInTheDocument();

    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(`${leave.name} in Rwanda`);
    fireEvent.change(settings.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    await done(`${leave.name} in Rwanda`);
    expect(
      await row(wizard, leave.name).findByText(/^30 days a year/),
    ).toBeInTheDocument();
    // Changed, it may still be withdrawn instead.
    expect(
      row(wizard, leave.name).getByRole("button", { name: "Withdraw" }),
    ).toBeInTheDocument();

    await next(wizard);
    await next(wizard);
    const changes = within(wizard.getByRole("list", { name: "Changes" }));
    expect(changes.getAllByRole("listitem")).toHaveLength(2);
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/RW"));
    expect(
      await policies.policyAt({ country: "RW", region: null, accountId: null }),
    ).toMatchObject({
      leaveYear: { day: 6, month: 4 },
      entries: { [leave.id]: perYear(30) },
    });
  });

  it("lists a Type's Cases before it's added, and again when it's edited", async () => {
    const leave = await offered("Wizard family leave");
    const wizard = await setUp("Kenya");
    await next(wizard);
    await next(wizard);
    const own = `${leave.name} in Kenya`;
    const cases = `${leave.name}’s Cases in Kenya`;
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(own);
    fireEvent.click(settings.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(settings.getByRole("radio", { name: /^A list of Cases/ }));
    const listing = { name: "Next: list the Cases" };
    fireEvent.click(settings.getByRole("button", listing));
    let list = await editor(cases);
    fireEvent.change(list.getByLabelText("Case’s name"), {
      target: { value: "Marriage" },
    });
    fireEvent.change(list.getByLabelText("Allowance"), {
      target: { value: "5" },
    });
    await done(cases);
    expect(
      await row(wizard, leave.name).findByText(
        /^Per Occasion, by Case, 1 Case/,
      ),
    ).toBeInTheDocument();

    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Edit" }),
    );
    fireEvent.click((await editor(own)).getByRole("button", listing));
    list = await editor(cases);
    fireEvent.click(list.getByRole("button", { name: /^Marriage/ }));
    fireEvent.change(list.getByLabelText("Allowance"), {
      target: { value: "6" },
    });
    await done(cases);
    await next(wizard);
    await next(wizard);
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/KE"));
    expect(
      await policies.policyAt({ country: "KE", region: null, accountId: null }),
    ).toMatchObject({
      entries: {
        [leave.id]: {
          counting: {
            gives: { cases: [{ name: "Marriage", allowance: 6 }] },
          },
        },
      },
    });
  });

  it("marks how a Type's Cases differ from the layer above's as they're listed, and notes what's less", async () => {
    const aCase = (name: string, allowance: number) => ({
      name,
      allowance,
      deadline: null,
      mostBlocks: null,
    });
    const leave = await offered("Wizard listed leave", {
      approval: true,
      backdating: "none",
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { cases: [aCase("Marriage", 5), aCase("Moving home", 1)] },
      },
    });
    const wizard = await setUp("Uganda");
    await next(wizard);
    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    fireEvent.click(
      (await editor(`${leave.name} in Uganda`)).getByRole("button", {
        name: "Next: list the Cases",
      }),
    );
    const list = await editor(`${leave.name}’s Cases in Uganda`);
    expect(list.queryByText(/^Less than/)).toBeNull();

    fireEvent.click(list.getByRole("button", { name: /^Marriage/ }));
    fireEvent.change(list.getByLabelText("Allowance"), {
      target: { value: "4" },
    });

    expect(list.getByRole("button", { name: /^Marriage/ })).toHaveTextContent(
      "Default: 5 days",
    );
    expect(list.getByText(/^Less than/)).toHaveTextContent(
      "Less than Default gives: Marriage: 4 days, not 5 days. Allowed, but is it meant?",
    );
  });

  it("takes a Type's second Tier in the same dialog, refusing one that lasts no longer than the first", async () => {
    const leave = await offered("Wizard tiered leave");
    const wizard = await setUp("Netherlands");

    await next(wizard);
    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(`${leave.name} in the Netherlands`);
    fireEvent.click(
      settings.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      settings.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "20" } },
    );
    await chooseOption(settings, "Carried days last", "For 6 months");
    fireEvent.click(
      settings.getByRole("button", { name: "Add a second Tier" }),
    );
    fireEvent.change(
      settings.getByRole("spinbutton", {
        name: "Most days carried over in the second Tier",
      }),
      { target: { value: "5" } },
    );
    await chooseOption(settings, "Second Tier’s days last", "For 6 months");
    fireEvent.click(settings.getByRole("button", { name: "Done" }));
    expect(
      await settings.findByText(
        "Make the second Tier last longer than the first: its days are filled first",
      ),
    ).toBeVisible();
    await chooseOption(settings, "Second Tier’s days last", "For 60 months");
    await done(`${leave.name} in the Netherlands`);
    expect(
      await row(wizard, leave.name).findByText(
        /up to 20 days for 6 months, then up to 5 days for 60 months$/,
      ),
    ).toBeInTheDocument();

    await next(wizard);
    await next(wizard);
    await press(wizard, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/NL"));
    expect(
      (
        await policies.policyAt({
          country: "NL",
          region: null,
          accountId: null,
        })
      )?.entries[leave.id],
    ).toMatchObject({
      counting: {
        carryOver: {
          tiers: [
            { cap: 20, expiryMonths: 6 },
            { cap: 5, expiryMonths: 60 },
          ],
        },
      },
    });
  });

  it("shows a field the action refuses by its field, keeping the step open", async () => {
    const leave = await offered("Wizard refused allowance");
    const wizard = await setUp("Thailand");

    await next(wizard);
    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(`${leave.name} in Thailand`);
    fireEvent.change(settings.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "1000" },
    });
    fireEvent.click(settings.getByRole("button", { name: "Done" }));

    expect(
      await settings.findByRole("spinbutton", {
        name: "Allowance",
        description: /366/,
      }),
    ).toBeInvalid();
    // Its dialog stays open in front of the wizard.
    expect(
      screen.getByRole("dialog", { name: `${leave.name} in Thailand` }),
    ).toBeInTheDocument();
  });

  it("withdraws a Type in a Country Policy, and starts from a copy of what another Policy sets itself", async () => {
    const leave = await offered("Wizard withdrawn leave");
    const tunisia = await policies.addPolicy({
      country: "TN",
      region: null,
      accountId: null,
    });
    if (!tunisia.ok) throw new Error("Tunisia was refused");
    await policies.setLeaveYear(tunisia.value.id, { day: 1, month: 9 });
    const wizard = await setUp("Trinidad & Tobago");

    fireEvent.click(
      await wizard.findByRole("radio", {
        name: "A copy of what another Policy sets itself",
      }),
    );
    await chooseOption(wizard, "Policy to copy", "Tunisia");
    expect(
      await wizard.findByText(/^Copies 1 setting from Tunisia/),
    ).toBeInTheDocument();

    await next(wizard);
    expect(
      row(wizard, "Leave year starts").getByText("1 September"),
    ).toBeInTheDocument();
    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Withdraw" }),
    );
    expect(
      row(wizard, leave.name).getByText("Withdrawn here"),
    ).toBeInTheDocument();
    // Withdrawn, it may be set afresh, or handed back; not withdrawn again.
    expect(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    ).toBeInTheDocument();
    expect(
      row(wizard, leave.name).queryByRole("button", { name: "Withdraw" }),
    ).toBeNull();
    await next(wizard);
    await next(wizard);
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/TT"));
    expect(
      await policies.policyAt({ country: "TT", region: null, accountId: null }),
    ).toMatchObject({
      leaveYear: { day: 1, month: 9 },
      entries: { [leave.id]: "withdrawn" },
    });
  });

  it("keeps the Scheduling rules of a Type copied from another Policy, saying so on the Types step and the review", async () => {
    const leave = await offered("Wizard ruled leave");
    const gabon = await policies.addPolicy({
      country: "GA",
      region: null,
      accountId: null,
    });
    if (!gabon.ok) throw new Error("Gabon was refused");
    const rules: SchedulingRule[] = [
      { kind: "mostInOneBlock", length: { amount: 4, unit: "weeks" } },
      {
        kind: "total",
        id: "gabon-total",
        length: { amount: 4, unit: "weeks" },
      },
    ];
    const ruled: TypeSettings = {
      ...perYear(25),
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: noCarryOver,
        schedulingRules: rules,
      },
    };
    await policies.setPolicyType(gabon.value.id, leave.id, ruled, setUpDay);
    const wizard = await setUp("Ghana");

    fireEvent.click(
      await wizard.findByRole("radio", {
        name: "A copy of what another Policy sets itself",
      }),
    );
    await chooseOption(wizard, "Policy to copy", "Gabon");
    await wizard.findByText(/^Copies 1 setting from Gabon/);
    await next(wizard);
    await next(wizard);
    expect(
      row(wizard, leave.name).getByText(/, 2 Scheduling rules$/),
    ).toBeInTheDocument();
    await next(wizard);
    await next(wizard);
    const changes = within(wizard.getByRole("list", { name: "Changes" }));
    expect(
      within(changes.getByRole("listitem")).getByText(
        /^25 days a year, .*, 2 Scheduling rules$/,
      ),
    ).toBeInTheDocument();
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/GH"));
    expect(
      (
        await policies.policyAt({
          country: "GH",
          region: null,
          accountId: null,
        })
      )?.entries[leave.id],
    ).toMatchObject({ counting: { schedulingRules: rules } });
  });

  it("shows a Type's Steps on a line under it, with Change, and keeps them whichever of the two is changed", async () => {
    const stepped = perYear(25);
    const leave = await offered("Wizard stepped leave", {
      ...stepped,
      counting: {
        ...stepped.counting,
        steps: { countFrom: "next", list: [{ months: 12, allowance: 26 }] },
      } as TypeSettings["counting"],
    });
    const wizard = await setUp("Mongolia");
    await next(wizard);
    await next(wizard);
    const line = () =>
      within(
        row(wizard, leave.name).getByRole("group", {
          name: `${leave.name}’s Steps`,
        }),
      );
    expect(
      line().getByText("1 year · 26 days. Counts from the next Leave year"),
    ).toBeInTheDocument();

    fireEvent.click(line().getByRole("button", { name: /^Change/ }));
    const steps = await editor(`${leave.name}’s Steps in Mongolia`);
    expect(
      steps.getByText(/^Saving sets all of Wizard stepped leave’s settings/),
    ).toBeInTheDocument();
    fireEvent.click(steps.getByRole("button", { name: "Add a Step" }));
    fireEvent.change(
      steps.getByRole("spinbutton", { name: "Step 2, Allowance" }),
      { target: { value: "28" } },
    );
    await done(`${leave.name}’s Steps in Mongolia`);
    expect(
      await line().findByText(
        "1 year · 26 days; 2 years · 28 days. Counts from the next Leave year",
      ),
    ).toBeInTheDocument();
    // Part of the Type's settings, so handing it back hands both back.
    expect(
      row(wizard, leave.name).getByRole("button", { name: "Use Default" }),
    ).toBeInTheDocument();

    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Edit" }),
    );
    const settings = await editor(`${leave.name} in Mongolia`);
    fireEvent.change(
      settings.getByRole("spinbutton", {
        name: "Allowance before the first Step",
      }),
      { target: { value: "24" } },
    );
    await done(`${leave.name} in Mongolia`);
    await row(wizard, leave.name).findByText(/^24 days, then by Step/);
    await next(wizard);
    await next(wizard);
    expect(
      wizard.getByText(
        /^24 days, then 26 at 1 year, 28 at 2 years \(each counts from the next Leave year\)/,
      ),
    ).toBeInTheDocument();
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/MN"));
    expect(
      (
        await policies.policyAt({
          country: "MN",
          region: null,
          accountId: null,
        })
      )?.entries[leave.id],
    ).toMatchObject({
      counting: {
        allowance: 24,
        steps: {
          countFrom: "next",
          list: [
            { months: 12, allowance: 26 },
            { months: 24, allowance: 28 },
          ],
        },
      },
    });
  });

  it("keeps the Steps of a Type copied from another Policy", async () => {
    const leave = await offered("Wizard copied steps leave");
    const added = await policies.addPolicy({
      country: "BT",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("Bhutan was refused");
    const steps = {
      countFrom: "reachedIn",
      list: [{ months: 60, allowance: 30 }],
    };
    await policies.setPolicyType(
      added.value.id,
      leave.id,
      {
        ...perYear(25),
        counting: {
          ...perYear(25).counting,
          steps,
        } as TypeSettings["counting"],
      },
      setUpDay,
    );
    const wizard = await setUp("Nepal");
    fireEvent.click(
      await wizard.findByRole("radio", {
        name: "A copy of what another Policy sets itself",
      }),
    );
    await chooseOption(wizard, "Policy to copy", "Bhutan");
    await wizard.findByText(/^Copies 1 setting from Bhutan/);
    for (let step = 0; step < 4; step++) await next(wizard);
    await press(wizard, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/NP"));
    expect(
      (
        await policies.policyAt({
          country: "NP",
          region: null,
          accountId: null,
        })
      )?.entries[leave.id],
    ).toMatchObject({ counting: { steps } });
  });

  it("can't Withdraw in an Account Policy, saying why, and adds its Country's too", async () => {
    const leave = await offered("Wizard account leave");
    const wizard = await setUp("Zambia", "Acme Construction");

    await next(wizard);
    await next(wizard);
    expect(
      row(wizard, leave.name).getByRole("button", { name: "Withdraw" }),
    ).toHaveAccessibleDescription(
      "Only a Country’s or a Region’s Policy can withdraw a Type",
    );
    expect(
      row(wizard, leave.name).getByRole("button", { name: "Withdraw" }),
    ).toBeDisabled();
    await next(wizard);
    await next(wizard);
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe(`/policies/ZM/${acme}`));
    expect(
      await policies.policyAt({ country: "ZM", region: null, accountId: null }),
    ).toBeDefined();
  });

  it("says why the action refused the setup on the review, naming the part, and adds nothing", async () => {
    const leave = await offered("Wizard floated leave");
    const wizard = await setUp("Qatar");

    await next(wizard);
    fireEvent.click(
      row(wizard, "Holidays").getByRole("button", { name: "Change" }),
    );
    const holidays = await editor("Holidays in Qatar");
    fireEvent.click(holidays.getByRole("radio", { name: /^Floating/ }));
    await chooseOption(holidays, "Type", leave.name);
    await done("Holidays in Qatar");
    await row(wizard, "Holidays").findByText(`Floating into ${leave.name}`);
    await next(wizard);
    fireEvent.click(
      row(wizard, leave.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(`${leave.name} in Qatar`);
    fireEvent.click(settings.getByRole("radio", { name: /^Doesn’t count/ }));
    await done(`${leave.name} in Qatar`);
    await row(wizard, leave.name).findByText(/^Doesn’t count/);
    await next(wizard);
    await next(wizard);
    await press(wizard, "Add Policy");

    expect(await wizard.findByRole("alert")).toHaveTextContent(
      /^Holidays: That Type doesn’t count per Leave year in this Policy/,
    );
    expect(location()).not.toBe("/policies/QA");
    expect(
      await policies.policyAt({ country: "QA", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("can't set up a layer whose Policy sets something already: Add opens it", async () => {
    const inUse = await policies.addPolicy({
      country: "BJ",
      region: null,
      accountId: null,
    });
    if (!inUse.ok) throw new Error("The Policy was refused");
    await policies.setTimesheet(inUse.value.id, { state: "optional" });
    renderAt("/policies", data, { email: alice.email, policies, entitlements });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Policy" }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("combobox", { name: "Country" }));
    fireEvent.click(await screen.findByRole("option", { name: "Benin" }));

    expect(form.getByRole("button", { name: "Set it up…" })).toBeDisabled();
    expect(form.getByRole("button", { name: "Open" })).toBeEnabled();
  });
});

describe("the Leave year of a Policy being set up", () => {
  it("says how many Workers' it will move, each time its dialog opens", async () => {
    // Catalina Muñoz is the one Worker in Chile.
    const wizard = await setUp("Chile");
    await next(wizard);
    const change = () =>
      fireEvent.click(
        row(wizard, "Leave year starts").getByRole("button", {
          name: /^(Change|Edit)$/,
        }),
      );
    change();
    const leaveYear = await editor("Leave year in Chile");
    await chooseOption(leaveYear, "Month", "April");
    expect(await leaveYear.findByRole("note")).toHaveTextContent(
      /^This moves the Leave years of 1 Worker\. /,
    );
    await done("Leave year in Chile");

    change();
    expect(
      await (await editor("Leave year in Chile")).findByRole("note"),
    ).toHaveTextContent(/^This moves the Leave years of 1 Worker\. /);
  });

  it("says it in the review too, where it was copied from another Policy, and isn't added before", async () => {
    const source = await policies.addPolicy({
      country: "TV",
      region: null,
      accountId: null,
    });
    if (!source.ok) throw new Error("The Policy was refused");
    await policies.setLeaveYear(source.value.id, { day: 1, month: 4 });
    let counted = () => {};
    const counting = new Promise<void>((resolve) => (counted = resolve));
    const wizard = await setUp("Chile", undefined, {
      ...policies,
      leaveYearsMoving: async (...of) => {
        await counting;
        return policies.leaveYearsMoving(...of);
      },
    });
    fireEvent.click(
      await wizard.findByRole("radio", {
        name: "A copy of what another Policy sets itself",
      }),
    );
    await chooseOption(wizard, "Policy to copy", "Tuvalu");
    await wizard.findByText(/^Copies 1 setting from Tuvalu/);
    for (let step = 0; step < 4; step++) await next(wizard);

    expect(
      await wizard.findByText("Counting the Workers this moves…"),
    ).toBeVisible();
    const add = wizard.getByRole("button", { name: "Add Policy" });
    expect(add).toBeDisabled();
    counted();
    expect(await wizard.findByRole("note")).toHaveTextContent(
      /^This moves the Leave years of 1 Worker\. /,
    );
    expect(add).toBeEnabled();
  });

  it("is set by each Worker's Start date in the same dialog, with its preview, and added with it", async () => {
    await offered("Previewed leave", perYear(11));
    const wizard = await setUp("Bolivia");
    await next(wizard);
    fireEvent.click(
      row(wizard, "Leave year starts").getByRole("button", { name: "Change" }),
    );
    const leaveYear = await editor("Leave year in Bolivia");
    fireEvent.click(
      leaveYear.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    expect(
      within(
        leaveYear.getByRole("list", { name: "Their first Leave years" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(4);
    await done("Leave year in Bolivia");
    expect(
      await row(wizard, "Leave year starts").findByText(
        "On each Worker’s Start date",
      ),
    ).toBeVisible();

    for (let step = 1; step < 4; step++) await next(wizard);
    await press(wizard, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/BO"));
    expect(
      (
        await policies.policyAt({
          country: "BO",
          region: null,
          accountId: null,
        })
      )?.leaveYear,
    ).toEqual({
      from: "startDate",
      months: 0,
    });
  });

  it("notes a Waiting period that doesn't match its months after the Start date, on each step it's set on", async () => {
    const type = await offered("Setup unwaited leave");
    const wizard = await setUp("Ecuador");
    await next(wizard);
    const noted = () =>
      wizard
        .queryByRole("note", { name: "Waiting periods" })
        ?.textContent.includes(
          "Setup unwaited leave has no Waiting period, so a Worker has a share of it for their first 6 months",
        ) ?? false;
    expect(noted()).toBe(false);
    fireEvent.click(
      row(wizard, "Leave year starts").getByRole("button", { name: "Change" }),
    );
    const leaveYear = await editor("Leave year in Ecuador");
    fireEvent.click(
      leaveYear.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    await chooseOption(leaveYear, "Starts", "6 months after it");
    await done("Leave year in Ecuador");
    expect(noted()).toBe(true);

    await next(wizard);
    expect(noted()).toBe(true);
    fireEvent.click(
      row(wizard, type.name).getByRole("button", { name: "Change" }),
    );
    const settings = await editor(`${type.name} in Ecuador`);
    expect(
      settings.getByRole("note", { name: "Waiting periods" }),
    ).toHaveTextContent(/^Setup unwaited leave has no Waiting period/);
    await chooseOption(settings, "Waiting period", "In months");
    fireEvent.change(
      settings.getByRole("spinbutton", { name: "Waiting period length" }),
      { target: { value: "6" } },
    );
    await done(`${type.name} in Ecuador`);
    await waitFor(() => expect(noted()).toBe(false));
  });
});
