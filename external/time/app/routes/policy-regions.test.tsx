import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { contextOf, location, renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { action } from "./policy";

// Region Policies' pages (ADR 0121). Each case uses its own Countries and
// Types, so none clashes with another's.

const { data, alice, policies, entitlements, open, offered, addedPolicy } =
  await policyPages();

const acme = seededAccount("Acme Construction");

/** The list of Policies down the side. */
const list = async () =>
  within(await screen.findByRole("navigation", { name: "Policies list" }));

/** Opens Add a Policy and picks `country` and one of its Regions. */
async function adding(country: string, noun: string, region: string) {
  open("/policies/default");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("combobox", { name: "Country" }));
  fireEvent.click(await screen.findByRole("option", { name: country }));
  fireEvent.click(form.getByRole("combobox", { name: noun }));
  fireEvent.click(await screen.findByRole("option", { name: region }));
  return form;
}

describe("a Region Policy", () => {
  it("is added from Add a Policy, with its Country's, and opens at its own address on its own stack", async () => {
    const form = await adding("Canada", "Province or territory", "Ontario");
    await press(form, "Add");

    await waitFor(() => expect(location()).toBe("/policies/CA/regions/CA-ON"));
    const table = await grid("Ontario");
    expect(
      table.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toEqual([
      "Setting",
      "DefaultOpen to change",
      "CanadaOpen to change",
      "OntarioThis Policy: click a cell to change it",
    ]);
    expect(
      await policies.policyAt({
        country: "CA",
        region: "CA-ON",
        accountId: null,
      }),
    ).toBeDefined();
  });

  it("goes to its address in capitals, and finds no Region that isn't the Country's", async () => {
    await addedPolicy("AU", null, "AU-NSW");
    open("/policies/au/regions/au-nsw");
    await waitFor(() => expect(location()).toBe("/policies/AU/regions/AU-NSW"));
    expect(await grid("New South Wales")).toBeTruthy();
    cleanup();

    open("/policies/AU/regions/US-CA");
    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeInTheDocument();
  });

  it("is listed by its name under its Country, and found by either's", async () => {
    await addedPolicy("IN", acme);
    await addedPolicy("IN", null, "IN-KA");
    await addedPolicy("FI");
    open("/policies/default");
    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search Policies" }),
      { target: { value: "karnat" } },
    );

    await waitFor(async () =>
      expect(
        (await list()).queryByRole("link", { name: /^Default/ }),
      ).toBeNull(),
    );
    const region = (await list()).getByRole("link", { name: /^Karnataka, / });
    expect(region).toHaveAttribute("href", "/policies/IN/regions/IN-KA");
    const links = within((await list()).getByRole("list")).getAllByRole("link");
    expect(
      links.map((link) => link.getAttribute("aria-label")?.split(",")[0]),
    ).toEqual(["India", "Karnataka"]);
  });

  it("sets a Type its own way, withdraws it, hands it back, and is removed and revived", async () => {
    const type = await offered("Region edited leave");
    await addedPolicy("BR", null, "BR-SP");
    open("/policies/BR/regions/BR-SP");

    const cell = async (name: RegExp) =>
      (await grid("São Paulo")).findByRole("button", { name });
    fireEvent.click(await cell(/^Region edited leave: 25 days/));
    const form = await dialog();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    await press(form, "Save");
    fireEvent.click(await cell(/^Region edited leave: 30 days/));
    await press(await dialog(), "Withdraw in São Paulo");
    fireEvent.click(await cell(/^Region edited leave: Withdrawn/i));
    await press(await dialog(), "Use Default");
    await cell(/^Region edited leave: 25 days/);

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove São Paulo’s Policy" }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "No Policy for São Paulo yet",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await grid("São Paulo");
    cleanup();

    open("/policies/BR/regions/BR-SP?view=changes");
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    expect(changes.getByText("Added again")).toBeInTheDocument();
    expect(type.name).toBeTruthy();
  });

  it("is set up in the wizard under its Country's, where a Type may be withdrawn", async () => {
    const kept = await offered("Region wizard leave");
    const dropped = await offered("Region dropped leave");
    const mexico = await addedPolicy("MX");
    await policies.setPolicyType(mexico.id, kept.id, perYear(12), setUpDay);
    const form = await adding("Mexico", "State", "Jalisco");
    await press(form, "Set it up…");

    const wizard = await dialog();
    await wizard.findByRole("heading", { name: "Set up the Jalisco Policy" });
    await press(wizard, "Next");
    await press(wizard, "Next");
    const row = (name: string) =>
      within(wizard.getByRole("listitem", { name }));
    expect(row(kept.name).getByText(/^Mexico: 12 days a year/)).toBeVisible();
    fireEvent.click(
      row(dropped.name).getByRole("button", { name: "Withdraw" }),
    );
    fireEvent.click(row(kept.name).getByRole("button", { name: "Change" }));
    const own = `${kept.name} in Jalisco`;
    const settings = within(await screen.findByRole("dialog", { name: own }));
    fireEvent.change(settings.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "14" },
    });
    await press(settings, "Done");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: own })).toBeNull(),
    );
    await press(wizard, "Next");
    await press(wizard, "Next");
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/MX/regions/MX-JAL"));
    expect(
      (
        await policies.policyAt({
          country: "MX",
          region: "MX-JAL",
          accountId: null,
        })
      )?.entries,
    ).toMatchObject({
      [kept.id]: perYear(14),
      [dropped.id]: "withdrawn",
    });
    expect(
      (
        await policies.policyAt({
          country: "MX",
          region: null,
          accountId: null,
        })
      )?.entries,
    ).toEqual({
      [kept.id]: perYear(12),
    });
  });
});

describe("the Accounts a Region Policy doesn't reach", () => {
  const cobalt = seededAccount("Cobalt Facilities");

  it("are listed before one is added, from Add a Policy and at its own address", async () => {
    const sick = await offered("Listed sick leave");
    const own = await addedPolicy("MY", acme);
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    await addedPolicy("MY", cobalt);

    const form = await adding("Malaysia", "Region", "Johor");
    const said =
      "Whatever it says of these Types won’t reach the Workers of these Accounts, whose Policies for all of Malaysia set them:Acme Construction: Listed sick leave";
    expect(
      form.getByRole("note", { name: "Accounts it won’t reach" }),
    ).toHaveTextContent(said);
    cleanup();

    open("/policies/MY/regions/MY-01");
    expect(
      await screen.findByRole("note", { name: "Accounts it won’t reach" }),
    ).toHaveTextContent(said);
  });

  it("are said of a Type before it's set there, in its dialog and in its Steps'", async () => {
    const sick = await offered("Dialog sick leave");
    const other = await offered("Dialog other leave");
    const own = await addedPolicy("NG", acme);
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    await addedPolicy("NG", null, "NG-LA");
    open("/policies/NG/regions/NG-LA");
    const table = await grid("Lagos");
    const note = () =>
      within(screen.getByRole("dialog")).queryByRole("note", {
        name: "Accounts it won’t reach",
      });

    fireEvent.click(
      table.getByRole("button", { name: /^Dialog sick leave: / }),
    );
    const said =
      "Setting it here won’t reach the Workers of Acme Construction: its own Policy sets this Type for the whole Country.";
    await dialog();
    expect(note()).toHaveTextContent(said);
    await press(await dialog(), "Cancel");

    fireEvent.click(
      table.getByRole("button", { name: /^Dialog sick leave’s Steps/ }),
    );
    await dialog();
    expect(note()).toHaveTextContent(said);
    await press(await dialog(), "Cancel");

    fireEvent.click(
      table.getByRole("button", { name: new RegExp(`^${other.name}: `) }),
    );
    await dialog();
    expect(note()).toBeNull();
  });

  it("are said in the wizard of each Type, and of those it sets as it's reviewed", async () => {
    const sick = await offered("Reviewed sick leave");
    const kept = await offered("Reviewed kept leave");
    const own = await addedPolicy("AR", acme);
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    await policies.setPolicyType(own.id, kept.id, perYear(3), setUpDay);
    await press(await adding("Argentina", "Province", "Salta"), "Set it up…");

    const wizard = await dialog();
    await press(wizard, "Next");
    await press(wizard, "Next");
    const row = within(wizard.getByRole("listitem", { name: sick.name }));
    expect(row.getByRole("note")).toHaveTextContent(/Acme Construction/);
    fireEvent.click(row.getByRole("button", { name: "Withdraw" }));
    await press(wizard, "Next");
    await press(wizard, "Next");

    expect(
      wizard.getByRole("note", { name: "Accounts it won’t reach" }),
    ).toHaveTextContent(
      "The Workers of these Accounts keep these Types as their own Policies for all of Argentina have them:Acme Construction: Reviewed sick leave",
    );
  });

  it("are said on both Policies' pages once both set a Type, and no more once one hands it back", async () => {
    const sick = await offered("Hidden sick leave");
    const own = await addedPolicy("ZA", acme);
    const region = await addedPolicy("ZA", null, "ZA-WC");
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    await policies.setPolicyType(region.id, sick.id, perYear(5), setUpDay);

    const hidden = async (url: string, name: string) => {
      open(url);
      await grid(name);
      const note = screen.queryByRole("note", { name: "Hidden Types" });
      const said = note && {
        text: note.textContent,
        href: within(note).getByRole("link").getAttribute("href"),
      };
      cleanup();
      return said;
    };
    const regions = ["/policies/ZA/regions/ZA-WC", "Western Cape"] as const;
    const accounts = [
      `/policies/ZA/${acme}`,
      "Acme Construction in South Africa",
    ] as const;
    expect(await hidden(...regions)).toEqual({
      text: "These Accounts’ Policies set Types this one sets too, so what it says of them doesn’t reach their Workers in Western Cape:Acme Construction in South Africa: Hidden sick leave",
      href: accounts[0],
    });
    expect(await hidden(...accounts)).toEqual({
      text: "This Policy sets Types these Policies set too, so its Workers there don’t get what those say of them. Check it gives them no less:Western Cape: Hidden sick leave",
      href: regions[0],
    });
    expect(await hidden("/policies/ZA", "South Africa")).toBeNull();

    await policies.clearPolicyType(own.id, sick.id, "2026-06-15");
    expect(await hidden(...regions)).toBeNull();
    expect(await hidden(...accounts)).toBeNull();
  });
});

describe("the Workers with no Region", () => {
  it("are listed where their Country has a Region Policy, each opening in Worker", async () => {
    const chileans = (
      await policies.workersUnder({
        country: "CL",
        region: null,
        accountId: null,
      })
    ).workers.filter(({ region }) => region === null);
    expect(chileans.length).toBeGreaterThan(0);
    await addedPolicy("CL", null, "CL-RM");
    renderAt("/policies/default", data, {
      email: alice.email,
      policies,
      entitlements,
      shellOrigin: "https://poc.localhost",
    });
    fireEvent.click(
      await (
        await list()
      ).findByRole("link", { name: /^Workers with no Region, \d+$/ }),
    );

    await waitFor(() => expect(location()).toBe("/policies/no-region"));
    const workers = within(
      await screen.findByRole("list", { name: "Workers with no Region" }),
    );
    for (const { id, name } of chileans) {
      expect(workers.getByRole("link", { name })).toHaveAttribute(
        "href",
        expect.stringContaining(`/workers/${id}`),
      );
    }
  });
});

describe("who may open or add a Region Policy", () => {
  it.each(["/policies/KZ/regions/KZ-ALA", "/policies/no-region"])(
    "is Not permitted to anyone but an Administrator, at %s",
    async (url) => {
      renderAt(url, data, {
        email: "tomhughes@recipher.co.uk",
        grants: {},
        policies,
      });
      expect(
        await screen.findByRole("heading", { name: /not permitted/i }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    { intent: "add-policy" },
    {
      intent: "add-policy",
      setup: JSON.stringify({
        leaveYear: null,
        holidays: null,
        timesheet: null,
        entries: {},
        inheritedUnits: {},
      }),
    },
    { intent: "remove-policy" },
  ])("refuses $intent from anyone else, writing nothing", async (fields) => {
    const params = { country: "KE", region: "KE-30" };
    const request = new Request("http://time.test/policies/KE/regions/KE-30", {
      method: "POST",
      body: new URLSearchParams(fields as Record<string, string>),
    });
    await expect(
      action({
        request,
        params,
        context: contextOf(data, { grants: {}, policies }),
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(
      await policies.policyAt({
        country: "KE",
        region: "KE-30",
        accountId: null,
      }),
    ).toBeUndefined();
  });
});
