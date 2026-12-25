import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createTimeData } from "../data/workers.server";
import {
  doesNotCount,
  noCarryOver,
  type CarryOverRule,
  type TypeSettings,
} from "../lib/policies";
import { location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// Country and Account Policies' pages. Each case uses its own
// Countries and Types, so none clashes with another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");
const cobalt = seededAccount("Cobalt Facilities");

/** Leave counting `allowance` a Leave year, carried over by `carryOver`. */
const perYear = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver },
});

const annual = perYear(25);

/** Opens `url` as alice, an Administrator. */
function open(url: string) {
  renderAt(url, data, { email: alice.email, policies, entitlements });
}

/** Adds a Type offered in the Default as `settings`. */
async function offered(name: string, settings: TypeSettings = annual) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings);
  return added.value;
}

/** Adds the Policy at a layer. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const added = await policies.addPolicy(country, accountId);
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value;
}

/** The grid named `name`, once it shows. */
const grid = async (name: string) =>
  within(await screen.findByRole("table", { name: `${name} Policy` }));

/** The open dialog. */
const dialog = async () => within(await screen.findByRole("dialog"));

describe("the list of Policies", () => {
  it("lists the Default, then each Country with its Accounts under it, with their Workers", async () => {
    await addedPolicy("BE", cobalt);
    open("/policies/default");

    const list = within(
      await screen.findByRole("navigation", { name: "Policies list" }),
    );
    const links = (await list.findAllByRole("link")).map(
      (link) => link.getAttribute("aria-label") ?? "",
    );
    expect(links[0]).toBe("Default, 68 Workers");
    // Lotte Peeters is Cobalt's in Belgium; Thomas Dubois is Granite's.
    const belgium = links.indexOf("Belgium, 2 Workers");
    expect(links[belgium + 1]).toBe("Cobalt Facilities, 1 Worker");
    expect(
      list.getByRole("link", { name: "Cobalt Facilities, 1 Worker" }),
    ).toHaveAttribute("href", `/policies/BE/${cobalt}`);
  });

  it("shows 6 Countries a page, the Default above each, opening on the Policy's page", async () => {
    for (const country of [
      "AL",
      "AM",
      "AZ",
      "BA",
      "BY",
      "CY",
      "EE",
      "GE",
      "IS",
      "LI",
      "LU",
      "MD",
      "ME",
      "MK",
      "MT",
      "YE",
    ] as const)
      await addedPolicy(country);
    open("/policies/YE");

    const list = within(
      await screen.findByRole("navigation", { name: "Policies list" }),
    );
    const pager = within(
      list.getByRole("navigation", { name: "Pages of Countries" }),
    );
    const [, at, last] = /Page (\d+) of (\d+)/.exec(
      pager.getByText(/^Page \d+ of \d+$/).textContent ?? "",
    )!;
    // Yemen comes after the 15 Countries added before it.
    expect(Number(at)).toBeGreaterThan(1);
    expect(list.getByRole("link", { name: /^Yemen/ })).toBeInTheDocument();
    expect(list.getAllByRole("link")[0]).toHaveAccessibleName(
      "Default, 68 Workers",
    );

    fireEvent.click(pager.getByRole("button", { name: "Previous page" }));

    expect(
      await pager.findByText(`Page ${Number(at) - 1} of ${last}`),
    ).toBeInTheDocument();
    expect(list.queryByRole("link", { name: /^Yemen/ })).toBeNull();
    expect(list.getAllByRole("link")[0]).toHaveAccessibleName(
      "Default, 68 Workers",
    );
  });

  it("searches by Account name, keeping its Country", async () => {
    await addedPolicy("PT", acme);
    await addedPolicy("ES");
    open("/policies/default");

    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search Policies" }),
      { target: { value: "acme" } },
    );

    const list = within(
      screen.getByRole("navigation", { name: "Policies list" }),
    );
    // Portugal may start on a later page: it shows once the search applies.
    expect(
      await list.findByRole("link", { name: /^Portugal/ }),
    ).toBeInTheDocument();
    expect(list.queryByRole("link", { name: /^Spain/ })).toBeNull();
    expect(
      list.getAllByRole("link", { name: /^Acme Construction/ }).length,
    ).toBeGreaterThan(0);
  });

  it("adds a Policy for a Country and an Account, and opens it", async () => {
    open("/policies/default");

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Policy" }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("combobox", { name: "Country" }));
    fireEvent.click(await screen.findByRole("option", { name: "Chile" }));
    await chooseOption(form, "Account", "Acme Construction");
    fireEvent.click(form.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(location()).toBe(`/policies/CL/${acme}`));
    const table = await grid("Acme Construction in Chile");
    expect(
      table.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toEqual([
      "Setting",
      "DefaultOpen to change",
      "ChileOpen to change",
      "Acme Construction in ChileThis Policy: click a cell to change it",
    ]);
    // Catalina Muñoz is Acme's in Chile.
    expect(
      screen.getByRole("list", { name: "Workers under this Policy" }),
    ).toHaveTextContent("Catalina Muñoz");
  });
});

describe("who may open a Policy", () => {
  it("is Not permitted to anyone but an Administrator", async () => {
    await addedPolicy("KZ");
    renderAt("/policies/KZ", data, {
      email: "tomhughes@recipher.co.uk",
      grants: {},
      policies,
    });

    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("a layer with no Policy", () => {
  it("says so, and Add starts one, empty", async () => {
    await offered("Unchanged leave");
    open("/policies/FR");

    expect(
      await screen.findByRole("heading", { name: "No Policy for France yet" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    const table = await grid("France");
    expect(
      table.getByRole("button", { name: /^Unchanged leave: / }),
    ).toHaveAccessibleName(
      "Unchanged leave: 25 days a year, approval in advance, no backdating, nothing carries over, from Default",
    );
    expect(
      table.getByRole("button", { name: /^Leave year starts/ }),
    ).toHaveAccessibleName("Leave year starts: 1 January, from Default");
  });

  it("goes to a Country's address in capitals, and finds no Country or Account that isn't one", async () => {
    await addedPolicy("IS");
    open("/policies/is");
    await waitFor(() => expect(location()).toBe("/policies/IS"));
    expect(await grid("Iceland")).toBeTruthy();
  });

  it.each(["/policies/XX", "/policies/IS/01KZ00000000000000000000ZZ"])(
    "finds no Policy at %s",
    async (url) => {
      open(url);

      expect(
        await screen.findByRole("heading", { name: /not found/i }),
      ).toBeInTheDocument();
    },
  );
});

describe("a Policy's grid", () => {
  it("shows each layer's say, editing only its own column, another's heading opening it", async () => {
    const type = await offered("Stacked leave");
    const country = await addedPolicy("UY");
    await policies.setPolicyType(country.id, type.id, perYear(20));
    await addedPolicy("UY", acme);
    open(`/policies/UY/${acme}`);

    const table = await grid("Acme Construction in Uruguay");
    const row = within(
      table.getByRole("rowheader", { name: /^Stacked leave/ }).closest("tr")!,
    );
    const cells = row.getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("25 days a year");
    expect(cells[1]).toHaveTextContent("20 days a year");
    expect(
      within(cells[2]).getByRole("button", { name: /^Stacked leave: / }),
    ).toHaveAccessibleName(
      "Stacked leave: 20 days a year, approval in advance, no backdating, nothing carries over, from Uruguay",
    );
    // Only the Policy's own column has buttons.
    expect(within(cells[1]).queryByRole("button")).toBeNull();
    expect(table.getByRole("link", { name: /^Uruguay/ })).toHaveAttribute(
      "href",
      "/policies/UY",
    );
  });

  it("sets a Type in its own column, saying what the layer above gives, and hands it back", async () => {
    await offered("Handed leave");
    await addedPolicy("PH");
    open("/policies/PH");

    fireEvent.click(
      await (
        await grid("Philippines")
      ).findByRole("button", {
        name: /^Handed leave: /,
      }),
    );
    const form = await dialog();
    expect(
      screen.getByText(/^Default gives: 25 days a year, approval in advance/),
    ).toBeVisible();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Philippines")
    ).findByRole("button", {
      name: "Handed leave: 30 days a year, approval in advance, no backdating, nothing carries over",
    });
    fireEvent.click(set);
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Use Default" }),
    );

    expect(
      await (
        await grid("Philippines")
      ).findByRole("button", {
        name: "Handed leave: 25 days a year, approval in advance, no backdating, nothing carries over, from Default",
      }),
    ).toBeInTheDocument();
  });

  it("withdraws a Type in a Country Policy, struck through", async () => {
    await offered("Dropped leave");
    await addedPolicy("HR");
    open("/policies/HR");

    fireEvent.click(
      await (
        await grid("Croatia")
      ).findByRole("button", {
        name: /^Dropped leave: /,
      }),
    );
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Withdraw in Croatia" }),
    );

    const withdrawn = await (
      await grid("Croatia")
    ).findByRole("button", { name: "Dropped leave: Withdrawn" });
    expect(within(withdrawn).getByText("Withdrawn")).toHaveClass(
      "line-through",
    );
  });

  it("offers no withdrawing in an Account Policy", async () => {
    await offered("Firm leave");
    await addedPolicy("EG", acme);
    open(`/policies/EG/${acme}`);

    fireEvent.click(
      await (
        await grid("Acme Construction in Egypt")
      ).findByRole("button", { name: /^Firm leave: / }),
    );

    const form = await dialog();
    expect(form.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(form.queryByRole("button", { name: /^Withdraw/ })).toBeNull();
  });

  it("sets its Leave year, saying first how many Workers' it moves, or leaves it to the layer above", async () => {
    // Catalina Muñoz is the one Worker in Chile.
    await addedPolicy("CL");
    open("/policies/CL");
    const own = async () => (await policies.policyAt("CL", null))?.leaveYear;
    const moves =
      "This moves the Leave years of 1 Worker. Leave years that have ended stay as they are. The time between the last of those and the new start gives a share of the Allowance, and anything left of it carries over.";

    fireEvent.click(
      await (
        await grid("Chile")
      ).findByRole("button", {
        name: /^Leave year starts/,
      }),
    );
    let form = await dialog();
    expect(form.getByText("Default starts it on 1 January.")).toBeVisible();
    expect(form.queryByRole("note")).toBeNull();
    await chooseOption(form, "Month", "April");
    expect(await form.findByRole("note")).toHaveTextContent(moves);
    await chooseOption(form, "Month", "January");
    await waitFor(() => expect(form.queryByRole("note")).toBeNull());
    await chooseOption(form, "Month", "April");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    const set = await (
      await grid("Chile")
    ).findByRole("button", { name: "Leave year starts: 1 April" });

    fireEvent.click(set);
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(form.getByRole("combobox", { name: "Month" })).toHaveTextContent(
      "January",
    );
    expect(form.getByText("Saving leaves it to Default.")).toBeVisible();
    expect(await form.findByRole("note")).toHaveTextContent(moves);
    expect(await own()).toEqual({ day: 1, month: 4 });

    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("Chile")
      ).findByRole("button", {
        name: "Leave year starts: 1 January, from Default",
      }),
    ).toBeInTheDocument();
    expect(await own()).toBeNull();
  });

  it("sets the Leave year typed after handing it back, and says nothing where it moves nobody", async () => {
    // Nobody works in Bhutan.
    const bhutan = await addedPolicy("BT");
    await policies.setLeaveYear(bhutan.id, { day: 1, month: 4 });
    open("/policies/BT");

    fireEvent.click(
      await (
        await grid("Bhutan")
      ).findByRole("button", { name: "Leave year starts: 1 April" }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Day" }), {
      target: { value: "6" },
    });
    expect(form.queryByText("Saving leaves it to Default.")).toBeNull();
    await waitFor(() =>
      expect(form.queryByText(/^Counting the Workers/)).toBeNull(),
    );
    expect(form.queryByRole("note")).toBeNull();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Bhutan")
      ).findByRole("button", { name: "Leave year starts: 6 January" }),
    ).toBeInTheDocument();
  });

  it("starts the Leave year on each Worker's Start date, checked against a preview of the first Type on their Balance cards", async () => {
    const uruguay = await addedPolicy("UY");
    const aardvark = await offered("Aardvark leave", perYear(3));
    await policies.setPolicyType(uruguay.id, aardvark.id, {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 15,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 36, allowance: 16 }],
        },
        carryOver: noCarryOver,
      },
    });
    await offered("Aardwolf leave", perYear(7));
    open("/policies/UY");

    fireEvent.click(
      await (
        await grid("Uruguay")
      ).findByRole("button", {
        name: "Leave year starts: 1 January, from Default",
      }),
    );
    const form = await dialog();
    expect(
      form.getByRole("radio", { name: "On the same day for everyone" }),
    ).toBeChecked();
    fireEvent.click(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    expect(form.queryByRole("spinbutton", { name: "Day" })).toBeNull();

    const preview = within(form.getByRole("region", { name: "Preview" }));
    const years = () =>
      within(preview.getByRole("list", { name: "Their first Leave years" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    // Today's, until it's changed.
    expect(years()[0]).toBe("15 Jun 2026 – 14 Jun 202715 days");
    fireEvent.change(preview.getByLabelText("Someone who starts on"), {
      target: { value: "2024-01-15" },
    });
    expect(years()).toEqual([
      "15 Jan 2024 – 14 Jan 202515 days",
      "15 Jan 2025 – 14 Jan 202615 days",
      "15 Jan 2026 – 14 Jan 202715 days",
      "15 Jan 2027 – 14 Jan 202816 days3 years on 15 Jan 2027",
    ]);
    expect(
      preview.getByRole("combobox", { name: "would have, of" }),
    ).toHaveTextContent("Aardvark leave");
    await chooseOption(preview, "would have, of", "Aardwolf leave");
    expect(years()[3]).toBe("15 Jan 2027 – 14 Jan 20287 days");
    fireEvent.change(preview.getByLabelText("Someone who starts on"), {
      target: { value: "" },
    });
    expect(preview.queryByRole("list")).toBeNull();

    fireEvent.click(form.getByRole("button", { name: "Save" }));
    fireEvent.click(
      await (
        await grid("Uruguay")
      ).findByRole("button", {
        name: "Leave year starts: On each Worker’s Start date",
      }),
    );
    expect((await policies.policyAt("UY", null))?.leaveYear).toEqual({
      from: "startDate",
      months: 0,
    });
  });

  it("lets an Account's Policy have either kind of Leave year under its Country's other", async () => {
    const country = await addedPolicy("PY");
    await addedPolicy("PY", acme);
    await policies.setLeaveYear(country.id, { from: "startDate", months: 0 });
    open(`/policies/PY/${acme}`);
    const own = async () => (await policies.policyAt("PY", acme))?.leaveYear;
    const name = "Acme Construction in Paraguay";

    fireEvent.click(
      await (
        await grid(name)
      ).findByRole("button", {
        name: "Leave year starts: On each Worker’s Start date, from Paraguay",
      }),
    );
    let form = await dialog();
    expect(
      form.getByText("Paraguay starts it on each Worker’s Start date."),
    ).toBeVisible();
    fireEvent.click(
      form.getByRole("radio", { name: "On the same day for everyone" }),
    );
    await chooseOption(form, "Month", "April");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    const fixed = await (
      await grid(name)
    ).findByRole("button", { name: "Leave year starts: 1 April" });
    expect(await own()).toMatchObject({ day: 1, month: 4 });

    fireEvent.click(fixed);
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Paraguay" }));
    expect(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    ).toBeChecked();
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));

    await policies.setLeaveYear(country.id, { day: 1, month: 7 });
    const account = (await policies.policyAt("PY", acme))!;
    await policies.setLeaveYear(account.id, { from: "startDate", months: 0 });
    expect(await own()).toEqual({ from: "startDate", months: 0 });
  });

  it("has one line in its History for the Leave year, where older Changes keep their two", async () => {
    const policy = await addedPolicy("SR");
    await policies.setLeaveYear(policy.id, { day: 1, month: 4 });
    await policies.setLeaveYear(policy.id, { from: "startDate", months: 0 });
    await policies.setLeaveYear(policy.id, null);
    const owner = await testDb<DB>({ owner: true });
    await owner
      .updateTable("history")
      .set({
        before: JSON.stringify({ leaveYearDay: null, leaveYearMonth: null }),
        after: JSON.stringify({ leaveYearDay: 1, leaveYearMonth: 4 }),
      })
      .where("recordId", "=", policy.id)
      .where("version", "=", 2)
      .execute();
    open("/policies/SR?view=changes");

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent(
      "Leave year startsOn each Worker’s Start date → From the layer above",
    );
    expect(changes[1]).toHaveTextContent(
      "Leave year starts1 April → On each Worker’s Start date",
    );
    expect(changes[2]).toHaveTextContent(/Leave year starts on day.* → 1/);
    expect(changes[2]).toHaveTextContent(/Leave year starts in.* → April/);
  });

  it("lists a Country's Account Policies under its grid", async () => {
    await addedPolicy("SN", acme);
    open("/policies/SN");

    const accounts = within(
      (
        await screen.findByRole("heading", {
          name: "Accounts with a Policy of their own here",
        })
      ).closest("section")!,
    );
    expect(
      accounts.getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute("href", `/policies/SN/${acme}`);
  });
});

describe("a Type's carry-over rule in the grid", () => {
  it("is a third line of a Type that counts, from whichever layer sets the Type, and nothing for one that doesn't", async () => {
    const type = await offered("Rolled leave");
    const absence = await policies.addType({
      name: "Rolled absence",
      family: "absence",
    });
    if (!absence.ok) throw new Error("Rolled absence was refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, absence.value.id, {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    });
    const country = await addedPolicy("UZ");
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(25, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: true,
        protectedBy: [],
      }),
    );
    open("/policies/UZ");

    const table = await grid("Uzbekistan");
    const row = (name: string) =>
      within(
        table
          .getByRole("rowheader", { name: new RegExp(`^${name}`) })
          .closest("tr")!,
      ).getAllByRole("cell");
    const [byDefault, inCountry] = row("Rolled leave");
    expect(byDefault).toHaveTextContent("Nothing carries over");
    expect(inCountry).toHaveTextContent(
      "Up to 5 days carry over, for 3 months · a deficit carries",
    );
    expect(
      within(inCountry).getByRole("button", { name: /^Rolled leave: / }),
    ).toHaveAccessibleName(
      "Rolled leave: 25 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months, a deficit carries",
    );
    const [absenceCell] = row("Rolled absence");
    expect(absenceCell).not.toHaveTextContent(/carr/);
  });

  it("starts as the Policy's own in its dialog, not the layer above's, so changing the Allowance keeps it", async () => {
    const type = await offered("Own-rule leave");
    const country = await addedPolicy("TJ");
    const rule: CarryOverRule = {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    };
    await policies.setPolicyType(country.id, type.id, perYear(28, rule));
    open("/policies/TJ");

    fireEvent.click(
      await (
        await grid("Tajikistan")
      ).findByRole("button", { name: /^Own-rule leave: / }),
    );
    const form = await dialog();
    expect(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    ).toBeChecked();
    expect(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
    ).toHaveValue(5);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Tajikistan")
      ).findByRole("button", {
        name: "Own-rule leave: 30 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months",
      }),
    ).toBeVisible();
  });

  it("carries with no limit, for up to 60 months, as the cell and the Changes say", async () => {
    const type = await offered("Boundless leave");
    await addedPolicy("IT");
    open("/policies/IT");

    fireEvent.click(
      await (
        await grid("Italy")
      ).findByRole("button", { name: /^Boundless leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.click(form.getByRole("checkbox", { name: "No limit" }));
    expect(
      form.queryByRole("spinbutton", { name: "Most days carried over" }),
    ).toBeNull();
    await chooseOption(form, "Carried days last", "For 18 months");
    expect(
      form.getByText(
        "A Worker with 7 days left when the Leave year ends takes 7 into the next, to use in its first 18 months. One who is 2 days over starts the next afresh.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Italy")
    ).findByRole("button", {
      name: "Boundless leave: 25 days a year, approval in advance, no backdating, no limit carries over, for 18 months",
    });
    expect(set).toHaveTextContent("No limit carries over, for 18 months");
    expect(
      (await policies.policyAt("IT", null))?.entries[type.id],
    ).toMatchObject({
      counting: {
        carryOver: { tiers: [{ cap: "unlimited", expiryMonths: 18 }] },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(again.getByRole("checkbox", { name: "No limit" })).toBeChecked();
    await chooseOption(again, "Carried days last", "For 60 months");
    fireEvent.click(again.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("Italy")
      ).findByRole("button", {
        name: /no limit carries over, for 60 months$/,
      }),
    ).toBeVisible();

    open("/policies/IT?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Boundless leave25 days a year, approval in advance, no backdating, no limit carries over, for 18 months → 25 days a year, approval in advance, no backdating, no limit carries over, for 60 months",
    );
  });

  it("takes a second Tier lasting longer than the first, as the cell, the dialog and the Changes say, and removes it", async () => {
    const type = await offered("Two-tier leave");
    await addedPolicy("NL");
    open("/policies/NL");

    fireEvent.click(
      await (
        await grid("Netherlands")
      ).findByRole("button", { name: /^Two-tier leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "20" } },
    );
    await chooseOption(form, "Carried days last", "For 6 months");
    fireEvent.click(form.getByRole("button", { name: "Add a second Tier" }));
    expect(
      form.queryByRole("button", { name: "Add a second Tier" }),
    ).toBeNull();
    fireEvent.click(
      form.getByRole("checkbox", { name: "No limit in the second Tier" }),
    );
    await chooseOption(form, "Second Tier’s days last", "For 60 months");
    expect(
      form.getByText(
        "A Worker with 7 days left when the Leave year ends takes 7 into the next, to use in its first 60 months. One who is 2 days over starts the next afresh.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Netherlands")
    ).findByRole("button", {
      name: "Two-tier leave: 25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months",
    });
    expect(set).toHaveTextContent(
      "Up to 20 days for 6 months · then no limit for 60 months",
    );
    expect(
      (await policies.policyAt("NL", null))?.entries[type.id],
    ).toMatchObject({
      counting: {
        carryOver: {
          tiers: [
            { cap: 20, expiryMonths: 6 },
            { cap: "unlimited", expiryMonths: 60 },
          ],
        },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(
      again.getByRole("checkbox", { name: "No limit in the second Tier" }),
    ).toBeChecked();
    fireEvent.click(again.getByRole("button", { name: "Remove" }));
    fireEvent.click(again.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("Netherlands")
      ).findByRole("button", {
        name: "Two-tier leave: 25 days a year, approval in advance, no backdating, up to 20 days carry over, for 6 months",
      }),
    ).toBeVisible();
    expect(
      (await policies.policyAt("NL", null))?.entries[type.id],
    ).toMatchObject({
      counting: { carryOver: { tiers: [{ cap: 20, expiryMonths: 6 }] } },
    });
    expect(
      (await policies.policyAt("NL", null))?.entries[type.id],
    ).not.toHaveProperty("counting.carryOver.tiers.1");

    open("/policies/NL?view=changes");
    const [removed, added] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(removed).toHaveTextContent(
      "Two-tier leave25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months → 25 days a year, approval in advance, no backdating, up to 20 days carry over, for 6 months",
    );
    expect(added).toHaveTextContent(
      "Not set here → 25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months",
    );
  });

  it("refuses a second Tier that lasts no longer than the first, saving nothing", async () => {
    const type = await offered("Short second leave");
    await addedPolicy("DK");
    open("/policies/DK");

    fireEvent.click(
      await (
        await grid("Denmark")
      ).findByRole("button", { name: /^Short second leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    await chooseOption(form, "Carried days last", "For 6 months");
    fireEvent.click(form.getByRole("button", { name: "Add a second Tier" }));
    fireEvent.change(
      form.getByRole("spinbutton", {
        name: "Most days carried over in the second Tier",
      }),
      { target: { value: "5" } },
    );
    await chooseOption(form, "Second Tier’s days last", "For 6 months");
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText(
        "Make the second Tier last longer than the first: its days are filled first",
      ),
    ).toBeVisible();
    expect((await policies.policyAt("DK", null))?.entries[type.id]).toBe(
      undefined,
    );
  });

  it("refuses an expiry beyond 60 months with a field error, saving nothing", async () => {
    const type = await offered("Long-kept leave");
    await addedPolicy("AT");
    open("/policies/AT");

    fireEvent.click(
      await (
        await grid("Austria")
      ).findByRole("button", { name: /^Long-kept leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    // As a tampered form would send it: the list offers no more than 60.
    const expiry = document.querySelector<HTMLInputElement>(
      'input[name="carryOverExpiry"]',
    )!;
    expiry.value = "61";
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText(/^Choose how long carried days last/),
    ).toBeVisible();
    expect((await policies.policyAt("AT", null))?.entries[type.id]).toBe(
      undefined,
    );
  });

  it("is said in the Policy's Changes, as part of the Type's settings", async () => {
    const type = await offered("Recorded leave");
    const policy = await addedPolicy("UG");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perYear(25, {
        tiers: [{ cap: 2, expiryMonths: null }],
        deficitCarries: false,
        protectedBy: [],
      }),
    );
    open("/policies/UG?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Recorded leaveNot set here → 25 days a year, approval in advance, no backdating, up to 2 days carry over",
    );
  });
});

describe("a Leave year that starts some months after the Start date", () => {
  /** Its note where a Type's Waiting period doesn't match, `name`'s line. */
  const noted = (
    scope: Pick<typeof screen, "queryByRole">,
    name: string,
  ): string | null => {
    const note = scope.queryByRole("note", { name: "Waiting periods" });
    return (
      note &&
      (within(note)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
        .find((text) => text.startsWith(name)) ??
        null)
    );
  };
  const none = (name: string) =>
    `${name} has no Waiting period, so a Worker has a share of it for their first 6 months, and a full Allowance after that.`;

  it("is chosen from on it to 11 months after it, the preview, grid and History saying which", async () => {
    const eritrea = await addedPolicy("ER");
    const aardvark = await offered("Aardvark yearly leave", {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 10,
        waitingPeriod: {
          length: 6,
          unit: "months",
          variant: "nothingUntilEnd",
        },
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 18, allowance: 11 }],
        },
        carryOver: noCarryOver,
      },
    });
    open("/policies/ER");
    fireEvent.click(
      await (
        await grid("Eritrea")
      ).findByRole("button", { name: /^Leave year starts/ }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    const starts = form.getByRole("combobox", { name: "Starts" });
    expect(starts).toHaveTextContent("on it");
    fireEvent.click(starts);
    fireEvent.keyDown(starts, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toHaveLength(12);
    expect([options[0], options[1], options[11]]).toEqual([
      "on it",
      "1 month after it",
      "11 months after it",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "6 months after it" }));

    const preview = within(form.getByRole("region", { name: "Preview" }));
    fireEvent.change(preview.getByLabelText("Someone who starts on"), {
      target: { value: "2026-04-01" },
    });
    await chooseOption(preview, "would have, of", aardvark.name);
    expect(
      within(preview.getByRole("list", { name: "Their first Leave years" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "1 Oct 2025 – 30 Sep 20260 daysin the Waiting period",
      "1 Oct 2026 – 30 Sep 202710 days",
      "1 Oct 2027 – 30 Sep 202811 days1 year 6 months on 1 Oct 2027",
      "1 Oct 2028 – 30 Sep 202911 days",
    ]);
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Eritrea")
      ).findByRole("button", {
        name: "Leave year starts: 6 months after each Worker’s Start date",
      }),
    ).toBeVisible();
    expect((await policies.policyAt("ER", null))?.leaveYear).toEqual({
      from: "startDate",
      months: 6,
    });
    expect(eritrea.leaveYear).toBeNull();
    cleanup();
    open("/policies/ER?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Leave year startsFrom the layer above → 6 months after each Worker’s Start date",
    );
  });

  it("notes a Waiting period that doesn't match in its dialog, the Type's and under the grid, while it holds", async () => {
    const type = await offered("Unwaited leave");
    const lesotho = await addedPolicy("LS");
    await policies.setLeaveYear(lesotho.id, { from: "startDate", months: 0 });
    open("/policies/LS");

    // In the Leave year dialog, as the months are chosen.
    fireEvent.click(
      await (
        await grid("Lesotho")
      ).findByRole("button", { name: /^Leave year starts/ }),
    );
    expect(noted(screen, type.name)).toBeNull();
    const form = await dialog();
    await chooseOption(form, "Starts", "6 months after it");
    expect(noted(form, type.name)).toBe(none(type.name));
    // Never refused.
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    // Under the grid.
    const cell = async () =>
      (await grid("Lesotho")).findByRole("button", {
        name: new RegExp(`^${type.name}: `),
      });
    await waitFor(() => expect(noted(screen, type.name)).toBe(none(type.name)));

    // In the Type's dialog, of that Type alone, as it's typed.
    fireEvent.click(await cell());
    const settings = await dialog();
    const line = () =>
      settings.queryByRole("note", { name: "Waiting periods" })?.textContent;
    expect(line()).toBe(none(type.name));
    await chooseOption(settings, "Waiting period", "In months");
    expect(line()).toBeUndefined();
    const typed = (length: string) =>
      fireEvent.change(
        settings.getByRole("spinbutton", { name: "Waiting period length" }),
        { target: { value: length } },
      );
    typed("3");
    expect(line()).toBe(
      "Unwaited leave’s Waiting period is 3 months, but the first full Leave year starts after 6. A Worker has a share of it in between.",
    );
    typed("8");
    expect(line()).toMatch(/A Worker waits 2 months into that year/);
    typed("6");
    expect(line()).toBeUndefined();
    await chooseOption(
      settings,
      "During the Waiting period",
      "Earned from the Start date, credited once it’s over",
    );
    expect(line()).toMatch(/^Unwaited leave is earned during its Waiting/);
    await chooseOption(
      settings,
      "During the Waiting period",
      "Nothing is earned until it ends",
    );
    fireEvent.click(settings.getByRole("button", { name: "Save" }));

    // It matches now, so its line has gone.
    await waitFor(() => expect(noted(screen, type.name)).toBeNull());
    expect(await cell()).toHaveTextContent("Waiting period of 6 months");
  });
});

describe("a Type's Waiting period", () => {
  it("is set in the Type's dialog by its length, unit and variant, as the cell and the Changes say, and refused without a length", async () => {
    const type = await offered("Waited leave");
    await addedPolicy("TD");
    open("/policies/TD");

    fireEvent.click(
      await (
        await grid("Chad")
      ).findByRole("button", { name: /^Waited leave: / }),
    );
    const form = await dialog();
    await chooseOption(form, "Waiting period", "In months");
    await chooseOption(
      form,
      "During the Waiting period",
      "Earned from the Start date, credited once it’s over",
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText("Give a Waiting period of 1 to 24 months"),
    ).toBeVisible();
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Waiting period length" }),
      { target: { value: "6" } },
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Chad")
    ).findByRole("button", {
      name: "Waited leave: 25 days a year, approval in advance, no backdating, nothing carries over, a Waiting period of 6 months, credited once it’s over",
    });
    expect(set).toHaveTextContent("Waiting period of 6 months");
    expect(
      (await policies.policyAt("TD", null))?.entries[type.id],
    ).toMatchObject({
      counting: {
        waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(
      again.getByRole("spinbutton", { name: "Waiting period length" }),
    ).toHaveValue(6);
    await chooseOption(again, "Waiting period", "None");
    fireEvent.click(again.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("Chad")
      ).findByRole("button", {
        name: /nothing carries over, no Waiting period$/,
      }),
    ).toBeVisible();

    open("/policies/TD?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Waited leave25 days a year, approval in advance, no backdating, nothing carries over, a Waiting period of 6 months, credited once it’s over → 25 days a year, approval in advance, no backdating, nothing carries over, no Waiting period",
    );
  });
});

describe("a Type's Protected days", () => {
  /** Adds a Type of `family`, offered in no Policy. */
  async function addedType(name: string, family: "leave" | "absence") {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value;
  }

  it("are a row under each Type that counts per Leave year, a line for each protecting Type, or None", async () => {
    const maternity = await addedType("Shielding maternity leave", "leave");
    const sickness = await addedType("Shielding sickness", "absence");
    const type = await offered("Shielded leave");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, sickness.id, {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    });
    const country = await addedPolicy("MZ");
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(25, {
        ...noCarryOver,
        protectedBy: [
          { typeId: maternity.id, expiryMonths: 12 },
          { typeId: sickness.id, expiryMonths: null },
        ],
      }),
    );
    open("/policies/MZ");

    const table = await grid("Mozambique");
    const rows = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(rows.indexOf("Protected days", rows.indexOf("Shielded leave"))).toBe(
      rows.indexOf("Shielded leave") + 2,
    );
    // Its Steps come first.
    const shielded = table
      .getByRole("rowheader", { name: "Shielded leave" })
      .closest("tr")!.nextElementSibling!.nextElementSibling as HTMLElement;
    const [byDefault, inCountry] = within(shielded).getAllByRole("cell");
    expect(byDefault).toHaveTextContent("None");
    expect(inCountry).toHaveTextContent(
      "Shielding maternity leave, for 12 monthsShielding sickness, for good",
    );
    expect(within(inCountry).getByRole("button")).toHaveAccessibleName(
      "Shielded leave’s Protected days: Shielding maternity leave, for 12 months; Shielding sickness, for good",
    );
    // Sickness doesn't count, so has no Protected days of its own.
    expect(rows[rows.indexOf("Shielding sickness") + 1]).not.toBe("Steps");
    expect(rows[rows.indexOf("Shielding sickness") + 2]).not.toBe(
      "Protected days",
    );
  });

  it("are set in their own dialog, any other Type ticked with how long it keeps them, copying the Type's other settings into the Policy", async () => {
    const maternity = await addedType("Keeping maternity leave", "leave");
    const sickness = await addedType("Keeping sickness", "absence");
    const type = await offered(
      "Kept leave",
      perYear(28, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      }),
    );
    await addedPolicy("RW");
    open("/policies/RW");

    fireEvent.click(
      await (
        await grid("Rwanda")
      ).findByRole("button", { name: /^Kept leave’s Protected days: None/ }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "Saving sets all of Kept leave’s settings in Rwanda, copied from Default: later changes there won’t reach it.",
      ),
    ).toBeVisible();
    expect(form.queryByRole("checkbox", { name: "Kept leave" })).toBeNull();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Keeping maternity leave" }),
    );
    await chooseOption(
      form,
      "Keeping maternity leave keeps them",
      "For 12 months",
    );
    fireEvent.click(form.getByRole("checkbox", { name: "Keeping sickness" }));
    await chooseOption(form, "Keeping sickness keeps them", "For 60 months");
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Rwanda")
      ).findByRole("button", {
        name: "Kept leave’s Protected days: Keeping maternity leave, for 12 months; Keeping sickness, for 60 months",
      }),
    ).toBeInTheDocument();
    const policy = await policies.policyAt("RW", null);
    expect(policy?.entries[type.id]).toEqual(
      perYear(28, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [
          { typeId: maternity.id, expiryMonths: 12 },
          { typeId: sickness.id, expiryMonths: 60 },
        ],
      }),
    );
  });

  it.each([
    ["not pro-rated", { proRate: false }],
    ["pro-rated", { proRate: true }],
    ["that left to the layer above", {}],
  ])("keep the Type %s", async (says, proRate) => {
    const illness = await addedType(`Illness, ${says}`, "absence");
    const base = perYear(25);
    if (base.counting.per !== "leaveYear")
      throw new Error("Not per Leave year");
    const type = await offered(`Settled leave, ${says}`, {
      ...base,
      counting: { ...base.counting, ...proRate },
    });
    open("/policies/default");
    fireEvent.click(
      await (
        await grid("Default")
      ).findByRole("button", {
        name: new RegExp(`^Settled leave, ${says}’s Protected days: None`),
      }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("checkbox", { name: `Illness, ${says}` }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      const entry = (await policies.defaultPolicy()).entries[type.id];
      expect(entry).toMatchObject({
        counting: { carryOver: { protectedBy: [{ typeId: illness.id }] } },
      });
      const { counting } = entry as TypeSettings;
      expect("proRate" in counting ? counting.proRate : undefined).toBe(
        "proRate" in proRate ? proRate.proRate : undefined,
      );
    });
  });

  it("are kept when the Type's settings are saved, and the settings dialog says handing it back takes them too", async () => {
    const maternity = await addedType("Lasting maternity leave", "leave");
    const type = await offered("Lasting leave");
    const country = await addedPolicy("MG");
    const kept = {
      ...noCarryOver,
      protectedBy: [{ typeId: maternity.id, expiryMonths: 18 }],
    };
    await policies.setPolicyType(country.id, type.id, perYear(25, kept));
    open("/policies/MG");

    fireEvent.click(
      await (
        await grid("Madagascar")
      ).findByRole("button", { name: /^Lasting leave: / }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "“Use Default” drops all of Lasting leave’s settings here, its Protected days and Scheduling rules too.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Madagascar")
    ).findByRole("button", { name: /^Lasting leave: 30 days a year/ });
    // The dialog says whether it's pro-rated, so saving it says so too.
    const saved = perYear(30, kept);
    expect((await policies.policyAt("MG", null))?.entries[type.id]).toEqual({
      ...saved,
      counting: { ...saved.counting, proRate: true },
    });
  });

  it("are said in the Policy's Changes", async () => {
    const maternity = await addedType("Logged maternity leave", "leave");
    const type = await offered("Logged leave");
    const policy = await addedPolicy("AO");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perYear(25, {
        ...noCarryOver,
        protectedBy: [{ typeId: maternity.id, expiryMonths: 15 }],
      }),
    );
    open("/policies/AO?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Logged leaveNot set here → 25 days a year, approval in advance, no backdating, nothing carries over, its Protected days kept by Logged maternity leave, for 15 months",
    );
  });
});

describe("the Types pausing a Type's Accrual", () => {
  it("are offered only while Accrual is monthly, never the Type itself, and said in the cell and the Changes", async () => {
    const added = await policies.addType({
      name: "Paused unpaid leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Paused unpaid leave was refused");
    const unpaid = added.value;
    const type = await offered("Paused annual leave");
    await addedPolicy("DJ");
    open("/policies/DJ");

    fireEvent.click(
      await (
        await grid("Djibouti")
      ).findByRole("button", { name: /^Paused annual leave: / }),
    );
    const form = await dialog();
    expect(
      form.queryByRole("group", { name: "Paused by" }),
    ).not.toBeInTheDocument();
    await chooseOption(form, "Accrual", "Monthly");
    const pausedBy = within(form.getByRole("group", { name: "Paused by" }));
    expect(
      pausedBy.queryByRole("checkbox", { name: "Paused annual leave" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      pausedBy.getByRole("checkbox", { name: "Paused unpaid leave" }),
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Djibouti")
    ).findByRole("button", { name: /^Paused annual leave: 25 days a year/ });
    const entry = (await policies.policyAt("DJ", null))?.entries[type.id];
    expect(entry).toMatchObject({
      counting: { accrual: "monthly", pausedBy: [unpaid.id] },
    });

    open("/policies/DJ?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Paused annual leaveNot set here → 25 days a year, approval in advance, no backdating, nothing carries over, earned monthly, paused by Paused unpaid leave",
    );
  });

  it("are kept, unshown, when Accrual goes back to upfront", async () => {
    const added = await policies.addType({
      name: "Kept unpaid leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Kept unpaid leave was refused");
    const unpaid = added.value;
    const type = await offered("Kept annual leave");
    const policy = await addedPolicy("ER");
    await policies.setPolicyType(policy.id, type.id, {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: noCarryOver,
        accrual: "monthly",
        pausedBy: [unpaid.id],
      },
    });
    open("/policies/ER");

    fireEvent.click(
      await (
        await grid("Eritrea")
      ).findByRole("button", { name: /^Kept annual leave: / }),
    );
    const form = await dialog();
    expect(
      within(form.getByRole("group", { name: "Paused by" })).getByRole(
        "checkbox",
        { name: "Kept unpaid leave" },
      ),
    ).toBeChecked();
    await chooseOption(form, "Accrual", "Upfront");
    expect(
      form.queryByRole("group", { name: "Paused by" }),
    ).not.toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await waitFor(async () =>
      expect(
        (await policies.policyAt("ER", null))?.entries[type.id],
      ).toMatchObject({
        counting: { accrual: "upfront", pausedBy: [unpaid.id] },
      }),
    );
  });
});

describe("a Type counted per Arrival", () => {
  /** Leave counted per Arrival, in weeks, as a Country may set it. */
  const perArrival = (
    setting: Partial<
      Extract<TypeSettings["counting"], { per: "arrival" }>
    > = {},
  ): TypeSettings => ({
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: 2,
      ...setting,
    },
  });

  /** The cells of the row of the Type named `name` in `table`. */
  const cells = (table: ReturnType<typeof within>, name: string) =>
    within(
      table
        .getByRole("rowheader", { name: new RegExp(`^${name}`) })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("is set in the Type's one dialog, with its Window as an example in dates, and its cell says it", async () => {
    await offered("Born leave");
    await addedPolicy("LI");
    open("/policies/LI");

    fireEvent.click(
      await (
        await grid("Liechtenstein")
      ).findByRole("button", {
        name: /^Born leave: /,
      }),
    );
    const form = await dialog();
    expect(form.getByRole("radio", { name: /^Per Leave year/ })).toBeChecked();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(
      form.queryByRole("checkbox", { name: "Needs approval in advance" }),
    ).toBeNull();
    expect(form.queryByRole("combobox", { name: "Backdating" })).toBeNull();
    expect(form.queryByRole("group", { name: "Carry-over" })).toBeNull();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "39" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window opens" }), {
      target: { value: "11" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window closes" }), {
      target: { value: "18" },
    });
    await chooseOption(form, "Window closes in", "months");
    expect(
      form.getByText(
        "For a child due 10 Mar 2027, leave may be taken from 23 Dec 2026 to 9 Sep 2028.",
        { exact: false },
      ),
    ).toBeVisible();
    fireEvent.click(
      form.getByRole("checkbox", {
        name: "A different Allowance for two or more children",
      }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", {
        name: "Allowance for two or more children",
      }),
      { target: { value: "52" } },
    );
    fireEvent.click(
      form.getByRole("checkbox", { name: "Warn past a number of Blocks" }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Most Blocks" }), {
      target: { value: "3" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Liechtenstein")
    ).findByRole("button", {
      name: "Born leave: 39 weeks an Arrival, 52 for two or more children, from 11 weeks before to 18 months after, up to 3 Blocks",
    });
    expect(set).toHaveTextContent(
      "39 weeks an Arrival, 52 for two or more childrenFrom 11 weeks before to 18 months after · up to 3 Blocks",
    );
    expect(set).not.toHaveTextContent(/approval/i);
  });

  it("counts in Working days, or has no limit but the Window", async () => {
    await offered("Days leave");
    await offered("Unlimited leave");
    await addedPolicy("SM");
    open("/policies/SM");

    fireEvent.click(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Days leave: /,
      }),
    );
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "10.5" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Days leave: 10.5 days an Arrival, from the day to 1 year after/,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Unlimited leave: /,
      }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.click(
      form.getByRole("checkbox", { name: "No limit but the Window" }),
    );
    expect(form.queryByRole("spinbutton", { name: "Allowance" })).toBeNull();
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: "Unlimited leave: No limit but the Window, from the day to 1 year after, any number of Blocks",
      }),
    ).toBeInTheDocument();
  });

  it("refuses a Window that closes more than 18 years after, or not at all, and half weeks, saving nothing", async () => {
    await offered("Long leave");
    await addedPolicy("AD");
    open("/policies/AD");

    fireEvent.click(
      await (
        await grid("Andorra")
      ).findByRole("button", {
        name: /^Long leave: /,
      }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "2.5" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window closes" }), {
      target: { value: "19" },
    });
    await chooseOption(form, "Window closes in", "years");
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText("Give the Window’s close, at most 18 years after"),
    ).toBeVisible();
    expect(
      form.getByText("Give an Allowance in whole weeks, from 0 to 366"),
    ).toBeVisible();
    expect((await policies.policyAt("AD", null))?.entries).toEqual({});
  });

  it("notes where an Account Policy gives less than its Country's, and saves it all the same", async () => {
    const type = await offered("Lesser leave");
    const country = await addedPolicy("MC");
    await policies.setPolicyType(country.id, type.id, perArrival());
    await addedPolicy("MC", acme);
    open(`/policies/MC/${acme}`);

    const table = await grid("Acme Construction in Monaco");
    fireEvent.click(
      within(cells(table, "Lesser leave")[2]).getByRole("button", {
        name: /^Lesser leave: /,
      }),
    );
    const form = await dialog();
    expect(form.getByRole("radio", { name: /^Per Arrival/ })).toBeChecked();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "26" },
    });
    expect(
      form.getByText(
        "Less than Monaco gives: 26 weeks, not 52 weeks. Allowed, but is it meant?",
      ),
    ).toBeVisible();
    // In another unit, its amounts are said afresh instead.
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    expect(
      within(form.getByTestId("restating")).getByText(
        "Monaco gives 52 weeks an Arrival. Counted in days, this Policy says its own Allowance.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(52);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "26" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Acme Construction in Monaco")
      ).findByRole("button", {
        name: /^Lesser leave: 26 weeks an Arrival/,
      }),
    ).toBeInTheDocument();
  });

  it("replaces every setting of its Type, a Leave year's Allowance and carry-over too", async () => {
    const type = await offered(
      "Replaced leave",
      perYear(25, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      }),
    );
    const country = await addedPolicy("LU");
    await policies.setPolicyType(country.id, type.id, perArrival());
    open("/policies/LU");

    const [byDefault, inCountry] = cells(
      await grid("Luxembourg"),
      "Replaced leave",
    );
    expect(byDefault).toHaveTextContent("Up to 5 days carry over");
    expect(inCountry).toHaveTextContent(
      "52 weeks an ArrivalFrom 11 weeks before to 1 year after · up to 2 Blocks",
    );
    expect(inCountry).not.toHaveTextContent(/carr/);
  });

  it("is said in the Policy's Changes", async () => {
    const type = await offered("Changed arrival leave");
    const policy = await addedPolicy("MT");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perArrival({ allowance: null, mostBlocks: null }),
    );
    open("/policies/MT?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Changed arrival leaveNot set here → No limit but the Window, from 11 weeks before to 1 year after, any number of Blocks",
    );
  });

  it("isn't one Holidays may float into, and the page warns as it does for one that doesn't count", async () => {
    const type = await offered("Floated arrival leave");
    const country = await addedPolicy("CY");
    await policies.setHolidays(
      country.id,
      { kind: "floating", typeId: type.id },
      "2026-06-15",
    );
    const account = await addedPolicy("CY", acme);
    await policies.setPolicyType(account.id, type.id, perArrival());
    open(`/policies/CY/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Floated arrival leave, which counts per Arrival here, so they add nothing.",
    );
  });
});

describe("a Policy's Changes", () => {
  it("lists its own and every Type's, a cell's by its Type's name", async () => {
    const type = await offered("Chronicled leave");
    const policy = await addedPolicy("SB");
    await policies.setPolicyType(policy.id, type.id, perYear(12.5));
    open("/policies/SB?view=changes");

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    const [edited] = changes.getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Chronicled leaveNot set here → 12.5 days a year, approval in advance, no backdating, nothing carries over",
    );
    expect(
      changes.getByText("Type Chronicled leave", { exact: false }),
    ).toBeInTheDocument();
  });
});

describe("removing a Policy", () => {
  it("removes an empty one, adds it again, and shows both in its Changes", async () => {
    const policy = await addedPolicy("ZW");
    open("/policies/ZW");

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Zimbabwe’s Policy" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await grid("Zimbabwe");
    expect((await policies.policyAt("ZW", null))?.id).toBe(policy.id);

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    const kinds = changes
      .getAllByRole("listitem")
      .map((item) => item.querySelector("header")?.textContent ?? "");
    expect(kinds.slice(0, 3)).toEqual([
      "Added againAlice",
      "RemovedAlice",
      "AddedAlice",
    ]);
  });

  it("offers no Remove for a Policy that sets something", async () => {
    await addedPolicy("TO");
    const policy = (await policies.policyAt("TO", null))!;
    await policies.setLeaveYear(policy.id, { day: 1, month: 7 });
    open("/policies/TO");

    await grid("Tonga");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });
});

describe("a Policy's Holidays", () => {
  /** The Holidays cell in the grid named `name`. */
  const holidaysCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Holidays" })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("shows each layer's beside the Leave year, Fixed where none sets them, and where they come from", async () => {
    const type = await offered("Floated leave");
    const country = await addedPolicy("KE");
    await addedPolicy("KE", acme);
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open(`/policies/KE/${acme}`);

    const cells = await holidaysCells("Acme Construction in Kenya");
    expect(cells[0]).toHaveTextContent("Fixed");
    expect(cells[1]).toHaveTextContent("Floating into Floated leave");
    expect(
      within(cells[2]).getByRole("button", { name: /^Holidays: / }),
    ).toHaveAccessibleName("Holidays: Floating into Floated leave, from Kenya");
    expect(
      within(cells[0]).getByLabelText(
        "Holidays: Fixed, as no Policy sets them",
      ),
    ).toBeInTheDocument();
  });

  it("makes them Floating into a Type that counts, then Fixed, then leaves them to the layer above", async () => {
    await offered("Chosen leave");
    await offered("Sickish", { ...annual, counting: doesNotCount });
    await addedPolicy("TZ");
    open("/policies/TZ");

    fireEvent.click(
      await (
        await grid("Tanzania")
      ).findByRole("button", { name: /^Holidays: / }),
    );
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Floating/ }));
    const typeSelect = form.getByRole("combobox", { name: "Type" });
    fireEvent.click(typeSelect);
    fireEvent.keyDown(typeSelect, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"));
    // Only a Type that counts against an Entitlement is offered.
    expect(options.queryByRole("option", { name: "Sickish" })).toBeNull();
    fireEvent.click(options.getByRole("option", { name: "Chosen leave" }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const floating = await (
      await grid("Tanzania")
    ).findByRole("button", { name: "Holidays: Floating into Chosen leave" });
    fireEvent.click(floating);
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Fixed/ }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    fireEvent.click(
      await (
        await grid("Tanzania")
      ).findByRole("button", { name: "Holidays: Fixed" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(
      await (
        await grid("Tanzania")
      ).findByRole("button", {
        name: "Holidays: Fixed, as no Policy sets them",
      }),
    ).toBeInTheDocument();
    expect((await policies.policyAt("TZ", null))?.holidays).toBeNull();
  });

  it("refuses Floating without a Type, saving nothing", async () => {
    await addedPolicy("ZM");
    open("/policies/ZM");

    fireEvent.click(
      await (
        await grid("Zambia")
      ).findByRole("button", { name: /^Holidays: / }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Floating/ }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText("Choose the Type they’re added to"),
    ).toBeVisible();
    expect((await policies.policyAt("ZM", null))?.holidays).toBeNull();
  });

  it("warns when the Type they float into doesn't count in this Policy", async () => {
    const type = await offered("Withdrawable leave");
    const country = await addedPolicy("MW");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    const account = await addedPolicy("MW", acme);
    await policies.setPolicyType(account.id, type.id, {
      ...annual,
      counting: doesNotCount,
    });
    open(`/policies/MW/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Withdrawable leave, which doesn’t count against an Entitlement here, so they add nothing.",
    );
  });

  it("refuses Archiving the Type they float into, saying why", async () => {
    const type = await offered("Archivable leave");
    const country = await addedPolicy("LS");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/LS");

    fireEvent.click(
      await (
        await grid("Lesotho")
      ).findByRole("button", { name: "Archive Archivable leave" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The Lesotho Policy floats its Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
    expect(
      (await policies.listTypes()).find(({ id }) => id === type.id)?.archived,
    ).toBe(false);
  });

  it("names the first of several Policies floating into the Type, and how many more", async () => {
    const type = await offered("Doubly floated leave");
    for (const country of ["LR", "LY"] as const) {
      const policy = await addedPolicy(country);
      await policies.setHolidays(
        policy.id,
        { kind: "floating", typeId: type.id },
        "2026-06-15",
      );
    }
    open("/policies/LR");

    fireEvent.click(
      await (
        await grid("Liberia")
      ).findByRole("button", { name: "Archive Doubly floated leave" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The Liberia Policy and 1 more float their Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
  });

  it("refuses withdrawing the Type they float into, saying why", async () => {
    const type = await offered("Unwithdrawable leave");
    const country = await addedPolicy("KH");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/KH");

    fireEvent.click(
      await (
        await grid("Cambodia")
      ).findByRole("button", { name: /^Unwithdrawable leave: / }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Withdraw in Cambodia" }));

    expect(await form.findByRole("alert")).toHaveTextContent(
      "The Cambodia Policy floats its Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
  });

  it("offers no Remove for a Policy that sets only its Holidays", async () => {
    const policy = await addedPolicy("BW");
    await policies.setHolidays(policy.id, { kind: "fixed" }, "2026-06-15");
    open("/policies/BW");

    await grid("Botswana");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const type = await offered("Historic leave");
    const policy = await addedPolicy("NA");
    await policies.setHolidays(
      policy.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/NA?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "HolidaysFrom the layer above → Floating into Historic leave",
    );
  });
});

describe("a Policy's Timesheet", () => {
  /** The Timesheet cells in the grid named `name`. */
  const timesheetCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Timesheet" })
        .closest("tr")!,
    ).getAllByRole("cell");

  /** Opens the Timesheet cell of the grid named `name`. */
  const openTimesheet = async (name: string) =>
    fireEvent.click(
      await (await grid(name)).findByRole("button", { name: /^Timesheet: / }),
    );

  it("shows each layer's, Off from the Default, and where it comes from", async () => {
    const country = await addedPolicy("TT");
    await addedPolicy("TT", acme);
    await policies.setTimesheet(country.id, {
      state: "required",
      from: "2027-01-04",
    });
    open(`/policies/TT/${acme}`);

    const cells = await timesheetCells(
      "Acme Construction in Trinidad & Tobago",
    );
    expect(cells[0]).toHaveTextContent("Off");
    expect(cells[1]).toHaveTextContent("Required from 4 Jan 2027");
    expect(
      within(cells[2]).getByRole("button", { name: /^Timesheet: / }),
    ).toHaveAccessibleName(
      "Timesheet: Required from 4 Jan 2027, from Trinidad & Tobago",
    );
  });

  it("makes it Required from today, edits the date into the future, makes it Optional, then leaves it to the layer above", async () => {
    await addedPolicy("JM");
    open("/policies/JM");

    await openTimesheet("Jamaica");
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Required/ }));
    // The renderer's today.
    expect(form.getByLabelText("Applies from")).toHaveValue("2026-06-15");
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", {
        name: "Timesheet: Required from 15 Jun 2026",
      }),
    );
    form = await dialog();
    fireEvent.change(form.getByLabelText("Applies from"), {
      target: { value: "2027-02-01" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Required from 1 Feb 2027" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Optional/ }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Optional" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Off, from Default" }),
    ).toBeInTheDocument();
    expect((await policies.policyAt("JM", null))?.timesheet).toBeNull();
  });

  it("refuses Required without a date, saving nothing", async () => {
    await addedPolicy("BB");
    open("/policies/BB");

    await openTimesheet("Barbados");
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Required/ }));
    fireEvent.change(form.getByLabelText("Applies from"), {
      target: { value: "" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText("Give the date it applies from"),
    ).toBeVisible();
    expect((await policies.policyAt("BB", null))?.timesheet).toBeNull();
  });

  it("refuses an Account Policy a setting lower than its Country's, saving nothing", async () => {
    const country = await addedPolicy("BS");
    await policies.setTimesheet(country.id, { state: "optional" });
    await addedPolicy("BS", acme);
    open(`/policies/BS/${acme}`);

    await openTimesheet("Acme Construction in Bahamas");
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Off/ }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText(
        "An Account Policy may raise its Country’s Timesheet, never lower it",
      ),
    ).toBeVisible();
    expect((await policies.policyAt("BS", acme))?.timesheet).toBeNull();
  });

  it("offers no Remove for a Policy that sets only its Timesheet", async () => {
    const policy = await addedPolicy("BZ");
    await policies.setTimesheet(policy.id, { state: "off" });
    open("/policies/BZ");

    await grid("Belize");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const policy = await addedPolicy("GY");
    await policies.setTimesheet(policy.id, {
      state: "required",
      from: "2027-01-04",
    });
    open("/policies/GY?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "TimesheetFrom the layer above → Required from 4 Jan 2027",
    );
  });
});

describe("a Policy's Standard day", () => {
  /** The Standard day cells in the grid named `name`. */
  const standardDayCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Standard day" })
        .closest("tr")!,
    ).getAllByRole("cell");

  /** Opens the Standard day cell of the grid named `name`. */
  const openStandardDay = async (name: string) =>
    fireEvent.click(
      await (
        await grid(name)
      ).findByRole("button", { name: /^Standard day: / }),
    );

  it("shows each layer's under Leave year starts, 8h from the Default, bold where set and faint where inherited", async () => {
    const country = await addedPolicy("KI");
    await addedPolicy("KI", acme);
    await policies.setStandardDay(country.id, 450, "2026-06-15");
    open(`/policies/KI/${acme}`);

    const table = await grid("Acme Construction in Kiribati");
    const headers = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(headers.indexOf("Standard day")).toBe(
      headers.indexOf("Leave year starts") + 1,
    );
    const cells = await standardDayCells("Acme Construction in Kiribati");
    expect(cells[0]).toHaveTextContent("8hWithout a Working pattern");
    expect(cells[1]).toHaveTextContent("7h 30mWithout a Working pattern");
    expect(cells[1]!.firstElementChild).toHaveClass("font-medium");
    const own = within(cells[2]).getByRole("button", {
      name: /^Standard day: /,
    });
    expect(own).toHaveAccessibleName("Standard day: 7h 30m, from Kiribati");
    expect(own).toHaveClass("text-muted-foreground/70");
  });

  it("sets it in hours and minutes, saying nothing is Recounted where no Type counts in hours, then leaves it to the layer above when blank", async () => {
    await addedPolicy("TV");
    open("/policies/TV");

    await openStandardDay("Tuvalu");
    let form = await dialog();
    expect(form.getByText(/Default gives 8h/)).toBeVisible();
    expect(
      form.getByText(
        "No Type counts in hours here, so saving Recounts nothing.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "7" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    fireEvent.click(
      await (
        await grid("Tuvalu")
      ).findByRole("button", { name: "Standard day: 7h 30m" }),
    );
    expect((await policies.policyAt("TV", null))?.standardDay).toBe(450);
    form = await dialog();
    expect(form.getByLabelText("Hours")).toHaveValue(7);
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Tuvalu")
      ).findByRole("button", { name: "Standard day: 8h, from Default" }),
    ).toBeInTheDocument();
    expect((await policies.policyAt("TV", null))?.standardDay).toBeNull();
  });

  it("refuses nothing at all, more than 24h, and minutes past 59, saving nothing", async () => {
    await addedPolicy("NR");
    open("/policies/NR");

    await openStandardDay("Nauru");
    const form = await dialog();
    for (const [hours, minutes] of [
      ["0", "0"],
      ["24", "1"],
      ["7", "60"],
      ["7.5", ""],
    ] as const) {
      fireEvent.change(form.getByLabelText("Hours"), {
        target: { value: hours },
      });
      fireEvent.change(form.getByLabelText("Minutes"), {
        target: { value: minutes },
      });
      fireEvent.click(form.getByRole("button", { name: "Save" }));

      expect(
        await form.findByText(
          "Give whole hours and minutes, more than 0 and at most 24h",
        ),
      ).toBeVisible();
    }
    expect((await policies.policyAt("NR", null))?.standardDay).toBeNull();
  });

  it("is never blank on the Default", async () => {
    open("/policies/default");

    await openStandardDay("Default");
    const form = await dialog();
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText("The Default Policy always has a Standard day"),
    ).toBeVisible();
    expect((await policies.defaultPolicy()).standardDay).toBe(480);
  });

  it("offers no Remove for a Policy that sets only its Standard day", async () => {
    const policy = await addedPolicy("FM");
    await policies.setStandardDay(policy.id, 420, "2026-06-15");
    open("/policies/FM");

    await grid("Micronesia");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const policy = await addedPolicy("MH");
    await policies.setStandardDay(policy.id, 450, "2026-06-15");
    open("/policies/MH?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Standard dayFrom the layer above → 7h 30m",
    );
  });
});

describe("a Type's unit", () => {
  /** The Type named `name`'s button in the grid named `policy`. */
  const typeButton = async (policy: string, name: string) =>
    (await grid(policy)).findByRole("button", {
      name: new RegExp(`^${name}: `),
    });

  it("is chosen in the Type's dialog, Days or Hours, each with its hint, and Weeks too for a Type counted per Arrival", async () => {
    await offered("Unit choice leave");
    await addedPolicy("GL");
    open("/policies/GL");

    fireEvent.click(await typeButton("Greenland", "Unit choice leave"));
    const form = await dialog();
    const counted = within(form.getByRole("group", { name: "Counted in" }));
    expect(
      counted.getByRole("radio", { name: /^As the layers above: Days/ }),
    ).toBeChecked();
    expect(counted.getByRole("radio", { name: /^Days/ })).not.toBeChecked();
    expect(
      counted.getByText("Every Working day costs 1, a Half day 0.5"),
    ).toBeVisible();
    expect(
      counted.getByText(
        "A Working day costs its length that date, a Half day half",
      ),
    ).toBeVisible();
    expect(counted.queryByRole("radio", { name: /^Weeks/ })).toBeNull();

    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));

    expect(counted.getByRole("radio", { name: /^Weeks/ })).toBeChecked();
    expect(counted.getAllByRole("radio")).toHaveLength(3);
  });

  it("is left to the layers above unless chosen, and set where chosen, days included", async () => {
    const type = await offered("Unit left leave");
    await addedPolicy("PW");
    open("/policies/PW");

    fireEvent.click(await typeButton("Palau", "Unit left leave"));
    let form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    const left = {
      ...annual,
      counting: { ...annual.counting, proRate: true },
    } as const;
    await waitFor(async () =>
      expect((await policies.policyAt("PW", null))?.entries[type.id]).toEqual(
        left,
      ),
    );

    fireEvent.click(await typeButton("Palau", "Unit left leave"));
    form = await dialog();
    expect(
      form.getByRole("radio", { name: /^As the layers above: Days/ }),
    ).toBeChecked();
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await waitFor(async () =>
      expect((await policies.policyAt("PW", null))?.entries[type.id]).toEqual({
        ...left,
        counting: { ...left.counting, unit: "days" },
      }),
    );
  });

  it("restates the Default's own Allowance and Carry-over cap in an amber box when its unit changes", async () => {
    await offered(
      "Default restated leave",
      perYear(20, { ...noCarryOver, tiers: [{ cap: 4, expiryMonths: 3 }] }),
    );
    open("/policies/default");

    fireEvent.click(await typeButton("Default", "Default restated leave"));
    const form = await dialog();
    expect(
      form.queryByRole("radio", { name: /^As the layers above/ }),
    ).toBeNull();
    expect(form.queryByTestId("restating")).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));

    const restating = within(form.getByTestId("restating"));
    expect(
      restating.getByText(
        "Now it gives 20 days a year, carrying over up to 4 days. Counted in hours, it says its Allowance and Carry-over cap afresh.",
      ),
    ).toBeVisible();
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(null);
    expect(
      restating.getByRole("button", { name: "Use 160h (20 days × 8h)" }),
    ).toBeVisible();
    expect(restating.getByRole("button", { name: "Use 32h" })).toBeVisible();
  });

  it("restates the Allowance and Carry-over cap in an amber box where it differs from the layers above, refusing to save until both are given", async () => {
    await offered(
      "Restated leave",
      perYear(25, { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: 3 }] }),
    );
    const policy = await addedPolicy("FO");
    await policies.setStandardDay(policy.id, 450, "2026-06-15");
    open("/policies/FO");

    fireEvent.click(await typeButton("Faroe Islands", "Restated leave"));
    const form = await dialog();
    expect(form.queryByTestId("restating")).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));

    const restating = within(form.getByTestId("restating"));
    expect(form.getByTestId("restating")).toHaveClass("border-amber-300");
    expect(
      restating.getByText(
        "Default gives 25 days a year, carrying over up to 5 days. Counted in hours, this Policy says its own Allowance and Carry-over cap.",
      ),
    ).toBeVisible();
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(null);
    expect(
      restating.getByRole("spinbutton", { name: "Most carried over, hours" }),
    ).toHaveValue(null);
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText(/^Give an Allowance in whole hours and minutes/),
    ).toBeVisible();
    expect(
      form.getByText(/^Give the most carried over in whole hours and minutes/),
    ).toBeVisible();
    expect((await policies.policyAt("FO", null))?.entries).toEqual({});

    fireEvent.click(
      restating.getByRole("button", {
        name: "Use 187h 30m (25 days × 7h 30m)",
      }),
    );
    fireEvent.click(restating.getByRole("button", { name: "Use 37h 30m" }));
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(187);
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, minutes" }),
    ).toHaveValue(30);
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Faroe Islands")
    ).findByRole("button", {
      name: "Restated leave: 187h 30m a year, approval in advance, no backdating, up to 37h 30m carry over, for 3 months",
    });
    expect(set).toHaveTextContent("187h 30m a year");
    expect(set).toHaveTextContent("Up to 37h 30m carry over, for 3 months");
  });

  it("has a layer counting in another unit state each of its Tiers' caps", async () => {
    await offered(
      "Restated tiers",
      perYear(25, {
        ...noCarryOver,
        tiers: [
          { cap: 20, expiryMonths: 6 },
          { cap: 5, expiryMonths: 60 },
        ],
      }),
    );
    await addedPolicy("BG");
    open("/policies/BG");

    fireEvent.click(await typeButton("Bulgaria", "Restated tiers"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    const secondCap = form.getByRole("spinbutton", {
      name: "Most carried over in the second Tier, hours",
    });
    expect(secondCap).toHaveValue(null);
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Allowance, hours" }),
      { target: { value: "200" } },
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most carried over, hours" }),
      { target: { value: "160" } },
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByText(
        /^Give the most carried over in whole hours and minutes/,
      ),
    ).toBeVisible();
    expect((await policies.policyAt("BG", null))?.entries).toEqual({});

    fireEvent.change(secondCap, { target: { value: "40" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    // The open dialog hides the grid. On a loaded CI runner this save and
    // the page's reload outlasted the shared wait (vitest.setup.ts), so the
    // close gets longer, and the test room for it (below).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 15_000,
    });
    expect(
      await (
        await grid("Bulgaria")
      ).findByRole("button", {
        name: "Restated tiers: 200h a year, approval in advance, no backdating, up to 160h for 6 months, then up to 40h for 60 months",
      }),
    ).toBeVisible();
  }, 30_000);

  it("goes back to the layer above's amounts when its unit is chosen again", async () => {
    await offered("Changed back leave");
    await addedPolicy("GI");
    open("/policies/GI");

    fireEvent.click(await typeButton("Gibraltar", "Changed back leave"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));

    expect(form.queryByTestId("restating")).toBeNull();
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(25);
  });
});

describe("a Policy's Full-time week", () => {
  /** The Full-time week cells in the grid named `name`. */
  const fullTimeCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Full-time week" })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("offers no Remove for a Policy that sets only its Full-time week", async () => {
    const policy = await addedPolicy("VU");
    await policies.setFullTimeWeek(policy.id, { days: 5, minutes: 2250 });
    open("/policies/VU");

    await grid("Vanuatu");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("shows each layer's under Standard day, the Working week × Standard day where no Policy sets it", async () => {
    const country = await addedPolicy("WF");
    await addedPolicy("WF", acme);
    await policies.setStandardDay(country.id, 450, "2026-06-15");
    await policies.setFullTimeWeek(country.id, { days: 5, minutes: 2250 });
    open(`/policies/WF/${acme}`);

    const name = "Acme Construction in Wallis & Futuna";
    const table = await grid(name);
    const headers = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(headers.indexOf("Full-time week")).toBe(
      headers.indexOf("Standard day") + 1,
    );
    const cells = await fullTimeCells(name);
    expect(cells[0]).toHaveTextContent("Working week × 8h");
    expect(cells[1]).toHaveTextContent("5 days, 37h 30m");
    expect(cells[1]!.firstElementChild).toHaveClass("font-medium");
    expect(
      within(cells[2]).getByRole("button", { name: /^Full-time week: / }),
    ).toHaveAccessibleName(
      "Full-time week: 5 days, 37h 30m, from Wallis & Futuna",
    );
  });

  it("is set as days and hours a week together, saying Allowances move at once, and left to the layer above when both are blank", async () => {
    await addedPolicy("PN");
    open("/policies/PN");

    fireEvent.click(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", { name: "Full-time week: Working week × 8h" }),
    );
    let form = await dialog();
    expect(
      form.getByText(/Allowances pro-rated by Working pattern move at once/),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Days a week"), {
      target: { value: "4" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(
        "Give both: 1 to 7 days a week, and more than 0 hours, at most 24h a day",
      ),
    ).toBeVisible();

    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "32" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    fireEvent.click(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", { name: "Full-time week: 4 days, 32h" }),
    );
    expect((await policies.policyAt("PN", null))?.fullTimeWeek).toEqual({
      days: 4,
      minutes: 1920,
    });

    form = await dialog();
    fireEvent.change(form.getByLabelText("Days a week"), {
      target: { value: "" },
    });
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), { target: { value: "" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", {
        name: "Full-time week: Working week × 8h",
      }),
    ).toBeInTheDocument();
    expect((await policies.policyAt("PN", null))?.fullTimeWeek).toBeNull();
  });
});

describe("a Type's Pro-rate setting", () => {
  /** The Type named `name`'s button in the grid named `policy`. */
  const typeButton = async (policy: string, name: string) =>
    (await grid(policy)).findByRole("button", {
      name: new RegExp(`^${name}: `),
    });

  it("is a checkbox in the Type's dialog, on by default, with a part-time Worker's share worked out, and the cell says so", async () => {
    await offered("Pro-rated leave");
    await addedPolicy("NU");
    open("/policies/NU");

    const button = await typeButton("Niue", "Pro-rated leave");
    expect(button).toHaveTextContent("Pro-rated by Working pattern");
    fireEvent.click(button);
    const form = await dialog();
    const checkbox = form.getByRole("checkbox", {
      name: "Pro-rate by Working pattern",
    });
    expect(checkbox).toBeChecked();
    expect(
      form.getByText(
        "Against the Full-time week (Working week × 8h): a Worker on Mon–Thu, 7h 30m a day, where the Working week is Monday to Friday, gets 20 days of 25 days.",
      ),
    ).toBeVisible();

    fireEvent.click(checkbox);
    expect(
      form.getByText(
        "Every Worker gets the whole Allowance, whatever their Working pattern.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Niue")
      ).findByRole("button", { name: /^Pro-rated leave: .*not pro-rated/ }),
    ).toHaveTextContent("Not pro-rated");
    const types = await policies.listTypes();
    const id = types.find(({ name }) => name === "Pro-rated leave")!.id;
    const entry = (await policies.policyAt("NU", null))?.entries[id];
    expect(entry !== "withdrawn" && entry?.counting).toMatchObject({
      per: "leaveYear",
      proRate: false,
    });
  });

  it("is not offered for a Type counted per Arrival", async () => {
    await offered("Arrival only leave");
    await addedPolicy("TK");
    open("/policies/TK");

    fireEvent.click(await typeButton("Tokelau", "Arrival only leave"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(
      form.queryByRole("checkbox", { name: "Pro-rate by Working pattern" }),
    ).toBeNull();
  });
});
