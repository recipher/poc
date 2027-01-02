import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
import { findToast } from "../test/toasts";
import { chooseOption } from "../test/select";
import {
  choose,
  chooseSteps,
  chosen,
  copyFrom,
  review,
  row,
  setHere,
  setupPage,
  type,
} from "../test/policy-setup";
import { setUpDay } from "../test/set-up-day.ts";

// Adding a Policy set up in one go, in its own page.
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

async function offered(name: string, settings: TypeSettings = perYear(20)) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function setUp(
  country: string,
  account?: string,
  using: PoliciesData = policies,
) {
  renderAt(`/policies/set-up/${country}${account ? `/${account}` : ""}`, data, {
    email: alice.email,
    policies: using,
    entitlements,
  });
  return setupPage();
}

const stored = (country: Country) =>
  policies.policyAt({ country, region: null, accountId: null });

describe("setting a Policy up in one go", () => {
  it("adds a Country Policy with a new Leave year and a Type's settings, each checked as it's left", async () => {
    const leave = await offered("Page annual leave");
    const page = await setUp("BW");
    const leaveYear = await setHere(page, "Leave year starts");
    type(leaveYear, "Day", "6");
    await chooseOption(leaveYear, "Month", "April");
    await press(page, "Next");
    await chosen(page, "Holidays");
    expect(row(page, "Leave year starts").getByText("6 April")).toBeVisible();

    const settings = await setHere(page, leave.name);
    type(settings, "Allowance", "30");
    const changes = within(
      (await review(page)).getByRole("list", { name: "Changes" }),
    );
    expect(changes.getAllByRole("listitem")).toHaveLength(2);
    expect(row(page, leave.name).getByText(/^30 days a year/)).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    await press(page, "Add Policy");

    // Added, it leaves without a warning.
    await waitFor(() => expect(location()).toBe("/policies/BW"));
    expect(await findToast("status")).toHaveTextContent(
      "Added Botswana’s Policy",
    );
    expect(await stored("BW")).toMatchObject({
      leaveYear: { day: 6, month: 4 },
      entries: { [leave.id]: perYear(30) },
    });
  });

  it("goes through every setting with Next, changing nothing, and back", async () => {
    const leave = await offered("Page passed leave");
    const page = await setUp("MW");
    const seen = [];
    for (let step = 0; page.queryByRole("button", { name: "Next" }); step++) {
      if (step > 60) throw new Error("Next never reaches the review");
      seen.push(page.getAllByRole("heading", { level: 3 }).at(-1)!.textContent);
      await press(page, "Next");
    }
    expect(seen.slice(0, 4)).toEqual([
      "Start from",
      "Leave year starts",
      "Holidays",
      "Timesheet",
    ]);
    expect(seen).toContain(leave.name);
    expect(new Set(seen).size).toBe(seen.length);
    expect(page.getByText("0 changes")).toBeVisible();
    // The glossary has no "Base Policy", so its group is named for what's in it.
    expect(
      page.getByRole("heading", { name: "Leave year, Holidays and Timesheet" }),
    ).toBeInTheDocument();
    expect(page.getByRole("button", { name: "Add Policy" })).toBeEnabled();

    await press(page, "Back");
    expect(
      page.getByRole("region", { name: seen.at(-1)! }),
    ).toBeInTheDocument();
    expect(page.getByText("Next: Review")).toBeVisible();
  });

  it("marks what's changed, withdrawn, and set to what it would be anyway", async () => {
    const changed = await offered("Page changed leave");
    const same = await offered("Page same leave");
    const dropped = await offered("Page dropped leave");
    const page = await setUp("ZW");
    type(await setHere(page, changed.name), "Allowance", "21");
    // Set here as it is, it no longer follows the Default.
    await setHere(page, same.name);
    await press(await choose(page, dropped.name), "Withdrawn");
    await choose(page, "Holidays");

    const item = (name: string) => row(page, name).getByRole("button");
    expect(item(changed.name)).toHaveAccessibleName(/, changed 21 days a year/);
    expect(item(same.name)).toHaveAccessibleName(
      "Page same leave Set here, the same",
    );
    expect(item(dropped.name)).toHaveAccessibleName(
      "Page dropped leave Withdrawn here",
    );
    expect(
      page.getByRole("button", { name: "Review 3 changes" }),
    ).toBeVisible();

    // Handed back, it follows the Default again.
    await press(await choose(page, changed.name), "As Default");
    expect(item(changed.name)).toHaveAccessibleName(/leave 20 days a year/);
  });

  it("lists a Type's Cases before going on, saying so, and again once it's set, keeping both on the way back", async () => {
    const leave = await offered("Page family leave");
    const page = await setUp("KE");
    const settings = await setHere(page, leave.name);
    fireEvent.click(settings.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(settings.getByRole("radio", { name: /^A list of Cases/ }));
    const cases = `${leave.name}’s Cases`;
    expect(page.getByText(`Next: ${cases}`)).toBeVisible();
    await press(page, "Next");
    await settings.findByRole("heading", { name: cases });
    fireEvent.change(settings.getByLabelText("Case’s name"), {
      target: { value: "Marriage" },
    });

    await press(page, "Back");
    expect(
      settings.getByRole("radio", { name: /^A list of Cases/ }),
    ).toBeChecked();
    await press(page, "Next");
    expect(settings.getByLabelText("Case’s name")).toHaveValue("Marriage");
    type(settings, "Allowance", "5");
    await choose(page, "Holidays");
    expect(
      row(page, leave.name).getByText(/^Per Occasion, by Case, 1 Case/),
    ).toBeVisible();

    // Left alone, it goes straight to another setting, but Next still shows
    // its Cases.
    await choose(page, leave.name);
    await choose(page, "Timesheet");
    const again = await choose(page, leave.name);
    await press(page, "Next");
    fireEvent.click(again.getByRole("button", { name: /^Marriage/ }));
    type(again, "Allowance", "6");
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/KE"));
    expect(await stored("KE")).toMatchObject({
      entries: {
        [leave.id]: {
          counting: { gives: { cases: [{ name: "Marriage", allowance: 6 }] } },
        },
      },
    });
  });

  it("takes what's typed of a Type by Case, though its Cases are left alone", async () => {
    const leave = await offered("Page approved leave", {
      approval: true,
      backdating: "none",
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: {
          cases: [
            {
              name: "Marriage",
              allowance: 5,
              deadline: null,
              mostBlocks: null,
            },
          ],
        },
      },
    });
    const page = await setUp("SN");
    await setHere(page, leave.name);
    await press(page, "Next");
    await press(page, "Next");
    await waitFor(() =>
      expect(
        page.getByRole("button", { name: "Review 1 change" }),
      ).toBeEnabled(),
    );
    const settings = await choose(page, leave.name);
    fireEvent.click(
      settings.getByRole("checkbox", { name: "Needs approval in advance" }),
    );
    await press(page, "Next");
    await settings.findByRole("heading", { name: /Cases$/ });
    await review(page);
    await press(page, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/SN"));
    expect(await stored("SN")).toMatchObject({
      entries: { [leave.id]: { approval: false } },
    });
  });

  it("marks how a Type's Cases differ from the layer above's as they're listed, and notes what's less", async () => {
    const aCase = (name: string, allowance: number) => ({
      name,
      allowance,
      deadline: null,
      mostBlocks: null,
    });
    const leave = await offered("Page listed leave", {
      approval: true,
      backdating: "none",
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { cases: [aCase("Marriage", 5), aCase("Moving home", 1)] },
      },
    });
    const page = await setUp("UG");
    const list = await setHere(page, leave.name);
    await press(page, "Next");
    expect(list.queryByText(/^Less than/)).toBeNull();

    fireEvent.click(list.getByRole("button", { name: /^Marriage/ }));
    type(list, "Allowance", "4");

    expect(list.getByRole("button", { name: /^Marriage/ })).toHaveTextContent(
      "Default: 5 days",
    );
    expect(list.getByText(/^Less than/)).toHaveTextContent(
      "Less than Default gives: Marriage: 4 days, not 5 days. Allowed, but is it meant?",
    );
  });

  it("takes a Type's second Tier in the same form, refusing one that lasts no longer than the first", async () => {
    const leave = await offered("Page tiered leave");
    const page = await setUp("NL");
    const settings = await setHere(page, leave.name);
    fireEvent.click(
      settings.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    type(settings, "Most days carried over", "20");
    await chooseOption(settings, "Carried days last", "For 6 months");
    await press(settings, "Add a second Tier");
    type(settings, "Most days carried over in the second Tier", "5");
    await chooseOption(settings, "Second Tier’s days last", "For 6 months");
    await press(page, "Next");
    expect(
      await settings.findByText(
        "Make the second Tier last longer than the first: its days are filled first",
      ),
    ).toBeVisible();
    await chooseOption(settings, "Second Tier’s days last", "For 60 months");
    await review(page);
    expect(
      row(page, leave.name).getByText(
        /up to 20 days for 6 months, then up to 5 days for 60 months$/,
      ),
    ).toBeVisible();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/NL"));
    expect((await stored("NL"))?.entries[leave.id]).toMatchObject({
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

  it("stays on a setting that's refused, however it's left, saying what's wrong in view, until it's put right or left as it was", async () => {
    const scrolledTo = vi.spyOn(Element.prototype, "scrollIntoView");
    const leave = await offered("Page refused allowance");
    const page = await setUp("TH");
    const settings = await setHere(page, leave.name);
    type(settings, "Allowance", "1000");
    for (const leaving of [
      () => press(page, "Next"),
      () => press(page, "Back"),
      () => press(page, /^Review/),
      () => press(row(page, "Holidays"), /./),
    ]) {
      scrolledTo.mockClear();
      await leaving();
      await waitFor(() => expect(scrolledTo).toHaveBeenCalled());
      const allowance = settings.getByRole("spinbutton", {
        name: "Allowance",
        description: /366/,
      });
      expect(allowance).toBeInvalid();
      expect(scrolledTo.mock.contexts).toEqual([allowance]);
      expect(page.getByRole("region", { name: leave.name })).toBeVisible();
      expect(page.getByRole("status")).toHaveTextContent(/^Put right/);
    }

    await press(page, "leave it as it was");
    await chosen(page, "Holidays");
    expect(
      page.getByRole("button", { name: "Review 0 changes" }),
    ).toBeVisible();
    expect(row(page, leave.name).getByText(/^20 days a year/)).toBeVisible();
  });

  it("withdraws a Type in a Country Policy, and starts from a copy of what another Policy sets itself", async () => {
    const leave = await offered("Page withdrawn leave");
    const tunisia = await policies.addPolicy({
      country: "TN",
      region: null,
      accountId: null,
    });
    if (!tunisia.ok) throw new Error("Tunisia was refused");
    await policies.setLeaveYear(tunisia.value.id, { day: 1, month: 9 });
    const page = await setUp("TT");
    expect(row(page, "Start from").getByText("Nothing")).toBeVisible();
    await copyFrom(page, "Tunisia");
    expect(row(page, "Start from").getByText("Tunisia")).toBeVisible();
    expect(
      row(page, "Leave year starts").getByText("1 September"),
    ).toBeVisible();

    const setting = await choose(page, leave.name);
    await press(setting, "Withdrawn");
    expect(
      setting.getByText(
        /^Workers here can’t have Page withdrawn leave, though/,
      ),
    ).toBeVisible();
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/TT"));
    expect(await stored("TT")).toMatchObject({
      leaveYear: { day: 1, month: 9 },
      entries: { [leave.id]: "withdrawn" },
    });
  });

  it("keeps the Scheduling rules of a Type copied from another Policy, saying so in the list and the review", async () => {
    const leave = await offered("Page ruled leave");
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
    const page = await setUp("GH");
    await copyFrom(page, "Gabon");
    expect(
      row(page, leave.name).getByText(/, 2 Scheduling rules$/),
    ).toBeVisible();
    // Taken again with something typed, they're kept too.
    fireEvent.click(
      (await choose(page, leave.name)).getByRole("checkbox", {
        name: "Needs approval in advance",
      }),
    );
    const changes = within(
      (await review(page)).getByRole("list", { name: "Changes" }),
    );
    expect(
      within(changes.getByRole("listitem")).getByText(
        /^25 days a year, .*, 2 Scheduling rules$/,
      ),
    ).toBeVisible();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/GH"));
    expect((await stored("GH"))?.entries[leave.id]).toMatchObject({
      approval: false,
      counting: { schedulingRules: rules },
    });
  });

  it("has a Type's Steps in a tab beside its settings, and keeps them whichever of the two is changed", async () => {
    const stepped = perYear(25);
    const leave = await offered("Page stepped leave", {
      ...stepped,
      counting: {
        ...stepped.counting,
        steps: { countFrom: "next", list: [{ months: 12, allowance: 26 }] },
      } as TypeSettings["counting"],
    });
    const after = await offered("Page stepped next leave");
    const page = await setUp("MN");

    // Left alone, its Steps change nothing: Back is to its settings, Next to
    // the setting after it.
    await chooseSteps(page, leave.name);
    await press(page, "Back");
    await chosen(page, leave.name);
    await press(page, "Steps");
    await chosen(page, `${leave.name}’s Steps`);
    await press(page, "Next");
    await chosen(page, after.name);
    expect(
      page.getByRole("button", { name: "Review 0 changes" }),
    ).toBeVisible();

    const steps = await chooseSteps(page, leave.name);
    expect(
      steps.getByText(/^Saving sets all of Page stepped leave’s settings/),
    ).toBeVisible();
    await press(steps, "Add a Step");
    type(steps, "Step 2, Allowance", "28");
    await press(page, "Back");
    const settings = await chosen(page, leave.name);
    type(settings, "Allowance before the first Step", "24");
    const reviewed = await review(page);
    expect(
      reviewed.getByText(
        /^24 days, then 26 at 1 year, 28 at 2 years \(each counts from the next Leave year\)/,
      ),
    ).toBeVisible();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/MN"));
    expect((await stored("MN"))?.entries[leave.id]).toMatchObject({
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
    const leave = await offered("Page copied steps leave");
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
    const page = await setUp("NP");
    await copyFrom(page, "Bhutan");
    await review(page);
    await press(page, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/NP"));
    expect((await stored("NP"))?.entries[leave.id]).toMatchObject({
      counting: { steps },
    });
  });

  it("can't withdraw a Type in an Account Policy, saying why, and adds its Country's too", async () => {
    const leave = await offered("Page account leave");
    const page = await setUp("ZM", acme);
    const withdrawn = (await choose(page, leave.name)).getByRole("button", {
      name: "Withdrawn",
    });
    expect(withdrawn).toBeDisabled();
    expect(withdrawn).toHaveAccessibleDescription(
      "Only a Country’s or a Region’s Policy can withdraw a Type",
    );
    await review(page);
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe(`/policies/ZM/${acme}`));
    expect(await stored("ZM")).toBeDefined();
  });

  it("says why the action refused the setup on the review, naming the part, and adds nothing", async () => {
    const leave = await offered("Page floated leave");
    const page = await setUp("QA");
    const holidays = await setHere(page, "Holidays");
    fireEvent.click(holidays.getByRole("radio", { name: /^Floating/ }));
    await chooseOption(holidays, "Type", leave.name);
    const settings = await setHere(page, leave.name);
    expect(
      row(page, "Holidays").getByText(`Floating into ${leave.name}`),
    ).toBeVisible();
    fireEvent.click(settings.getByRole("radio", { name: /^Doesn’t count/ }));
    await review(page);
    await press(page, "Add Policy");

    expect(await page.findByRole("alert")).toHaveTextContent(
      /^Holidays: That Type doesn’t count per Leave year in this Policy/,
    );
    expect(location()).toBe("/policies/set-up/QA");
    expect(await stored("QA")).toBeUndefined();
  });

  it("isn't for a layer whose Policy sets something already: its address goes to it, and Add opens it", async () => {
    const inUse = await policies.addPolicy({
      country: "BJ",
      region: null,
      accountId: null,
    });
    if (!inUse.ok) throw new Error("The Policy was refused");
    await policies.setTimesheet(inUse.value.id, { state: "optional" });
    renderAt("/policies/set-up/bj", data, {
      email: alice.email,
      policies,
      entitlements,
    });
    await waitFor(() => expect(location()).toBe("/policies/BJ"));

    await press(screen, "Add a Policy");
    const form = within(await screen.findByRole("dialog"));
    fireEvent.click(form.getByRole("combobox", { name: "Country" }));
    fireEvent.click(await screen.findByRole("option", { name: "Benin" }));
    expect(form.getByRole("button", { name: "Set it up" })).toBeDisabled();
    expect(form.getByRole("button", { name: "Open" })).toBeEnabled();
  });

  it("keeps the setup, and says so, where adding it fails unexpectedly", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const page = await setUp("NA", undefined, {
      ...policies,
      addPolicyWith: () => Promise.reject(new Error("The database is down")),
    });
    await press(await setHere(page, "Timesheet"), /^As /);
    await review(page);
    await press(page, "Add Policy");
    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t add Namibia’s Policy: something went wrong. Try again.",
    );
    expect(location()).toBe("/policies/set-up/NA");
    expect(page.getByRole("region", { name: "Review" })).toBeVisible();
    await waitFor(() =>
      expect(page.getByRole("button", { name: "Add Policy" })).toBeEnabled(),
    );
  });

  it("finds no Account or Country there isn't, and is refused to a User who can't manage Policies", async () => {
    for (const at of ["XX", "PH/nobody"]) {
      renderAt(`/policies/set-up/${at}`, data, {
        email: alice.email,
        policies,
      });
      await screen.findByRole("heading", { name: "Not found" });
      cleanup();
    }
    renderAt("/policies/set-up/PH", data, {
      email: "someone@example.com",
      policies,
      grants: {},
    });
    expect(await screen.findByText(/permi/i)).toBeInTheDocument();
  });
});

describe("leaving the page", () => {
  /** What the browser would ask as the tab closes: whether it was stopped. */
  const closing = () =>
    !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  const leaveDialog = () =>
    screen.findByRole("alertdialog", {
      name: "Leave without adding this Policy?",
    });

  it("warns first with changes made and not added, and stays or goes", async () => {
    const page = await setUp("LA");
    fireEvent.click(
      (await setHere(page, "Timesheet")).getByRole("radio", {
        name: /^Optional/,
      }),
    );
    // Typed and not yet taken, it would be lost too.
    expect(closing()).toBe(true);
    await review(page);
    expect(closing()).toBe(true);

    fireEvent.click(page.getByRole("link", { name: "Back to Policies" }));
    fireEvent.click(
      within(await leaveDialog()).getByRole("button", { name: "Stay" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(location()).toBe("/policies/set-up/LA");
    expect(row(page, "Timesheet").getByText("Optional")).toBeVisible();

    // Dismissing it stays too.
    fireEvent.click(page.getByRole("link", { name: "Back to Policies" }));
    fireEvent.keyDown(await leaveDialog(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(location()).toBe("/policies/set-up/LA");

    fireEvent.click(page.getByRole("link", { name: "Back to Policies" }));
    fireEvent.click(
      within(await leaveDialog()).getByRole("button", { name: "Leave" }),
    );
    await waitFor(() => expect(location()).toBe("/policies/default"));
    expect(await stored("LA")).toBeUndefined();
  });

  it("doesn't warn with only the Leave year's preview changed", async () => {
    const page = await setUp("LA");
    const leaveYear = await setHere(page, "Leave year starts");
    await pickDate(
      leaveYear.getByLabelText("Someone who starts on"),
      "2024-01-15",
    );
    expect(closing()).toBe(false);
  });

  it("doesn't warn with none", async () => {
    const page = await setUp("LA");
    // Opened, and left as it is.
    await setHere(page, "Timesheet");
    expect(closing()).toBe(false);
    fireEvent.click(page.getByRole("link", { name: "Back to Policies" }));
    await waitFor(() => expect(location()).toBe("/policies/default"));
  });
});

describe("what the Shell is told would be lost", () => {
  const shellOrigin = "https://poc.localhost";
  const lost = {
    type: "poc:leave-warning",
    active: true,
    message:
      "Leave without adding this Policy? What you’ve set here will be lost.",
  };

  /** Opens the page in a Shell, with what it was last told of leaving. */
  async function framed(country: string) {
    const shell = document.body.appendChild(document.createElement("iframe"));
    const parent = shell.contentWindow!;
    const post = vi.spyOn(parent, "postMessage").mockImplementation(() => {});
    vi.spyOn(window, "parent", "get").mockReturnValue(parent);
    renderAt(`/policies/set-up/${country}`, data, {
      email: alice.email,
      policies,
      entitlements,
      shellOrigin,
    });
    const told = () => {
      const last = post.mock.calls
        .filter(([message]) => message.type === lost.type)
        .at(-1);
      if (last) expect(last[1]).toBe(shellOrigin);
      return last?.[0];
    };
    return { page: await setupPage(), told };
  }
  const nothing = { type: lost.type, active: false };

  it.each(["Leave year starts", "Holidays", "Timesheet", "Page opened leave"])(
    "is nothing for %s opened and left as it is",
    async (name) => {
      if (name === "Page opened leave") await offered(name);
      const { page, told } = await framed("LA");
      await setHere(page, name);
      // Longer than what's typed takes to be told.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(told()).toBeUndefined();
    },
  );

  it("is what's typed, before it's taken, until it's typed back", async () => {
    const { page, told } = await framed("LA");
    const leaveYear = await setHere(page, "Leave year starts");
    type(leaveYear, "Day", "9");
    await waitFor(() => expect(told()).toEqual(lost));
    type(leaveYear, "Day", "1");
    await waitFor(() => expect(told()).toEqual(nothing));
    await chooseOption(leaveYear, "Month", "April");
    await waitFor(() => expect(told()).toEqual(lost));
  });

  it("is what's typed in a Type's own fields, and in its Cases and Steps", async () => {
    const leave = await offered("Page typed leave");
    const { page, told } = await framed("LA");
    const settings = await setHere(page, leave.name);
    fireEvent.click(settings.getByLabelText("Needs approval in advance"));
    await waitFor(() => expect(told()).toEqual(lost));
    fireEvent.click(settings.getByLabelText("Needs approval in advance"));
    await waitFor(() => expect(told()).toEqual(nothing));

    fireEvent.click(settings.getByRole("radio", { name: /^Per Occasion/ }));
    await waitFor(() => expect(told()).toEqual(lost));
    fireEvent.click(settings.getByRole("radio", { name: /^A list of Cases/ }));
    await press(page, "Next");
    fireEvent.change(await settings.findByLabelText("Case’s name"), {
      target: { value: "Marriage" },
    });
    await waitFor(() => expect(told()).toEqual(lost));
  });

  it("is the changes made, once taken, and nothing once the page is left", async () => {
    const { page, told } = await framed("LA");
    fireEvent.click(
      (await setHere(page, "Timesheet")).getByRole("radio", {
        name: /^Optional/,
      }),
    );
    await review(page);
    await waitFor(() => expect(told()).toEqual(lost));

    fireEvent.click(page.getByRole("link", { name: "Back to Policies" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(location()).toBe("/policies/default"));
    await waitFor(() => expect(told()).toEqual(nothing));
  });
});

describe("on a phone", () => {
  it("shows the list, then the setting chosen on its own, and back, taking what's typed", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const page = await setUp("KH");
    expect(page.getByText("Next: Start from")).toBeVisible();
    expect(page.getByRole("button", { name: "Back" })).toBeDisabled();
    await press(page, "Next");
    expect(
      (await chosen(page, "Start from")).getByRole("radio", {
        name: /^Nothing/,
      }),
    ).toBeVisible();
    await press(page, "Next");
    const leaveYear = await chosen(page, "Leave year starts");
    await press(leaveYear, "Set here");
    type(leaveYear, "Day", "9");
    await press(leaveYear, "Back to all settings");
    await row(page, "Leave year starts").findByText("9 January");
    expect(page.queryByRole("spinbutton", { name: "Day" })).toBeNull();
    expect(page.getByText("Next: Holidays")).toBeVisible();
    // The one it last showed opens again.
    expect(
      (await choose(page, "Leave year starts")).getByRole("spinbutton", {
        name: "Day",
      }),
    ).toHaveValue(9);
  });
});

describe("the Leave year of a Policy being set up", () => {
  it("says how many Workers' it will move, each time it's chosen", async () => {
    // Catalina Muñoz is the one Worker in Chile.
    const page = await setUp("CL");
    const leaveYear = await setHere(page, "Leave year starts");
    await chooseOption(leaveYear, "Month", "April");
    expect(await leaveYear.findByRole("note")).toHaveTextContent(
      /^This moves the Leave years of 1 Worker\. /,
    );
    await press(page, "Next");
    await chosen(page, "Holidays");

    expect(
      await (await choose(page, "Leave year starts")).findByRole("note"),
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
    const page = await setUp("CL", undefined, {
      ...policies,
      leaveYearsMoving: async (...of) => {
        await counting;
        return policies.leaveYearsMoving(...of);
      },
    });
    await copyFrom(page, "Tuvalu");
    await review(page);

    expect(
      await page.findByText("Counting the Workers this moves…"),
    ).toBeVisible();
    const add = page.getByRole("button", { name: "Add Policy" });
    expect(add).toBeDisabled();
    counted();
    expect(await page.findByRole("note")).toHaveTextContent(
      /^This moves the Leave years of 1 Worker\. /,
    );
    expect(add).toBeEnabled();
  });

  it("is set by each Worker's Start date in the same form, with its preview, and added with it", async () => {
    await offered("Previewed leave", perYear(11));
    const page = await setUp("BO");
    const leaveYear = await setHere(page, "Leave year starts");
    fireEvent.click(
      leaveYear.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    expect(
      within(
        leaveYear.getByRole("list", { name: "Their first Leave years" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(4);
    await review(page);
    expect(
      row(page, "Leave year starts").getByText("On each Worker’s Start date"),
    ).toBeVisible();
    await press(page, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/BO"));
    expect((await stored("BO"))?.leaveYear).toEqual({
      from: "startDate",
      months: 0,
    });
  });

  it("notes a Waiting period that doesn't match its months after the Start date, on it and on each Type", async () => {
    const leave = await offered("Setup unwaited leave");
    const page = await setUp("EC");
    const noted = () =>
      page
        .queryByRole("note", { name: "Waiting periods" })
        ?.textContent.includes(
          "Setup unwaited leave has no Waiting period, so a Worker has a share of it for their first 6 months",
        ) ?? false;
    const leaveYear = await setHere(page, "Leave year starts");
    expect(noted()).toBe(false);
    fireEvent.click(
      leaveYear.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    await chooseOption(leaveYear, "Starts", "6 months after it");
    expect(noted()).toBe(true);

    const settings = await choose(page, leave.name);
    expect(noted()).toBe(true);
    await press(settings, "Set here");
    expect(noted()).toBe(true);
    await chooseOption(settings, "Waiting period", "In months");
    type(settings, "Waiting period length", "6");
    expect(noted()).toBe(false);
  });
});
