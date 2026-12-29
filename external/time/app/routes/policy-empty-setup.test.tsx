import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { grid, perYear, policyPages } from "../test/policy-page";
import { chosen, copyFrom, review, setupPage } from "../test/policy-setup";
import { press } from "../test/press";
import { location } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Setting up a Policy that sets nothing, such as the Country's a Region's
// adds, as if there were none, and being told its template waits there (ADR
// 0120, ADR 0121). Each case has a Country of its own.

const { policies, open, addedPolicy, offered } = await policyPages();
const acme = "Acme Construction";

/** Add a Policy, with `country` chosen, and maybe one of its Regions and an Account. */
async function adding(
  country: string,
  region?: [noun: string, name: string],
  account?: string,
) {
  open("/policies");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = within(await screen.findByRole("dialog"));
  await chooseOption(form, "Country", country);
  if (region) await chooseOption(form, ...region);
  if (account) await chooseOption(form, "Account", account);
  return form;
}

describe("a Policy that sets nothing", () => {
  it("is set up from its own page, from its template, which it's then adopted from", async () => {
    const { id } = await addedPolicy("CL", null, "CL-RM");
    const country = (await policies.policyAt({
      country: "CL",
      region: null,
      accountId: null,
    }))!;
    open("/policies/CL");
    await grid("Chile");
    expect(screen.getByRole("note", { name: "Nothing set" })).toHaveTextContent(
      "This Policy sets nothing yet. Set it up in one go, from Chile’s template if you like.",
    );

    fireEvent.click(screen.getByRole("link", { name: "Set it up" }));
    const setup = await setupPage();
    fireEvent.click(setup.getByRole("radio", { name: /template/ }));
    await review(setup);
    expect(
      setup.getByText("Sets up the Chile Policy, under Default, with:"),
    ).toBeVisible();
    await press(setup, "Save Policy");

    await waitFor(() => expect(location()).toBe("/policies/CL"));
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: null }),
    ).toMatchObject({
      id: country.id,
      template: { code: "CL", version: 1 },
    });
    expect(screen.queryByRole("note", { name: "Nothing set" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Set it up" })).toBeNull();
    expect(id).not.toBe(country.id);
  });

  it("is set up from Add a Policy, and isn't once it sets something", async () => {
    const policy = await addedPolicy("PE");
    expect(
      (await adding("Peru")).getByRole("button", { name: "Set it up" }),
    ).toBeEnabled();
    cleanup();

    await policies.setTimesheet(policy.id, { state: "optional" });
    expect(
      (await adding("Peru")).getByRole("button", { name: "Set it up" }),
    ).toBeDisabled();
  });

  it("isn't offered as one to copy to itself", async () => {
    const other = await addedPolicy("UY");
    await policies.setTimesheet(other.id, { state: "optional" });
    await addedPolicy("PY");
    open("/policies/set-up/PY");
    const setup = await setupPage();
    fireEvent.click(setup.getByRole("radio", { name: /^A copy/ }));
    fireEvent.click(setup.getByRole("combobox", { name: "Policy to copy" }));

    const names = screen
      .getAllByRole("option")
      .map(({ textContent }) => textContent);
    expect(names).toContain("Uruguay");
    expect(names).not.toContain("Paraguay");
  });
});

describe("a layer with no Policy", () => {
  it("is set up from its own page", async () => {
    open("/policies/BO");
    await screen.findByText("No Policy for Bolivia yet");
    fireEvent.click(screen.getByRole("link", { name: "Set it up" }));
    await setupPage();
    expect(location()).toBe("/policies/set-up/BO");
  });
});

describe("a Region's Policy where its Country's template waits", () => {
  const waits =
    /^This adds a Policy for the United States too, setting nothing\. The United States’ template can be adopted afterwards, from that Policy’s page\.$/;

  it("says so in Add a Policy, on its own page and in the review", async () => {
    const form = await adding("United States", ["State", "California"]);
    expect(form.getByText(waits)).toBeVisible();

    await press(form, "Set it up");
    expect((await review(await setupPage())).getByText(waits)).toBeVisible();
    cleanup();

    open("/policies/US/regions/US-CA");
    expect(await screen.findByText(waits)).toBeVisible();
  });

  it("says it's there to set up where the Country's sets nothing", async () => {
    await addedPolicy("US");
    const form = await adding("United States", ["State", "Oregon"]);
    expect(
      form.getByText(
        "The Policy for the United States sets nothing yet: the United States’ template can be adopted from that Policy’s page.",
      ),
    ).toBeVisible();
  });

  it("says nothing where the Country's sets something, has no template, or for the Country itself", async () => {
    const us = (await policies.policyAt({
      country: "US",
      region: null,
      accountId: null,
    }))!;
    await policies.setTimesheet(us.id, { state: "optional" });
    for (const [country, region] of [
      ["United States", ["State", "Oregon"]],
      ["Rwanda", ["Region", "Kigali"]],
      ["Argentina", undefined],
    ] as const) {
      const form = await adding(country, region && [...region]);
      expect(form.queryByText(/template can be adopted/)).toBeNull();
      cleanup();
    }
  });
});

describe("a Region without a template", () => {
  /** What the page that sets up the Policy at `layer` says of its Region having none. */
  async function said(layer: string) {
    open(`/policies/set-up/${layer}`);
    const start = await chosen(await setupPage(), "Start from");
    return start.queryByText(/no template|a template for/)?.textContent;
  }

  it("says why, where it was looked for", async () => {
    expect(await said("US/regions/US-WY")).toBe(
      "Wyoming has no template: we found no law of its own that gives more than the United States’ template does.",
    );
    cleanup();
    expect(await said("US/regions/US-WV")).toBe(
      "West Virginia has no template: we found no law of its own that gives more than the United States’ template does. Its Parental Leave Act is only for public employees.",
    );
  });

  it("says nobody has written one, where it wasn't", async () => {
    expect(await said("RW/regions/RW-01")).toBe(
      "Nobody has written a template for Kigali: check what its law adds to Rwanda’s.",
    );
  });

  it("says nothing to an Account, which never has one", async () => {
    expect(
      await said(`US/regions/US-WY/${seededAccount(acme)}`),
    ).toBeUndefined();
  });
});

describe("whom a Region's Policy reaches", () => {
  it("is said with whom it won't, so the two don't contradict each other", async () => {
    const sick = await offered("Reaching sick leave");
    const accounts = await policies.listAccounts();
    const account = accounts.find(({ name }) => name === acme)!;
    const own = await addedPolicy("AU", account.id);
    await policies.setPolicyType(own.id, sick.id, perYear(3), setUpDay);
    const region = await addedPolicy("AU", null, "AU-VIC");
    await policies.setPolicyType(region.id, sick.id, perYear(10), setUpDay);

    open("/policies/set-up/AU/regions/AU-TAS");
    const setup = await setupPage();
    await copyFrom(setup, "Victoria, Australia");
    await review(setup);

    expect(
      setup.getByText(
        /^It reaches \d+ Workers? as soon as it’s added, but for the Types below that an Account’s own Policy sets\.$/,
      ),
    ).toBeVisible();
    expect(
      setup.getByRole("note", { name: "Accounts it won’t reach" }),
    ).toHaveTextContent(
      "The Workers of these Accounts keep these Types as their own Policies for all of Australia have them:Acme Construction: Reaching sick leave",
    );
  });
});
