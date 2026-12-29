import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { addDays } from "../lib/days";
import { noCarryOver } from "../lib/policies";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { toolFixtures } from "../test/tool-fixtures";
import { setUpDay } from "../test/set-up-day.ts";

// An Account's Policy for one Region (ADR 0121). Each case uses its own
// Countries and Types, so none clashes with another's.

const { data, policies, open, offered, addedPolicy } = await policyPages();

const acme = seededAccount("Acme Construction");

/** Opens Add a Policy and picks `country`, one of its Regions, if given, and Acme. */
async function adding(country: string, noun: string, region?: string) {
  open("/policies/default");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("combobox", { name: "Country" }));
  fireEvent.click(await screen.findByRole("option", { name: country }));
  if (region) {
    fireEvent.click(form.getByRole("combobox", { name: noun }));
    fireEvent.click(await screen.findByRole("option", { name: region }));
  }
  const account = form.getByRole("combobox", { name: "Account" });
  fireEvent.keyDown(account, { key: "Enter" });
  fireEvent.click(
    await screen.findByRole("option", { name: "Acme Construction" }),
  );
  return form;
}

const columns = (table: Awaited<ReturnType<typeof grid>>) =>
  table
    .getAllByRole("columnheader")
    .slice(1)
    .map((cell) => cell.textContent.replace(/(Open to|This Policy).*$/, ""));

describe("an Account's Policy for one Region", () => {
  it("is added from Add a Policy where the Account has none for the Country, which it still hasn't", async () => {
    await press(
      await adding("Canada", "Province or territory", "Ontario"),
      "Add",
    );

    await waitFor(() =>
      expect(location()).toBe(`/policies/CA/regions/CA-ON/${acme}`),
    );
    expect(columns(await grid("Acme Construction in Ontario"))).toEqual([
      "Default",
      "Canada",
      "Acme Construction in Ontario",
    ]);
    expect(
      await policies.policyAt({
        country: "CA",
        region: "CA-ON",
        accountId: acme,
      }),
    ).toBeDefined();
    expect(
      await policies.policyAt({ country: "CA", region: null, accountId: acme }),
    ).toBeUndefined();
    expect(
      await policies.policyAt({
        country: "CA",
        region: "CA-ON",
        accountId: null,
      }),
    ).toBeUndefined();
  });

  it("is listed under its Account's, found by its Region's name, and shows every layer above it", async () => {
    await addedPolicy("IN", null, "IN-KA");
    await addedPolicy("IN", acme, "IN-KA");
    await addedPolicy("IN", acme);
    open(`/policies/IN/regions/IN-KA/${acme}`);
    expect(columns(await grid("Acme Construction in Karnataka"))).toEqual([
      "Default",
      "India",
      "Karnataka",
      "Acme Construction in India",
      "Acme Construction in Karnataka",
    ]);

    fireEvent.change(screen.getByRole("searchbox", { name: /Policies/ }), {
      target: { value: "karnat" },
    });
    const list = within(
      screen.getByRole("navigation", { name: "Policies list" }),
    );
    await waitFor(() =>
      expect(
        within(list.getByRole("list"))
          .getAllByRole("link")
          .map((link) => link.getAttribute("aria-label")?.split(",")[0]),
      ).toEqual([
        "India",
        "Acme Construction",
        "Acme Construction in Karnataka",
        "Karnataka",
      ]),
    );
  });

  it("opens from its Region Policy's page", async () => {
    await addedPolicy("AU", null, "AU-NSW");
    await addedPolicy("AU", acme, "AU-NSW");
    open("/policies/AU/regions/AU-NSW");
    await grid("New South Wales");
    const accounts = within(
      screen.getByRole("region", {
        name: "Accounts with a Policy of their own here",
      }),
    );
    expect(
      accounts.getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute("href", `/policies/AU/regions/AU-NSW/${acme}`);
  });

  it("sets a Type its own way, never withdraws it, hands it back, and is removed and revived", async () => {
    await offered("Account region leave");
    await addedPolicy("BR", acme, "BR-SP");
    open(`/policies/BR/regions/BR-SP/${acme}`);
    const name = "Acme Construction in São Paulo";
    const cell = async (said: RegExp) =>
      (await grid(name)).findByRole("button", { name: said });

    fireEvent.click(await cell(/^Account region leave: 25 days/));
    const form = await dialog();
    expect(form.queryByRole("button", { name: /^Withdraw/ })).toBeNull();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    await press(form, "Save");
    fireEvent.click(await cell(/^Account region leave: 30 days/));
    await press(await dialog(), "Use Default");
    await cell(/^Account region leave: 25 days/);

    fireEvent.click(
      await screen.findByRole("button", { name: `Remove ${name}’s Policy` }),
    );
    await screen.findByRole("heading", { name: `No Policy for ${name} yet` });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await grid(name);
    cleanup();

    open(`/policies/BR/regions/BR-SP/${acme}?view=changes`);
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    expect(changes.getByText("Added again")).toBeInTheDocument();
  });

  it("is set up in the wizard on what its Region's and its Account's for the Country come to, withdrawing nothing", async () => {
    const regions = await offered("Wizard region leave");
    const accounts = await offered("Wizard account leave");
    const region = await addedPolicy("MX", null, "MX-JAL");
    await policies.setPolicyType(region.id, regions.id, perYear(12), setUpDay);
    await policies.setPolicyType(region.id, accounts.id, perYear(13), setUpDay);
    const own = await addedPolicy("MX", acme);
    await policies.setPolicyType(own.id, accounts.id, perYear(3), setUpDay);
    await press(await adding("Mexico", "State", "Jalisco"), "Set it up…");

    const wizard = await dialog();
    await wizard.findByRole("heading", {
      name: "Set up the Acme Construction in Jalisco Policy",
    });
    expect(
      await wizard.findByText(
        /^Everything starts as Jalisco and Acme Construction in Mexico’s\./,
      ),
    ).toBeVisible();
    await press(wizard, "Next");
    await press(wizard, "Next");
    const row = (name: string) =>
      within(wizard.getByRole("listitem", { name }));
    expect(
      row(regions.name).getByText(/^Jalisco: 12 days a year/),
    ).toBeVisible();
    expect(
      row(accounts.name).getByText(
        /^Acme Construction in Mexico: 3 days a year/,
      ),
    ).toBeVisible();
    expect(
      row(accounts.name).getByRole("button", { name: "Withdraw" }),
    ).toBeDisabled();
    fireEvent.click(row(accounts.name).getByRole("button", { name: "Change" }));
    const title = `${accounts.name} in Acme Construction in Jalisco`;
    const settings = within(await screen.findByRole("dialog", { name: title }));
    fireEvent.change(settings.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "14" },
    });
    await press(settings, "Done");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: title })).toBeNull(),
    );
    await press(wizard, "Next");
    await press(wizard, "Next");
    await press(wizard, "Add Policy");

    await waitFor(() =>
      expect(location()).toBe(`/policies/MX/regions/MX-JAL/${acme}`),
    );
    expect(
      (
        await policies.policyAt({
          country: "MX",
          region: "MX-JAL",
          accountId: acme,
        })
      )?.entries,
    ).toMatchObject({ [accounts.id]: perYear(14) });
    expect(
      (
        await policies.policyAt({
          country: "MX",
          region: null,
          accountId: acme,
        })
      )?.entries,
    ).toEqual({
      [accounts.id]: perYear(3),
    });
  });

  it("isn't set up over one added since its wizard was offered, which it says", async () => {
    const form = await adding("Argentina", "Province", "Salta");
    const since = await addedPolicy("AR", acme, "AR-A");
    await policies.setTimesheet(since.id, { state: "optional" });
    await press(form, "Set it up…");

    const wizard = await dialog();
    for (let step = 1; step < 5; step++) {
      await waitFor(() =>
        expect(wizard.getByRole("button", { name: "Next" })).toBeEnabled(),
      );
      await press(wizard, "Next");
    }
    await press(wizard, "Add Policy");
    expect(
      await wizard.findByText(/^There’s a Policy there already/),
    ).toBeVisible();
  });

  it("ends the notes that its Account hides the Region's rules, for the Types it sets", async () => {
    const sick = await offered("Noted sick leave");
    const own = await addedPolicy("ZA", acme);
    const region = await addedPolicy("ZA", null, "ZA-WC");
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    await policies.setPolicyType(region.id, sick.id, perYear(5), setUpDay);
    const pages = [
      ["/policies/ZA/regions/ZA-WC", "Western Cape"],
      [`/policies/ZA/${acme}`, "Acme Construction in South Africa"],
    ] as const;
    const noted = async () => {
      const notes = [];
      for (const [url, name] of pages) {
        open(url);
        await grid(name);
        notes.push(screen.queryByRole("note", { name: "Hidden Types" }));
        cleanup();
      }
      return notes.map((note) => note !== null);
    };

    const inRegion = await addedPolicy("ZA", acme, "ZA-WC");
    expect(await noted()).toEqual([true, true]);
    await policies.setPolicyType(inRegion.id, sick.id, perYear(5), setUpDay);
    expect(await noted()).toEqual([false, false]);
  });

  it("is Not permitted to anyone but an Administrator", async () => {
    renderAt(`/policies/KZ/regions/KZ-ALA/${acme}`, data, {
      email: "tomhughes@recipher.co.uk",
      grants: {},
      policies,
    });
    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
  });
});

describe("an Account's Policies set up where a Region's counts in calendar days", () => {
  it("say whose Time off they count again, the Account's for the whole Country and for the Region", async () => {
    const calendarDays = await offered("Calendar region leave");
    const counting = (unit: "days" | "calendarDays") => ({
      approval: false,
      backdating: "unlimited" as const,
      counting: {
        per: "leaveYear" as const,
        unit,
        allowance: 30,
        carryOver: noCarryOver,
      },
    });
    const { id: base } = await policies.defaultPolicy();
    await policies.setPolicyType(
      base,
      calendarDays.id,
      counting("days"),
      setUpDay,
    );
    const region = await addedPolicy("ID", null, "ID-JW");
    await policies.setPolicyType(
      region.id,
      calendarDays.id,
      counting("calendarDays"),
      setUpDay,
    );
    // Friday to Monday next August, for a Worker of Acme's there.
    const team = await toolFixtures();
    const august = new Date().getUTCFullYear() + 1;
    const friday = Array.from(
      { length: 7 },
      (_, day) => `${august}-08-0${day + 1}`,
    ).find((date) => new Date(date).getUTCDay() === 5)!;
    const worker = await team.aWorker();
    await team.db
      .updateTable("workerCopies")
      .set({ country: "ID", region: "ID-JW", accountId: acme })
      .where("id", "=", worker.id)
      .execute();
    await team.added(
      worker,
      {
        typeId: calendarDays.id,
        firstDay: friday,
        lastDay: addDays(friday, 3),
      },
      `${august - 1}-12-01`,
    );

    const other = await addedPolicy("PL", acme);
    await policies.setPolicyType(
      other.id,
      calendarDays.id,
      counting("days"),
      setUpDay,
    );
    for (const region of [undefined, "Java"]) {
      await press(await adding("Indonesia", "Region", region), "Set it up…");
      const wizard = await dialog();
      fireEvent.click(
        await wizard.findByRole("radio", {
          name: "A copy of what another Policy sets itself",
        }),
      );
      await chooseOption(
        wizard,
        "Policy to copy",
        "Acme Construction in Poland",
      );
      await press(wizard, "Review");

      expect(
        await wizard.findByRole("note", { name: "Once this Policy is added" }),
      ).toHaveTextContent(
        /Calendar region leave counts other days:This affects 1 Worker: /,
      );
      cleanup();
    }

    // Its own page's dialog, setting the Type and handing it back.
    const own = await addedPolicy("ID", acme);
    const noted = async (when: string) => {
      open(`/policies/ID/${acme}`);
      fireEvent.click(
        (await grid("Acme Construction in Indonesia")).getByRole("button", {
          name: /^Calendar region leave: /,
        }),
      );
      expect(
        await (await dialog()).findByRole("note", { name: when }),
      ).toHaveTextContent(/This affects 1 Worker: /);
      cleanup();
    };
    await noted("If you save");
    await policies.setPolicyType(
      own.id,
      calendarDays.id,
      counting("days"),
      setUpDay,
    );
    await noted("If you choose “Use Default”");
  });
});
