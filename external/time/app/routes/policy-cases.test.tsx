import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import type { OccasionCase } from "../lib/cases";
import {
  noCarryOver,
  type OccasionUnit,
  type TypeSettings,
} from "../lib/policies";
import { renderAt } from "../test/render";

// A Type's Cases on a Policy's page (ADR 0103): their row, their dialog, and
// how a list is started. Each case uses its own Countries and Types.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const annual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};
const aCase = (
  name: string,
  rest: Partial<OccasionCase> = {},
): OccasionCase => ({
  name,
  allowance: 3,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
const family = [
  aCase("Marriage", {
    allowance: 10,
    deadline: { by: "start", count: 4, unit: "weeks" },
    mostBlocks: 1,
  }),
  aCase("Death of a parent"),
  aCase("Illness of a child", { allowance: null }),
];
const byCase = (
  cases: readonly OccasionCase[] = family,
  unit: OccasionUnit = "days",
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "occasion", unit, proRate: false, gives: { cases } },
});

const open = (url: string) =>
  renderAt(url, data, { email: alice.email, policies, entitlements });

async function offered(name: string, settings: TypeSettings = annual) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings);
  return added.value;
}
async function addedPolicy(country: Country) {
  const added = await policies.addPolicy(country, null);
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value;
}
const table = (policy: string) =>
  screen.findByRole("table", { name: `${policy} Policy` });
const cell = async (policy: string, name: string | RegExp) =>
  within(await table(policy)).findByRole("button", { name });
const entryOf = async (policyId: string, typeId: string) =>
  (await policies.policiesInUse()).find(({ id }) => id === policyId)?.entries[
    typeId
  ];

type Dialog = ReturnType<typeof within>;
const dialog = async () => within(await screen.findByRole("dialog"));
const type = (form: Dialog, label: string | RegExp, value: string) =>
  fireEvent.change(form.getByLabelText(label), { target: { value } });
const click = (form: Dialog, name: string | RegExp) =>
  fireEvent.click(form.getByRole("button", { name }));
/** The lines' names, in order. */
const lines = (form: Dialog) =>
  within(form.getByRole("list", { name: "Cases" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("button span span")!.textContent);
const saved = () =>
  vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("a Type's Cases", () => {
  it("have a row of their own, the first 10 shown, and the Type's cell says by Case", async () => {
    await offered(
      "Fifty leave",
      byCase([
        ...family,
        ...Array.from({ length: 47 }, (_, at) => aCase(`Reason ${at + 4}`)),
      ]),
    );
    open("/policies/default");

    expect(await cell("Default", /^Fifty leave: /)).toHaveTextContent(
      /^Per Occasion, by Case/,
    );
    const row = await cell("Default", /^Fifty leave’s Cases: /);
    expect(row).toHaveTextContent(
      "Marriage: 10 days · start within 4 weeks · up to 1 Block",
    );
    expect(row).toHaveTextContent("Illness of a child: No fixed amount");
    expect(row).toHaveTextContent(/Reason 10: 3 daysand 40 more$/);
    expect(row).not.toHaveTextContent("Reason 11");
    expect(row).toHaveAccessibleName(/; and 40 more$/);
  });

  it("are listed next where there were none, saving nothing until then", async () => {
    const { id: typeId } = await offered("First list leave");
    const { id } = await addedPolicy("AO");
    open("/policies/AO");
    fireEvent.click(await cell("Angola", /^First list leave: /));
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    expect(form.getByRole("button", { name: "Save" })).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^A list of Cases/ }));
    expect(form.queryByRole("spinbutton", { name: "Allowance" })).toBeNull();
    fireEvent.click(form.getByRole("checkbox", { name: /^Needs approval/ }));

    click(form, "Next: list the Cases");

    form = await dialog();
    expect(
      screen.getByRole("dialog", {
        name: "First list leave’s Cases in Angola",
      }),
    ).toHaveTextContent("Nothing is saved until this is.");
    expect(lines(form)).toEqual(["New Case"]);
    expect(await entryOf(id, typeId)).toBeUndefined();
    type(form, "Case’s name", "Marriage");
    type(form, "Allowance", "5");
    click(form, "Add a Case");
    // One open at a time.
    expect(form.getAllByLabelText("Case’s name")).toHaveLength(1);
    type(form, "Case’s name", "Moving home");
    fireEvent.click(form.getByRole("checkbox", { name: "No fixed amount" }));
    click(form, "Save");
    await saved();

    expect(await entryOf(id, typeId)).toEqual({
      ...byCase([
        aCase("Marriage", { allowance: 5 }),
        aCase("Moving home", { allowance: null }),
      ]),
      approval: false,
    });
  });

  it("go back to the Type's settings as they were typed", async () => {
    await offered("Back leave");
    await addedPolicy("BI");
    open("/policies/BI");
    fireEvent.click(await cell("Burundi", /^Back leave: /));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(form.getByRole("radio", { name: /^A list of Cases/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    click(form, "Next: list the Cases");
    type(form, "Case’s name", "Marriage");

    click(form, "Back");

    expect(form.getByRole("radio", { name: /^Weeks/ })).toBeChecked();
    click(form, "Next: list the Cases");
    expect(form.getByLabelText("Case’s name")).toHaveValue("Marriage");
  });

  it("are put in order, added and removed, and one at least kept", async () => {
    const { id: typeId } = await offered("Ordered leave", byCase());
    const { id } = await policies.defaultPolicy();
    open("/policies/default");
    fireEvent.click(await cell("Default", /^Ordered leave’s Cases: /));
    const form = await dialog();
    expect(form.queryByLabelText("Case’s name")).toBeNull();

    click(form, /^Illness of a child/);
    expect(form.getByRole("button", { name: "Move down" })).toBeDisabled();
    click(form, "Move up");
    expect(lines(form)).toEqual([
      "Marriage",
      "Illness of a child",
      "Death of a parent",
    ]);
    click(form, /^Marriage/);
    expect(form.getByLabelText("Case’s name")).toHaveValue("Marriage");
    expect(form.getByRole("button", { name: "Move up" })).toBeDisabled();
    click(form, "Remove this Case");
    click(form, "Save");
    await saved();

    expect(await entryOf(id, typeId)).toEqual(byCase([family[2]!, family[1]!]));
    fireEvent.click(await cell("Default", /^Ordered leave’s Cases: /));
    const again = await dialog();
    click(again, /^Death of a parent/);
    click(again, "Remove this Case");
    click(again, /^Illness of a child/);
    expect(
      again.getByRole("button", { name: "Remove this Case" }),
    ).toBeDisabled();
  });

  it("say what's wrong by the Case it's wrong in, wherever that is by then", async () => {
    await offered("Refused leave", byCase());
    open("/policies/default");
    fireEvent.click(await cell("Default", /^Refused leave’s Cases: /));
    const form = await dialog();
    click(form, /^Death of a parent/);
    type(form, "Case’s name", "marriage");
    type(form, "Allowance", "");
    click(form, "Save");

    expect(
      await form.findByText("Another Case here has this name"),
    ).toBeVisible();
    expect(
      form.getByText(/^Give an Allowance in whole or half days/),
    ).toBeVisible();
    click(form, "Move up");
    expect(form.getByText("Another Case here has this name")).toBeVisible();
    click(form, /^marriage/);
    expect(form.getByText("Something here needs putting right")).toBeVisible();
  });

  it("start from a copy of the layer above's, saying what saving does", async () => {
    const { id: typeId } = await offered("Copied leave", byCase());
    const { id } = await addedPolicy("ES");
    open("/policies/ES");
    fireEvent.click(await cell("Spain", /^Copied leave’s Cases: /));
    const form = await dialog();
    expect(
      form.getByText(
        "Copied from Default. Saving sets all of Copied leave’s settings here, so later changes to Default’s won’t reach it.",
      ),
    ).toBeVisible();
    click(form, /^Death of a parent/);
    type(form, "Allowance", "4");
    click(form, "Save");
    await saved();

    expect(await entryOf(id, typeId)).toEqual(
      byCase([
        family[0]!,
        aCase("Death of a parent", { allowance: 4 }),
        family[2]!,
      ]),
    );
    fireEvent.click(await cell("Spain", /^Copied leave’s Cases: /));
    expect((await dialog()).queryByText(/^Copied from/)).toBeNull();
  });

  it("are kept when the Type's other settings are, said afresh in another unit, and gone for one amount", async () => {
    const { id: typeId } = await offered("Kept list leave", byCase());
    const { id } = await policies.defaultPolicy();
    open("/policies/default");
    const opened = async () => {
      fireEvent.click(await cell("Default", /^Kept list leave: /));
      return dialog();
    };
    let form = await opened();
    fireEvent.click(form.getByRole("checkbox", { name: /^Needs approval/ }));
    click(form, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toEqual({ ...byCase(), approval: false });

    form = await opened();
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    click(form, "Next: list the Cases");
    expect(lines(form)).toEqual(family.map(({ name }) => name));
    for (const name of [/^Marriage/, /^Death of a parent/]) {
      click(form, name);
      expect(form.getByLabelText("Allowance")).toHaveValue(null);
      type(form, "Allowance", "2");
    }
    click(form, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toEqual({
      ...byCase(
        family.map((one) =>
          one.allowance === null ? one : { ...one, allowance: 2 },
        ),
        "weeks",
      ),
      approval: false,
    });

    form = await opened();
    fireEvent.click(form.getByRole("radio", { name: /^One amount/ }));
    type(form, "Allowance", "1");
    click(form, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toMatchObject({
      counting: { gives: { allowance: 1, deadline: null, mostBlocks: null } },
    });
    expect(
      within(await table("Default")).queryByRole("button", {
        name: /^Kept list leave’s Cases/,
      }),
    ).toBeNull();
  });

  it("are said in full in the Changes", async () => {
    await offered("Changed list leave", byCase([family[0]!, family[1]!]));
    open("/policies/default?view=changes");

    expect(
      within(await screen.findByRole("list", { name: "Changes" })).getAllByRole(
        "listitem",
      )[0],
    ).toHaveTextContent(
      "Per Occasion, by Case, 2 Cases, approval in advance, no backdating, not pro-rated: Marriage, 10 days, start within 4 weeks, up to 1 Block; Death of a parent, 3 days",
    );
  });
});
