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
  type DayUnit,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies";
import type { Steps } from "../lib/steps";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// A Type's Steps on a Policy's page (ADR 0105): their row and dialog, what
// the Type's own dialog says of them, and that nothing else that saves the
// Type drops them. Each case uses its own Countries and Types.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

/** 10 days, 11 at 1 year 6 months and 12 at 2 years 6 months, from the next. */
const steps: Steps = {
  countFrom: "next",
  list: [
    { months: 18, allowance: 11 },
    { months: 30, allowance: 12 },
  ],
};
const stepped = (rest: Partial<PerLeaveYear> = {}): TypeSettings => ({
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
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}
async function addedPolicy(country: Country, typeId?: string) {
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(`${country} was refused`);
  if (typeId)
    await policies.setPolicyType(added.value.id, typeId, stepped(), setUpDay);
  return added.value;
}
const cell = async (policy: string, name: string | RegExp) =>
  within(
    await screen.findByRole("table", { name: `${policy} Policy` }),
  ).findByRole("button", { name });
/** What the Policy of `country` says of the Type now. */
const countingOf = async (country: Country, typeId: string) => {
  const entry = (
    await policies.policyAt({ country, region: null, accountId: null })
  )?.entries[typeId];
  return entry === undefined || entry === "withdrawn"
    ? entry
    : (entry.counting as PerLeaveYear);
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
      "Rowed leave’s Steps: 1 year 6 months · 11 days; 2 years 6 months · 12 days. Counts from the next Leave year",
    );
    expect(row).toHaveTextContent(
      "1 year 6 months · 11 days2 years 6 months · 12 daysCounts from the next Leave year",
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
        "A Worker has 10 days until the first Step. Each Step is the whole Allowance from that Length of service on.",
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
      "Edited leave’s Steps: 6 months · 10.5 days, added; 1 year 6 months · 11 days, left out; 2 years 6 months · 12 days. Counts from the next Leave year",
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
    await cell(
      "Germany",
      "Emptied leave’s Steps: None; 1 year 6 months · 11 days, left out; 2 years 6 months · 12 days, left out",
    );
    expect(await countingOf("DE", id)).not.toHaveProperty("steps");
  });
});

describe("a Type's Steps against the layer above's", () => {
  /** A Type the Default gives by `steps`, `own` in `country`. */
  async function against(country: Country, name: string, own: TypeSettings) {
    const type = await offered(name, stepped());
    const { id } = await addedPolicy(country);
    await policies.setPolicyType(id, type.id, own, setUpDay);
    return type;
  }
  /** 10 days, `list` under "reachedIn". */
  const by = (...list: Steps["list"]) =>
    stepped({ steps: { countFrom: "reachedIn", list } });

  it("are marked in the row where they differ, added, or left out, only where the Policy sets the Type", async () => {
    await against(
      "BE",
      "Marked leave",
      by(
        { months: 18, allowance: 11 },
        { months: 24, allowance: 13 },
        { months: 36, allowance: 14 },
      ),
    );
    await offered("Unmarked leave", stepped());
    open("/policies/BE");
    const row = await cell(
      "Belgium",
      "Marked leave’s Steps: 1 year 6 months · 11 days; 2 years · 13 days, added; 2 years 6 months · 12 days, left out; 3 years · 14 days, added. Counts for the Leave year it’s reached in",
    );
    expect(within(row).getAllByText("added")).toHaveLength(2);
    expect(
      within(row).getByText("2 years 6 months · 12 days").closest("s"),
    ).not.toBeNull();
    const inherited = await cell("Belgium", /^Unmarked leave’s Steps: /);
    expect(within(inherited).queryByText("added")).toBeNull();
    cleanup();

    await against("FI", "Bettered leave", by({ months: 18, allowance: 12 }));
    open("/policies/FI");
    const bettered = await cell(
      "Finland",
      /^Bettered leave’s Steps: 1 year 6 months · 12 days \(Default: 11 days\); /,
    );
    expect(within(bettered).getByText("Default: 11 days")).toBeVisible();
  });

  it("are marked in the dialog as they're typed, with a note where they give less, saved all the same", async () => {
    const { id } = await against("DK", "Lesser leave", stepped());
    open("/policies/DK");
    fireEvent.click(await cell("Denmark", /^Lesser leave’s Steps: /));
    const form = await dialog();
    const line = (index: number) =>
      within(
        within(form.getByRole("list", { name: "Steps" })).getAllByRole(
          "listitem",
        )[index]!,
      );
    expect(form.queryByText(/^Less than/)).toBeNull();
    expect(form.queryByText("added")).toBeNull();

    type(form, "Step 1, Allowance", "10.5");
    expect(line(0).getByText("Default: 11 days")).toBeVisible();
    expect(
      form.getByText(
        "Less than Default gives: at 1 year 6 months’ service, 10.5 days here and 11 days there. Allowed, but is it meant?",
      ),
    ).toBeVisible();
    type(form, "Step 2, years", "4");
    expect(line(1).getByText("added")).toBeVisible();
    const leftOut = within(
      form.getByRole("list", { name: "Default’s Steps left out" }),
    );
    expect(
      leftOut.getByText("2 years 6 months · 12 days").closest("s"),
    ).not.toBeNull();
    click(form, "Save");
    await saved();
    expect(await countingOf("DK", id)).toMatchObject({
      steps: {
        list: [
          { months: 18, allowance: 10.5 },
          { months: 54, allowance: 12 },
        ],
      },
    });
  });

  it("can start again from the layer above's, and which Leave year they count from", async () => {
    const { id } = await against(
      "LU",
      "Restored leave",
      by({ months: 6, allowance: 20 }),
    );
    open("/policies/LU");
    fireEvent.click(await cell("Luxembourg", /^Restored leave’s Steps: /));
    const form = await dialog();
    click(form, "Start again from Default’s");
    expect(form.queryByText("added")).toBeNull();
    expect(
      form.getByRole("radio", { name: "From the next Leave year" }),
    ).toBeChecked();
    click(form, "Save");
    await saved();
    expect(await countingOf("LU", id)).toMatchObject({ steps });
  });

  it("start again with each amount said afresh, where the layer above's are in another unit", async () => {
    await against("CZ", "Afresh leave", plain(80 * 60, "hours"));
    open("/policies/CZ");
    fireEvent.click(await cell("Czechia", /^Afresh leave’s Steps: /));
    const form = await dialog();
    click(form, "Start again from Default’s");
    expect(
      form.getByRole("spinbutton", { name: "Step 1, months" }),
    ).toHaveValue(6);
    expect(
      form.getByRole("spinbutton", { name: "Step 1, Allowance, hours" }),
    ).toHaveValue(null);
    expect(
      form.getByText("Counted in hours here, each amount is said afresh."),
    ).toBeVisible();
    expect(form.queryByText(/^Less than/)).toBeNull();
  });

  it("offer nothing to start again from where the layer above has none", async () => {
    await offered("Unstepped leave", plain(10));
    await addedPolicy("SK");
    open("/policies/SK");
    fireEvent.click(await cell("Slovakia", "Unstepped leave’s Steps: None"));
    const form = await dialog();
    expect(form.queryByRole("button", { name: /^Start again/ })).toBeNull();
    // Nor a choice of Leave year, with no Step to count.
    expect(form.queryByRole("radio")).toBeNull();
  });
});

describe("which Leave year a Type's Steps count for", () => {
  it("is chosen in their dialog, with a note where that's later than the layer above", async () => {
    const reachedIn: Steps = { ...steps, countFrom: "reachedIn" };
    const { id } = await offered("Later leave", stepped({ steps: reachedIn }));
    await addedPolicy("HU");
    open("/policies/HU");
    fireEvent.click(await cell("Hungary", /^Later leave’s Steps: /));
    const form = await dialog();
    const choice = within(
      form.getByRole("group", {
        name: "A Step reached partway through a Leave year counts",
      }),
    );
    expect(
      choice.getByRole("radio", { name: "For the whole of that Leave year" }),
    ).toBeChecked();
    const later =
      "Later than Default, where a Step counts for the whole of the Leave year it’s reached in. Allowed, but is it meant?";
    expect(form.queryByText(later)).toBeNull();
    fireEvent.click(
      choice.getByRole("radio", { name: "From the next Leave year" }),
    );
    expect(form.getByText(later)).toBeVisible();
    click(form, "Save");
    await saved();
    await cell(
      "Hungary",
      /^Later leave’s Steps: .*\. Counts from the next Leave year$/,
    );
    expect(await countingOf("HU", id)).toMatchObject({ steps });
  });
});

describe("a Type's Steps filled in from a rule", () => {
  it("are South Korea's ten, in place of any there, and only they are kept", async () => {
    const { id } = await offered("Ruled leave", plain(15));
    await addedPolicy("NZ");
    open("/policies/NZ");
    fireEvent.click(await cell("New Zealand", "Ruled leave’s Steps: None"));
    const form = await dialog();
    click(form, "Add a Step");
    click(form, "Fill in from a rule, such as 1 more every 2 years");
    const rule = within(form.getByRole("group", { name: "Rule" }));
    type(rule, "How much more", "1");
    type(rule, "Every how many years", "2");
    type(rule, "From how many years", "3");
    type(rule, "Up to", "15");
    click(rule, "Replace the Steps");
    // It gives none, so the one there stays.
    expect(rule.getByRole("alert")).toHaveTextContent(
      "That gives no Steps. Give more than 0, in whole years from 1 to 50, up to more than the 15 days before them.",
    );
    expect(
      form.getByRole("spinbutton", { name: "Step 1, years" }),
    ).toBeVisible();
    type(rule, "Up to", "25");
    click(rule, "Replace the Steps");
    expect(form.queryByRole("group", { name: "Rule" })).toBeNull();
    expect(
      within(form.getByRole("list", { name: "Steps" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(10);
    click(form, "Save");
    await saved();
    expect((await countingOf("NZ", id)) as PerLeaveYear).toMatchObject({
      allowance: 15,
      steps: {
        countFrom: "reachedIn",
        list: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25].map(
          (allowance, index) => ({ months: 36 + index * 24, allowance }),
        ),
      },
    });
  });

  it("are filled in by Enter, not saved, in hours and minutes", async () => {
    await offered("Hourly ruled leave", plain(195 * 60, "hours"));
    await addedPolicy("SG");
    open("/policies/SG");
    fireEvent.click(await cell("Singapore", /^Hourly ruled leave’s Steps: /));
    const form = await dialog();
    click(form, "Fill in from a rule, such as 1 more every 2 years");
    type(form, "How much more, hours", "7");
    type(form, "How much more, minutes", "30");
    type(form, "Up to, hours", "210");
    fireEvent.keyDown(form.getByRole("spinbutton", { name: "Up to, hours" }), {
      key: "Enter",
    });
    expect(
      ["hours", "minutes"].map(
        (part) =>
          (
            form.getByRole("spinbutton", {
              name: `Step 1, Allowance, ${part}`,
            }) as HTMLInputElement
          ).value,
      ),
    ).toEqual(["202", "30"]);
    expect(
      form.getByRole("spinbutton", { name: "Step 2, Allowance, hours" }),
    ).toHaveValue(210);
    expect(form.getByRole("button", { name: "Save" })).toBeEnabled();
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

  it("are swapped for the layer above's in a unit that uses, its own dialog saying so first", async () => {
    const hourly: Steps = {
      countFrom: "reachedIn",
      list: [{ months: 12, allowance: 90 * 60 }],
    };
    const { id } = await offered(
      "Swapped leave",
      stepped({ unit: "hours", allowance: 80 * 60, steps: hourly }),
    );
    await addedPolicy("SE");
    await addedPolicy("NO");
    const ids = {
      SE: (await policies.policyAt({
        country: "SE",
        region: null,
        accountId: null,
      }))!.id,
      NO: (await policies.policyAt({
        country: "NO",
        region: null,
        accountId: null,
      }))!.id,
    };
    await policies.setPolicyType(
      ids.SE,
      id,
      stepped({ unit: "days" }),
      setUpDay,
    );
    await policies.setPolicyType(ids.NO, id, plain(10), setUpDay);

    open("/policies/SE");
    fireEvent.click(await cell("Sweden", /^Swapped leave: /));
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    expect(
      form.getByText(
        "Counted in hours now, Swapped leave drops its Steps here and takes Default’s: change them in their own row.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    expect(form.queryByText(/takes Default’s/)).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    click(form, "Save");
    await saved();
    expect(await countingOf("SE", id)).toMatchObject({ steps: hourly });
    cleanup();

    // With none of its own, it gains them.
    open("/policies/NO");
    fireEvent.click(await cell("Norway", /^Swapped leave: /));
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    expect(
      form.getByText(
        "Counted in hours now, Swapped leave takes Default’s Steps here: change them in their own row.",
      ),
    ).toBeVisible();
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
      setUpDay,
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
      setUpDay,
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
