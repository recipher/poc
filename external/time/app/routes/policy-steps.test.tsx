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
import {
  type Counting,
  type DayUnit,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies";
import type { Steps } from "../lib/steps";
import { renderAt } from "../test/render";

// A Type's Steps on a Policy's page (ADR 0105): their row and dialog, what
// the Type's own dialog says of them, and that nothing else that saves the
// Type drops them. Each case uses its own Countries and Types.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

type PerYear = Extract<Counting, { per: "leaveYear" }>;

/** 10 days, 11 at 1 year 6 months and 12 at 2 years 6 months, from the next. */
const steps: Steps = {
  countFrom: "next",
  list: [
    { months: 18, allowance: 11 },
    { months: 30, allowance: 12 },
  ],
};
const stepped = (rest: Partial<PerYear> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 10,
    steps,
    carryOver: noCarryOver,
    ...rest,
  },
});
const plain = (allowance: number, unit: DayUnit = "days"): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", unit, allowance, carryOver: noCarryOver },
});

const open = (url: string) =>
  renderAt(url, data, { email: alice.email, policies, entitlements });

async function offered(name: string, settings: TypeSettings) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings);
  return added.value;
}
async function addedPolicy(country: Country, typeId?: string) {
  const added = await policies.addPolicy(country, null);
  if (!added.ok) throw new Error(`${country} was refused`);
  if (typeId) await policies.setPolicyType(added.value.id, typeId, stepped());
  return added.value;
}
const cell = async (policy: string, name: string | RegExp) =>
  within(
    await screen.findByRole("table", { name: `${policy} Policy` }),
  ).findByRole("button", { name });
/** What the Policy of `country` says of the Type now. */
const countingOf = async (country: Country, typeId: string) => {
  const entry = (await policies.policyAt(country, null))?.entries[typeId];
  return entry === undefined || entry === "withdrawn"
    ? entry
    : (entry.counting as PerYear);
};

type Dialog = ReturnType<typeof within>;
const dialog = async () => within(await screen.findByRole("dialog"));
const type = (form: Dialog, label: string, value: string) =>
  fireEvent.change(form.getByRole("spinbutton", { name: label }), {
    target: { value },
  });
const click = (form: Dialog, name: string) =>
  fireEvent.click(form.getByRole("button", { name }));
const saved = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("a Type's Steps", () => {
  it("have a row of their own, a line each, or None, and the Type's cell says by Step", async () => {
    await offered("Rowed leave", stepped());
    await offered("Stepless leave", plain(25));
    open("/policies/default");

    expect(await cell("Default", /^Rowed leave: /)).toHaveTextContent(
      /^10 days, then by Step/,
    );
    const row = await cell(
      "Default",
      "Rowed leave’s Steps: 1 year 6 months · 11 days; 2 years 6 months · 12 days",
    );
    expect(row).toHaveTextContent(
      "1 year 6 months · 11 days2 years 6 months · 12 days",
    );
    expect(await cell("Default", /^Stepless leave: /)).toHaveTextContent(
      /^25 days a year/,
    );
    expect(
      await cell("Default", "Stepless leave’s Steps: None"),
    ).toHaveTextContent("None");
  });

  it("are added and removed in their own dialog, and put in order of service on saving", async () => {
    const { id } = await offered("Edited leave", stepped());
    await addedPolicy("JP", id);
    open("/policies/JP");
    fireEvent.click(await cell("Japan", /^Edited leave’s Steps: /));
    const form = await dialog();
    expect(
      form.getByText(
        "A Worker has 10 days until the first Step. Each Step is the whole Allowance from that length of service on.",
      ),
    ).toBeVisible();
    expect(form.queryByText(/^Saving sets all/)).toBeNull();

    click(form, "Remove Step 1");
    click(form, "Add a Step");
    // A year after the last.
    expect(form.getByRole("spinbutton", { name: "Step 2, years" })).toHaveValue(
      3,
    );
    expect(
      form.getByRole("spinbutton", { name: "Step 2, months" }),
    ).toHaveValue(6);
    type(form, "Step 2, years", "0");
    type(form, "Step 2, Allowance", "10.5");
    click(form, "Save");
    await saved();

    await cell(
      "Japan",
      "Edited leave’s Steps: 6 months · 10.5 days; 2 years 6 months · 12 days",
    );
    // Which Leave year they count from stays as it was.
    expect(await countingOf("JP", id)).toMatchObject({
      allowance: 10,
      steps: {
        countFrom: "next",
        list: [
          { months: 6, allowance: 10.5 },
          { months: 30, allowance: 12 },
        ],
      },
    });
  });

  it("are refused on their own line where one doesn't give more than the one before, in hours and minutes", async () => {
    const { id } = await offered("Hourly leave", plain(195 * 60, "hours"));
    await addedPolicy("KR");
    open("/policies/KR");
    fireEvent.click(await cell("South Korea", "Hourly leave’s Steps: None"));
    const form = await dialog();
    click(form, "Add a Step");
    type(form, "Step 1, Allowance, hours", "202");
    type(form, "Step 1, Allowance, minutes", "30");
    click(form, "Add a Step");
    expect(form.getByRole("spinbutton", { name: "Step 2, years" })).toHaveValue(
      2,
    );
    type(form, "Step 2, Allowance, hours", "200");
    click(form, "Save");

    const [first, second] = within(
      form.getByRole("list", { name: "Steps" }),
    ).getAllByRole("listitem");
    expect(
      await within(second!).findByText("More than the 202h 30m before it"),
    ).toBeVisible();
    expect(within(first!).queryByText(/More than/)).toBeNull();
    expect(
      form.getByRole("spinbutton", { name: "Step 2, Allowance, hours" }),
    ).toBeInvalid();

    type(form, "Step 2, Allowance, hours", "210");
    click(form, "Save");
    await saved();
    expect(await countingOf("KR", id)).toMatchObject({
      unit: "hours",
      steps: {
        countFrom: "reachedIn",
        list: [
          { months: 12, allowance: 202 * 60 + 30 },
          { months: 24, allowance: 210 * 60 },
        ],
      },
    });
  });

  it("start from the layer above's where the Policy doesn't set the Type, saying all its settings are set here", async () => {
    const { id } = await offered(
      "Copied leave",
      stepped({
        accrual: "monthly",
        schedulingRules: [
          { kind: "shortestBlock", length: { amount: 5, unit: "days" } },
        ],
      }),
    );
    await addedPolicy("AT");
    open("/policies/AT");
    fireEvent.click(await cell("Austria", /^Copied leave’s Steps: /));
    const form = await dialog();
    expect(
      form.getByText(
        "Saving sets all of Copied leave’s settings in Austria, copied from Default: later changes there won’t reach it.",
      ),
    ).toBeVisible();
    type(form, "Step 2, Allowance", "14");
    click(form, "Save");
    await saved();

    expect(await countingOf("AT", id)).toMatchObject({
      allowance: 10,
      accrual: "monthly",
      schedulingRules: [
        { kind: "shortestBlock", length: { amount: 5, unit: "days" } },
      ],
      steps: {
        countFrom: "next",
        list: [steps.list[0], { months: 30, allowance: 14 }],
      },
    });
  });

  it("may all be removed, setting none here", async () => {
    const { id } = await offered("Emptied leave", stepped());
    await addedPolicy("DE");
    open("/policies/DE");
    fireEvent.click(await cell("Germany", /^Emptied leave’s Steps: /));
    const form = await dialog();
    click(form, "Remove Step 1");
    click(form, "Remove Step 1");
    click(form, "Save");
    await saved();
    await cell("Germany", "Emptied leave’s Steps: None");
    expect(await countingOf("DE", id)).not.toHaveProperty("steps");
  });
});

describe("a Type's Steps, when something else of it is saved", () => {
  it("are kept by its own dialog, which says they have their own row", async () => {
    const { id } = await offered("Kept leave", stepped());
    await addedPolicy("FR", id);
    open("/policies/FR");
    fireEvent.click(await cell("France", /^Kept leave: /));
    const form = await dialog();
    expect(
      form.getByText(/It rises by 2 Steps, set in their own row\.$/),
    ).toBeVisible();
    expect(
      form.getByText(
        "“Use Default” drops all of Kept leave’s settings here, its Steps, Protected days and Scheduling rules too.",
      ),
    ).toBeVisible();

    // Its Allowance can't reach its first Step's.
    type(form, "Allowance before the first Step", "11");
    click(form, "Save");
    expect(
      await form.findByText(
        "Give less than its first Step, 11 days at 1 year 6 months, or change its Steps first",
      ),
    ).toBeVisible();
    type(form, "Allowance before the first Step", "9");
    click(form, "Save");
    await saved();
    expect(await countingOf("FR", id)).toMatchObject({ allowance: 9, steps });
  });

  it("are copied from the layer above by its own dialog, where the Policy doesn't set it", async () => {
    const { id } = await offered("Newly set leave", stepped());
    await addedPolicy("ES");
    open("/policies/ES");
    fireEvent.click(await cell("Spain", /^Newly set leave: /));
    const form = await dialog();
    type(form, "Allowance before the first Step", "8");
    click(form, "Save");
    await saved();
    expect(await countingOf("ES", id)).toMatchObject({ allowance: 8, steps });
  });

  it("are kept by its Protected days' and its Scheduling rules' dialogs", async () => {
    const { id } = await offered("Neighbour leave", stepped());
    await addedPolicy("IT", id);
    for (const row of ["Protected days", "Scheduling rules"]) {
      open("/policies/IT");
      fireEvent.click(
        await cell("Italy", new RegExp(`^Neighbour leave’s ${row}: `)),
      );
      click(await dialog(), "Save");
      await saved();
      expect(await countingOf("IT", id)).toMatchObject({ steps });
      cleanup();
    }
  });

  it("are dropped where its unit changes or it stops counting per Leave year, the dialog saying so first", async () => {
    const { id } = await offered("Changed leave", stepped());
    await addedPolicy("PT", id);
    open("/policies/PT");
    fireEvent.click(await cell("Portugal", /^Changed leave: /));
    const form = await dialog();
    const uncounted =
      "Not counted per Leave year, Changed leave drops its Steps here.";
    fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ }));
    expect(form.getByText(uncounted)).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Per Leave year/ }));
    expect(form.queryByText(uncounted)).toBeNull();

    const inHours =
      "Counted in hours now, Changed leave drops its Steps here: set them again in their own row.";
    expect(form.queryByText(inHours)).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    expect(form.getByText(inHours)).toBeVisible();
    // Back in days, they're there again.
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    expect(form.queryByText(inHours)).toBeNull();
    expect(
      form.getByRole("spinbutton", { name: "Allowance before the first Step" }),
    ).toBeVisible();

    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    type(form, "Allowance, hours", "80");
    click(form, "Save");
    await saved();
    expect(await countingOf("PT", id)).toMatchObject({
      unit: "hours",
      allowance: 80 * 60,
    });
    expect(await countingOf("PT", id)).not.toHaveProperty("steps");
  });
});

describe("a Type's Steps in the Policy's History", () => {
  it("are listed in full, before and after, with which Leave year they count for", async () => {
    const days = await offered("Logged leave", stepped());
    const { id } = await addedPolicy("PL", days.id);
    await policies.setPolicyType(
      id,
      days.id,
      stepped({
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 12, allowance: 13 }],
        },
      }),
    );
    open("/policies/PL?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Logged leave10 days, then 11 at 1 year 6 months, 12 at 2 years 6 months (each counts from the next Leave year), approval in advance, no backdating, nothing carries over → 10 days, then 13 at 1 year (each counts for the Leave year it’s reached in), approval in advance, no backdating, nothing carries over",
    );
  });

  it("are listed in hours and minutes for a Type in hours", async () => {
    const hourly = await offered("Logged hourly leave", plain(1));
    const { id } = await addedPolicy("RO");
    await policies.setPolicyType(
      id,
      hourly.id,
      stepped({
        unit: "hours",
        allowance: 195 * 60,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 12, allowance: 202 * 60 + 30 }],
        },
      }),
    );
    open("/policies/RO?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      /→ 195h, then 202h 30m at 1 year \(each counts for the Leave year it’s reached in\)/,
    );
  });
});
