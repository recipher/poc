import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt } from "../test/render";
import { press } from "../test/press";
import { chooseOption } from "../test/select";

// Starting a Country Policy from its Country's template (ADR 0120), in Add a
// Policy's "Set it up…". The cases run in order: Chile's is adopted by one,
// which adds the Types the ones after it reuse.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

type Within = ReturnType<typeof within>;

const render = (at: string) =>
  renderAt(at, data, { email: alice.email, policies, entitlements });

const dialog = async (name?: string | RegExp) =>
  within(await screen.findByRole("dialog", name ? { name } : {}));

/** Opens Add a Policy, picks `country` and maybe an Account, and sets it up. */
async function setUp(country: string, account?: string) {
  render("/policies");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("combobox", { name: "Country" }));
  fireEvent.click(await screen.findByRole("option", { name: country }));
  if (account) await chooseOption(form, "Account", account);
  fireEvent.click(form.getByRole("button", { name: "Set it up…" }));
  return dialog(/^Set up the/);
}

/** Starts `wizard` from the template it offers. */
async function fromTemplate(wizard: Within) {
  fireEvent.click(await wizard.findByRole("radio", { name: /template/ }));
}

const goTo = (wizard: Within, step: string) => press(wizard, step);

const typeNamed = async (name: string) =>
  (await policies.listTypes()).find((type) => type.name === name);

describe("starting a Country Policy from its template", () => {
  it("offers it beside nothing and a copy only where the Country has one, and to no Account", async () => {
    const chile = await setUp("Chile");
    expect(
      await chile.findByRole("radio", { name: /^Chile’s template/ }),
    ).not.toBeChecked();
    expect(chile.getByRole("radio", { name: /^Nothing/ })).toBeChecked();
  });

  it("offers none for a Country without one", async () => {
    const rwanda = await setUp("Rwanda");
    await goTo(rwanda, "Review");
    await rwanda.findByText(/^It reaches/);
    await goTo(rwanda, "Start");
    expect(rwanda.queryByRole("radio", { name: /template/ })).toBeNull();
  });

  it("offers none to an Account Policy", async () => {
    const account = await setUp("Chile", "Acme Construction");
    await goTo(account, "Review");
    await account.findByText(/^It reaches/);
    await goTo(account, "Start");
    expect(account.queryByRole("radio", { name: /template/ })).toBeNull();
  });

  it("shows its sources with their dates, that nobody reviewed it legally, what it can't hold and what to do for each Worker", async () => {
    const wizard = await setUp("Chile");
    await fromTemplate(wizard);

    expect(
      wizard.getByText(/^Nobody has reviewed this legally/),
    ).toBeInTheDocument();
    const list = (name: string) => within(wizard.getByRole("list", { name }));
    const [first] = list("Sources").getAllByRole("listitem");
    expect(first).toHaveTextContent(/Código del Trabajo/);
    expect(first).toHaveTextContent(/checked 28 Dec 2026/);
    expect(within(first!).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/www\.dt\.gob\.cl\//),
    );
    expect(
      list("What the Policy can’t hold").getByText(/Magallanes, Aysén/),
    ).toBeInTheDocument();
    expect(
      list("What to do for each Worker").getByText(/other employers before/),
    ).toBeInTheDocument();
  });

  it("goes back to nothing, dropping what the template set", async () => {
    const wizard = await setUp("Chile");
    await fromTemplate(wizard);
    expect(wizard.getByText("8 changes")).toBeInTheDocument();

    fireEvent.click(wizard.getByRole("radio", { name: /^Nothing/ }));

    expect(wizard.getByText("0 changes")).toBeInTheDocument();
    await goTo(wizard, "Leave");
    expect(
      wizard.queryByRole("listitem", { name: "Marriage leave" }),
    ).toBeNull();
  });

  it("lets a setting be changed first, says how many Workers it reaches, and adds an ordinary Policy whose Changes say where it's from", async () => {
    const wizard = await setUp("Chile");
    await fromTemplate(wizard);
    await goTo(wizard, "Leave");
    const row = within(
      wizard.getByRole("listitem", { name: "Marriage leave" }),
    );
    fireEvent.click(row.getByRole("button", { name: "Edit" }));
    const own = "Marriage leave in Chile";
    const settings = await dialog(own);
    fireEvent.change(settings.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "6" },
    });
    await press(settings, "Done");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: own })).toBeNull(),
    );
    await goTo(wizard, "Review");
    // Catalina Muñoz is the one Worker in Chile.
    expect(
      await wizard.findByText(/^It reaches 1 Worker as soon as it’s added/),
    ).toBeInTheDocument();
    expect(await policies.policyAt("CL", null)).toBeUndefined();
    await press(wizard, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/CL"));
    const marriage = await typeNamed("Marriage leave");
    const policy = await policies.policyAt("CL", null);
    expect(policy).toMatchObject({
      template: { code: "CL", version: 1 },
      leaveYear: { from: "startDate", months: 0 },
      entries: { [marriage!.id]: { counting: { gives: { allowance: 6 } } } },
    });
    expect(Object.keys(policy!.entries)).toHaveLength(6);
  });

  it("says in the Policy's Changes which template it was adopted from", async () => {
    render("/policies/CL?view=changes");
    expect(
      await screen.findByText("Chile’s template, version 1"),
    ).toBeInTheDocument();
  });

  it("points out a Type that's Archived, and adds the rest without it", async () => {
    const sickness = await typeNamed("Sickness");
    await policies.setTypeArchived(sickness!.id, true);
    const wizard = await setUp("Denmark");
    await fromTemplate(wizard);

    expect(
      wizard.getByText(/^Sickness is Archived, so this leaves it out/),
    ).toBeInTheDocument();
    await goTo(wizard, "Review");
    await press(wizard, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/DK"));
    expect(
      Object.keys((await policies.policyAt("DK", null))!.entries),
    ).toHaveLength(4);
  });
});
