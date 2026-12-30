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
import { seededAccount } from "../../db/seeded-accounts.ts";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// A Type's Cases on a Policy's page (ADR 0103): their row, their dialog, and
// how a list is started. Each case uses its own Countries and Types.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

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
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}
async function addedPolicy(country: Country, accountId: string | null = null) {
  const added = await policies.addPolicy({ country, region: null, accountId });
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
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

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

    await press(form, "Next: list the Cases");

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
    await press(form, "Save");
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
    await press(form, "Next: list the Cases");
    type(form, "Case’s name", "Marriage");

    click(form, "Back");

    expect(form.getByRole("radio", { name: /^Weeks/ })).toBeChecked();
    await press(form, "Next: list the Cases");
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
    await press(form, "Save");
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
    await press(form, "Save");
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
    await press(form, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toEqual({ ...byCase(), approval: false });

    form = await opened();
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    await press(form, "Next: list the Cases");
    expect(lines(form)).toEqual(family.map(({ name }) => name));
    for (const name of [/^Marriage/, /^Death of a parent/]) {
      click(form, name);
      expect(form.getByLabelText("Allowance")).toHaveValue(null);
      type(form, "Allowance", "2");
    }
    await press(form, "Save");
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
    await press(form, "Save");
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

  /** An Account Policy setting `own` where its Country sets `above`. */
  async function overridden(
    name: string,
    country: Country,
    above: TypeSettings,
    own: TypeSettings,
  ) {
    const added = await offered(name);
    const over = await addedPolicy(country);
    await policies.setPolicyType(over.id, added.id, above, setUpDay);
    const { id } = await addedPolicy(country, acme);
    await policies.setPolicyType(id, added.id, own, setUpDay);
    open(`/policies/${country}/${acme}`);
    return { id, typeId: added.id };
  }

  it("say in the grid how they differ from the layer above's, however long the list", async () => {
    const reasons = Array.from({ length: 14 }, (_, at) =>
      aCase(`Reason ${at + 1}`),
    );
    await overridden(
      "Marked leave",
      "PT",
      byCase([...reasons, aCase("Moving home", { allowance: 2 })]),
      byCase([
        aCase("Reason 1", { allowance: 5 }),
        ...reasons.slice(1, 12),
        aCase("Reason 13", { mostBlocks: 1 }),
        reasons[13]!,
        aCase("Pet’s death", { allowance: 1 }),
      ]),
    );

    const own = await cell("Acme Construction in Portugal", /^Marked leave’s/);
    expect(own).toHaveAccessibleName(
      `Marked leave’s Cases: Reason 1, 5 days (Portugal: 3 days); ${reasons
        .slice(1, 10)
        .map(({ name }) => `${name}, 3 days; `)
        .join(
          "",
        )}Reason 13, 3 days, up to 1 Block (Portugal: any number of Blocks); Pet’s death, 1 day, added; and 3 more; Moving home, left out`,
    );
    expect(within(own).getByText("Portugal: 3 days")).toBeVisible();
    expect(within(own).getByText("Moving home").tagName).toBe("S");
    // The Country's own list has none above it to differ from.
    expect(
      within(await table("Acme Construction in Portugal")).getAllByText(
        "added",
      ),
    ).toHaveLength(1);
  });

  it("are marked in the dialog, those left out to add back, and what's less said but never refused", async () => {
    const { id, typeId } = await overridden(
      "Undone leave",
      "IT",
      byCase(),
      byCase([aCase("Wedding"), aCase("Death of a parent", { allowance: 4 })]),
    );
    const policy = "Acme Construction in Italy";
    fireEvent.click(await cell(policy, /^Undone leave’s Cases: /));
    const form = await dialog();
    expect(form.getByRole("button", { name: /^Wedding added/ })).toBeVisible();
    expect(
      form.getByRole("button", { name: /^Death of a parent/ }),
    ).toHaveTextContent("Italy: 3 days");
    expect(
      form.getByRole("list", { name: "2 Cases of Italy’s not here" }),
    ).toBeVisible();
    // More, or added, is only marked.
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Italy gives: 2 of its Cases left out. Allowed, but is it meant?",
    );

    click(form, "Add it back: Marriage");
    click(form, /^Death of a parent/);
    type(form, "Allowance", "2");
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Italy gives: Death of a parent: 2 days, not 3 days; 1 of its Cases left out. Allowed, but is it meant?",
    );
    await press(form, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toEqual(
      byCase([
        aCase("Wedding"),
        aCase("Death of a parent", { allowance: 2 }),
        family[0]!,
      ]),
    );

    fireEvent.click(await cell(policy, /^Undone leave’s Cases: /));
    const again = await dialog();
    click(again, "Start again from Italy’s");
    expect(again.queryByText(/^Less than|^Italy: |not here$/)).toBeNull();
    click(again, "Save");
    await saved();
    expect(await entryOf(id, typeId)).toEqual(byCase());
  });

  it("say their amounts afresh when added back, or started again, in another unit", async () => {
    await overridden(
      "Other unit leave",
      "GR",
      byCase(),
      byCase([aCase("Marriage", { allowance: 1 })], "weeks"),
    );
    fireEvent.click(
      await cell("Acme Construction in Greece", /^Other unit leave’s Cases: /),
    );
    const form = await dialog();
    click(form, "Add it back: Death of a parent");
    expect(form.getByLabelText("Allowance")).toHaveValue(null);
    expect(form.getByText(/each amount is said afresh/)).toBeVisible();
    click(form, "Start again from Greece’s");
    expect(lines(form)).toEqual(family.map(({ name }) => name));
    expect(form.getAllByText("No amount yet")).toHaveLength(2);
  });

  it("are held against one amount, where only one of the two layers lists any", async () => {
    const one: TypeSettings = {
      ...byCase(),
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { allowance: 5, deadline: null, mostBlocks: null },
      },
    };
    await overridden("One amount leave", "FR", byCase(), one);
    fireEvent.click(
      await cell("Acme Construction in France", /^One amount leave: /),
    );
    const form = await dialog();
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than France gives: Marriage: 5 days, not 10 days; Illness of a child: 5 days, where it sets no fixed amount. Allowed, but is it meant?",
    );
    cleanup();

    await overridden("Listed instead leave", "AT", one, byCase());
    const own = await cell(
      "Acme Construction in Austria",
      /^Listed instead leave’s Cases: /,
    );
    expect(within(own).queryByText("added")).toBeNull();
    fireEvent.click(own);
    const list = await dialog();
    expect(list.getByText(/^Less than/)).toHaveTextContent(
      "Less than Austria gives: Marriage: start within 4 weeks, where it has no Deadline, and up to 1 Block, not any number of Blocks; Death of a parent: 3 days, not 5 days. Allowed, but is it meant?",
    );
    expect(list.queryByRole("button", { name: /^Start again/ })).toBeNull();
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

  it("notes turning pro-rating on in the Type's settings dialog, without repeating it in Cases", async () => {
    const proRatedCases: TypeSettings = {
      ...byCase(),
      counting: {
        ...byCase().counting,
        per: "occasion",
        unit: "days",
        proRate: true,
        gives: { cases: family },
      },
    };
    await overridden("Pro-rated cases leave", "GH", byCase(), proRatedCases);
    const policy = "Acme Construction in Ghana";

    // In Type settings (OccasionFields), turning pro-rating on shows the note.
    fireEvent.click(await cell(policy, /^Pro-rated cases leave: /));
    const settings = await dialog();
    expect(settings.getByText(/^Less than/)).toHaveTextContent(
      "Less than Ghana gives: pro-rated, not given whole. Allowed, but is it meant?",
    );
    click(settings, "Cancel");

    // In CasesForm, pro-rating is not repeated.
    fireEvent.click(await cell(policy, /^Pro-rated cases leave’s Cases: /));
    const casesForm = await dialog();
    expect(casesForm.queryByText(/^Less than/)).toBeNull();
  });
});
