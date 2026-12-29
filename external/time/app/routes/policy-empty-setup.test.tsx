import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { grid, perYear, policyPages } from "../test/policy-page";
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

const wizard = async () =>
  within(await screen.findByRole("dialog", { name: /^Set up the/ }));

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

    await press(screen, "Set it up…");
    const setup = await wizard();
    fireEvent.click(await setup.findByRole("radio", { name: /template/ }));
    await press(setup, "Review");
    expect(
      setup.getByText("Sets up the Chile Policy, under Default, with:"),
    ).toBeVisible();
    await press(setup, "Save Policy");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(location()).toBe("/policies/CL");
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: null }),
    ).toMatchObject({
      id: country.id,
      template: { code: "CL", version: 1 },
    });
    expect(screen.queryByRole("note", { name: "Nothing set" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Set it up…" })).toBeNull();
    expect(id).not.toBe(country.id);
  });

  it("is set up from Add a Policy, and isn't once it sets something", async () => {
    const policy = await addedPolicy("PE");
    expect(
      (await adding("Peru")).getByRole("button", { name: "Set it up…" }),
    ).toBeEnabled();
    cleanup();

    await policies.setTimesheet(policy.id, { state: "optional" });
    expect(
      (await adding("Peru")).getByRole("button", { name: "Set it up…" }),
    ).toBeDisabled();
  });

  it("isn't offered as one to copy to itself", async () => {
    const other = await addedPolicy("UY");
    await policies.setTimesheet(other.id, { state: "optional" });
    await addedPolicy("PY");
    open("/policies/PY");
    await grid("Paraguay");
    await press(screen, "Set it up…");
    const setup = await wizard();
    fireEvent.click(await setup.findByRole("radio", { name: /^A copy/ }));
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
    await press(screen, "Set it up…");
    await wizard();
  });
});

describe("a Region's Policy where its Country's template waits", () => {
  const waits =
    /^This adds a Policy for the United States too, setting nothing\. The United States’ template can be adopted afterwards, from that Policy’s page\.$/;

  it("says so in Add a Policy, on its own page and in the wizard's review", async () => {
    const form = await adding("United States", ["State", "California"]);
    expect(form.getByText(waits)).toBeVisible();

    await press(form, "Set it up…");
    const setup = await wizard();
    await press(setup, "Review");
    expect(setup.getByText(waits)).toBeVisible();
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
  /** What the wizard's first step says of `region` having none. */
  async function said(country: string, region: string, account?: string) {
    const form = await adding(
      country,
      [
        country === "United States" ? "State" : "State or union territory",
        region,
      ],
      account,
    );
    await press(form, "Set it up…");
    const setup = await wizard();
    await setup.findByRole("radio", { name: /^Nothing/ });
    return setup.queryByText(/no template|a template for/)?.textContent;
  }

  it("says why, where it was looked for", async () => {
    expect(await said("United States", "Wyoming")).toBe(
      "Wyoming has no template: we found no law of its own that gives more than the United States’ template does.",
    );
    cleanup();
    expect(await said("United States", "West Virginia")).toBe(
      "West Virginia has no template: we found no law of its own that gives more than the United States’ template does. Its Parental Leave Act is only for public employees.",
    );
  });

  it("says nobody has written one, where it wasn't", async () => {
    expect(await said("India", "Kerala")).toBe(
      "Nobody has written a template for Kerala: check what its law adds to India’s.",
    );
  });

  it("says nothing to an Account, which never has one", async () => {
    expect(await said("United States", "Wyoming", acme)).toBeUndefined();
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

    const form = await adding("Australia", ["State or territory", "Tasmania"]);
    await press(form, "Set it up…");
    const setup = await wizard();
    fireEvent.click(await setup.findByRole("radio", { name: /^A copy/ }));
    fireEvent.click(setup.getByRole("combobox", { name: "Policy to copy" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Victoria, Australia" }),
    );
    await setup.findByText(/^Copies 1 setting/);
    await press(setup, "Review");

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
