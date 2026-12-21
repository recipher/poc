import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { doesNotCount, noCarryOver, type TypeSettings } from "../lib/policies";
import type { SchedulingRule } from "../lib/scheduling";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// A Type's Scheduling rules on a Policy's page: their row under the Type
// and the dialog that sets them. Each case uses its own Countries and
// Types, so none clashes with another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const fourWeeksAtMost: SchedulingRule = {
  kind: "mostInOneBlock",
  length: { amount: 4, unit: "weeks" },
};
const aWeekAtLeast: SchedulingRule = {
  kind: "shortestBlock",
  length: { amount: 1, unit: "weeks" },
};

/** Leave counting 25 days a Leave year, with `schedulingRules` where given. */
const annual = (
  schedulingRules?: SchedulingRule[],
  allowance = 25,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: noCarryOver,
    ...(schedulingRules && { schedulingRules }),
  },
});

function open(url: string) {
  renderAt(url, data, { email: alice.email, policies, entitlements });
}

async function offered(name: string, settings: TypeSettings = annual()) {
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

const grid = async (name: string) =>
  within(await screen.findByRole("table", { name: `${name} Policy` }));

const dialog = async () => within(await screen.findByRole("dialog"));

/** The row under `typeName`'s Protected days: its Scheduling rules. */
const rulesRow = (table: ReturnType<typeof within>, typeName: string) =>
  table.getByRole("rowheader", { name: typeName }).closest("tr")!
    .nextElementSibling!.nextElementSibling as HTMLElement;

describe("a Type's Scheduling rules row", () => {
  it("sits under Protected days, a line for each rule in the card's words, None, or a dash", async () => {
    const type = await offered("Ruled leave", annual([aWeekAtLeast]));
    const country = await addedPolicy("FR");
    await policies.setPolicyType(
      country.id,
      type.id,
      annual([fourWeeksAtMost, aWeekAtLeast]),
    );
    const unruled = await offered("Unruled leave");
    const sometimes = await offered("Sometimes counted leave", {
      ...annual(),
      counting: doesNotCount,
    });
    await policies.setPolicyType(country.id, sometimes.id, annual());
    open("/policies/FR");

    const table = await grid("France");
    const row = rulesRow(table, "Ruled leave");
    expect(within(row).getByRole("rowheader")).toHaveTextContent(
      "Scheduling rules",
    );
    const [byDefault, inFrance] = within(row).getAllByRole("cell");
    expect(byDefault).toHaveTextContent("At least 1 week in one Block");
    expect(inFrance).toHaveTextContent(
      "At most 4 weeks in one BlockAt least 1 week in one Block",
    );
    expect(within(inFrance).getByRole("button")).toHaveAccessibleName(
      "Ruled leave’s Scheduling rules: At most 4 weeks in one Block; At least 1 week in one Block",
    );
    expect(within(byDefault).queryByRole("button")).toBeNull();
    const [, none] = within(rulesRow(table, "Unruled leave")).getAllByRole(
      "cell",
    );
    expect(none).toHaveTextContent("None");
    // Counted per Leave year in France only: a dash in the Default.
    const [dash] = within(
      rulesRow(table, "Sometimes counted leave"),
    ).getAllByRole("cell");
    expect(dash).toHaveTextContent("–");
    expect(unruled).toBeDefined();
  });
});

describe("a Type's Scheduling rules dialog", () => {
  it("adds Limits of a kind with a length, showing each card sentence, and saving copies the Type's other settings into the Policy", async () => {
    const type = await offered("Limited leave", annual(undefined, 28));
    await addedPolicy("DK");
    open("/policies/DK");

    fireEvent.click(
      await (
        await grid("Denmark")
      ).findByRole("button", {
        name: /^Limited leave’s Scheduling rules: None/,
      }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "Saving sets all of Limited leave’s settings in Denmark, copied from Default: later changes there won’t reach it.",
      ),
    ).toBeVisible();
    expect(form.getByRole("heading", { name: "Limits" })).toBeVisible();
    await chooseOption(form, "Kind of Limit", "Shortest Block");
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    expect(form.getByText("At least 1 week in one Block")).toBeVisible();
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Shortest Block length" }),
      { target: { value: "2.5" } },
    );
    await chooseOption(form, "Shortest Block in", "Days");
    expect(form.getByText("At least 2.5 days in one Block")).toBeVisible();
    await chooseOption(form, "Kind of Limit", "Most in one Block");
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    expect(form.getByText("At most 4 weeks in one Block")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Denmark")
      ).findByRole("button", {
        name: "Limited leave’s Scheduling rules: At least 2.5 days in one Block; At most 4 weeks in one Block",
      }),
    ).toBeInTheDocument();
    expect((await policies.policyAt("DK", null))?.entries[type.id]).toEqual(
      annual(
        [
          { kind: "shortestBlock", length: { amount: 2.5, unit: "days" } },
          fourWeeksAtMost,
        ],
        28,
      ),
    );
  });

  it("refuses a second Limit of a kind and a fractional week, notes a contradiction but saves it, and removes a rule", async () => {
    const type = await offered("Contradicted leave", annual([aWeekAtLeast]));
    open("/policies/default");

    fireEvent.click(
      await (
        await grid("Default")
      ).findByRole("button", {
        name: /^Contradicted leave’s Scheduling rules/,
      }),
    );
    let form = await dialog();
    await chooseOption(form, "Kind of Limit", "Shortest Block");
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(
        "A Type has one Most in one Block, one Shortest Block and one Notice at most",
      ),
    ).toBeVisible();
    fireEvent.click(
      form.getAllByRole("button", { name: "Remove Shortest Block" })[1]!,
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Shortest Block length" }),
      { target: { value: "1.5" } },
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(/^Give each rule a length: whole or half days/),
    ).toBeVisible();

    fireEvent.change(
      form.getByRole("spinbutton", { name: "Shortest Block length" }),
      { target: { value: "5" } },
    );
    await chooseOption(form, "Kind of Limit", "Most in one Block");
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    expect(
      form.getByText(
        "The shortest Block, 5 weeks, is longer than the most in one Block, 4 weeks: every Block breaks one of them.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await (
      await grid("Default")
    ).findByRole("button", {
      name: "Contradicted leave’s Scheduling rules: At least 5 weeks in one Block; At most 4 weeks in one Block",
    });

    fireEvent.click(
      (await grid("Default")).getByRole("button", {
        name: /^Contradicted leave’s Scheduling rules/,
      }),
    );
    form = await dialog();
    fireEvent.click(
      form.getByRole("button", { name: "Remove Shortest Block" }),
    );
    fireEvent.click(
      form.getByRole("button", { name: "Remove Most in one Block" }),
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await (
      await grid("Default")
    ).findByRole("button", {
      name: "Contradicted leave’s Scheduling rules: None",
    });
    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(annual());
  });

  it("adds any number of Requirements in days or weeks, noting one longer than the most in one Block, each kept by its id", async () => {
    const type = await offered("Required leave", annual([fourWeeksAtMost]));
    await addedPolicy("BG");
    open("/policies/BG");

    fireEvent.click(
      await (
        await grid("Bulgaria")
      ).findByRole("button", { name: /^Required leave’s Scheduling rules/ }),
    );
    let form = await dialog();
    expect(form.getByRole("heading", { name: "Requirements" })).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Add a Requirement" }));
    expect(form.getByText("2 weeks in one go")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Add a Requirement" }));
    const second = form.getAllByRole("spinbutton", {
      name: "Requirement length",
    })[1]!;
    fireEvent.change(second, { target: { value: "5" } });
    const note =
      "5 weeks in one go is longer than the most in one Block, 4 weeks: no Block can meet it without breaking that.";
    expect(form.getByText(note)).toBeVisible();
    fireEvent.change(second, { target: { value: "1" } });
    expect(form.queryByText(note)).toBeNull();
    expect(form.getByText("1 week in one go")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Bulgaria")
    ).findByRole("button", {
      name: "Required leave’s Scheduling rules: 2 weeks in one go; 1 week in one go; At most 4 weeks in one Block",
    });
    const rulesIn = async () => {
      const entry = (await policies.policyAt("BG", null))?.entries[type.id];
      return entry &&
        entry !== "withdrawn" &&
        entry.counting.per === "leaveYear"
        ? (entry.counting.schedulingRules ?? [])
        : [];
    };
    const saved = await rulesIn();
    expect(saved).toEqual([
      {
        kind: "requirement",
        id: expect.any(String),
        length: { amount: 2, unit: "weeks" },
      },
      {
        kind: "requirement",
        id: expect.any(String),
        length: { amount: 1, unit: "weeks" },
      },
      fourWeeksAtMost,
    ]);

    fireEvent.click(
      (await grid("Bulgaria")).getByRole("button", {
        name: /^Required leave’s Scheduling rules/,
      }),
    );
    form = await dialog();
    fireEvent.click(
      form.getAllByRole("button", { name: "Remove Requirement" })[0]!,
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Requirement length" }),
      { target: { value: "7.5" } },
    );
    await chooseOption(form, "Requirement in", "Days");
    expect(form.getByText("7.5 days in one go")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Bulgaria")
    ).findByRole("button", {
      name: "Required leave’s Scheduling rules: 7.5 days in one go; At most 4 weeks in one Block",
    });
    expect(await rulesIn()).toEqual([
      { ...saved[1]!, length: { amount: 7.5, unit: "days" } },
      fourWeeksAtMost,
    ]);
  });

  it("adds Notice in whole days, weeks or months, and refuses a second", async () => {
    const type = await offered("Noticed leave");
    open("/policies/default");

    fireEvent.click(
      await (
        await grid("Default")
      ).findByRole("button", { name: /^Noticed leave’s Scheduling rules/ }),
    );
    const form = await dialog();
    await chooseOption(form, "Kind of Limit", "Notice");
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    expect(form.getByText("1 month’s notice")).toBeVisible();
    await chooseOption(form, "Notice in", "Weeks");
    fireEvent.change(form.getByRole("spinbutton", { name: "Notice length" }), {
      target: { value: "3" },
    });
    expect(form.getByText("3 weeks’ notice")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Add a Limit" }));
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(
        "A Type has one Most in one Block, one Shortest Block and one Notice at most",
      ),
    ).toBeVisible();
    fireEvent.click(form.getAllByRole("button", { name: "Remove Notice" })[1]!);
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Default")
      ).findByRole("button", {
        name: "Noticed leave’s Scheduling rules: 3 weeks’ notice",
      }),
    ).toBeInTheDocument();
    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(
      annual([{ kind: "notice", length: { amount: 3, unit: "weeks" } }]),
    );
  });

  it("are kept when the Type's settings are saved", async () => {
    const type = await offered("Kept ruled leave");
    const country = await addedPolicy("BE");
    await policies.setPolicyType(country.id, type.id, annual([aWeekAtLeast]));
    open("/policies/BE");

    fireEvent.click(
      await (
        await grid("Belgium")
      ).findByRole("button", { name: /^Kept ruled leave: / }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "“Use Default” drops all of Kept ruled leave’s settings here, its Protected days and Scheduling rules too.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Belgium")
    ).findByRole("button", { name: /^Kept ruled leave: 30 days a year/ });
    const saved = annual([aWeekAtLeast], 30);
    expect((await policies.policyAt("BE", null))?.entries[type.id]).toEqual({
      ...saved,
      counting: { ...saved.counting, proRate: true },
    });
  });
  it("are dropped when the Type stops counting per Leave year, the dialog saying so first", async () => {
    const type = await offered("Uncounted ruled leave");
    const country = await addedPolicy("LU");
    await policies.setPolicyType(country.id, type.id, annual([aWeekAtLeast]));
    open("/policies/LU");

    fireEvent.click(
      await (
        await grid("Luxembourg")
      ).findByRole("button", { name: /^Uncounted ruled leave: / }),
    );
    const form = await dialog();
    const note =
      "Not counted per Leave year, Uncounted ruled leave drops its Scheduling rules here.";
    expect(form.queryByText(note)).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(form.getByText(note)).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Per Leave year/ }));
    expect(form.queryByText(note)).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ }));
    expect(form.getByText(note)).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await (
      await grid("Luxembourg")
    ).findByRole("button", { name: /^Uncounted ruled leave: .*Doesn’t count/ });
    expect(
      (await policies.policyAt("LU", null))?.entries[type.id],
    ).toMatchObject({ counting: doesNotCount });
  });

  it("go unmentioned when the Type has none and stops counting per Leave year", async () => {
    await offered("Unruled uncounted leave");
    await addedPolicy("MT");
    open("/policies/MT");

    fireEvent.click(
      await (
        await grid("Malta")
      ).findByRole("button", { name: /^Unruled uncounted leave: / }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ }));
    expect(form.queryByText(/drops its Scheduling rules/)).toBeNull();
  });
});

describe("a Type's Scheduling rules in the Policy's Changes", () => {
  it("are counted in the Type's summary", async () => {
    const type = await offered("Logged ruled leave");
    const policy = await addedPolicy("AT");
    await policies.setPolicyType(
      policy.id,
      type.id,
      annual([fourWeeksAtMost, aWeekAtLeast]),
    );
    open("/policies/AT?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Logged ruled leaveNot set here → 25 days a year, approval in advance, no backdating, nothing carries over, 2 Scheduling rules",
    );
  });
});
