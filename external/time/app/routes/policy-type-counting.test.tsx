import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  type CarryOverRule,
  type Counting,
  doesNotCount,
  noCarryOver,
} from "../lib/policies";
import {
  annual,
  dialog,
  grid,
  perYear,
  policyPages,
} from "../test/policy-page";
import { press } from "../test/press";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// How a Type counts, set in a Policy's grid.
// Each case uses its own Countries and Types, so none clashes with another's.

const { policies, open, offered, addedPolicy } = await policyPages();

describe("a Type's carry-over rule in the grid", () => {
  it("is a third line of a Type that counts, from whichever layer sets the Type, and nothing for one that doesn't", async () => {
    const type = await offered("Rolled leave");
    const absence = await policies.addType({
      name: "Rolled absence",
      family: "absence",
    });
    if (!absence.ok) throw new Error("Rolled absence was refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      absence.value.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: doesNotCount,
      },
      setUpDay,
    );
    const country = await addedPolicy("UZ");
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(25, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: true,
        protectedBy: [],
      }),
      setUpDay,
    );
    open("/policies/UZ");

    const table = await grid("Uzbekistan");
    const row = (name: string) =>
      within(
        table
          .getByRole("rowheader", { name: new RegExp(`^${name}`) })
          .closest("tr")!,
      ).getAllByRole("cell");
    const [byDefault, inCountry] = row("Rolled leave");
    expect(byDefault).toHaveTextContent("Nothing carries over");
    expect(inCountry).toHaveTextContent(
      "Up to 5 days carry over, for 3 months · a deficit carries",
    );
    expect(
      within(inCountry).getByRole("button", { name: /^Rolled leave: / }),
    ).toHaveAccessibleName(
      "Rolled leave: 25 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months, a deficit carries",
    );
    const [absenceCell] = row("Rolled absence");
    expect(absenceCell).not.toHaveTextContent(/carr/);
  });

  it("starts as the Policy's own in its dialog, not the layer above's, so changing the Allowance keeps it", async () => {
    const type = await offered("Own-rule leave");
    const country = await addedPolicy("TJ");
    const rule: CarryOverRule = {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    };
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(28, rule),
      setUpDay,
    );
    open("/policies/TJ");

    fireEvent.click(
      await (
        await grid("Tajikistan")
      ).findByRole("button", { name: /^Own-rule leave: / }),
    );
    const form = await dialog();
    expect(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    ).toBeChecked();
    expect(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
    ).toHaveValue(5);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    await press(form, "Save");

    expect(
      await (
        await grid("Tajikistan")
      ).findByRole("button", {
        name: "Own-rule leave: 30 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months",
      }),
    ).toBeVisible();
  });

  it("carries with no limit, for up to 60 months, as the cell and the Changes say", async () => {
    const type = await offered("Boundless leave");
    await addedPolicy("IT");
    open("/policies/IT");

    fireEvent.click(
      await (
        await grid("Italy")
      ).findByRole("button", { name: /^Boundless leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.click(form.getByRole("checkbox", { name: "No limit" }));
    expect(
      form.queryByRole("spinbutton", { name: "Most days carried over" }),
    ).toBeNull();
    await chooseOption(form, "Carried days last", "For 18 months");
    expect(
      form.getByText(
        "A Worker with 7 days left when the Leave year ends takes 7 into the next, to use in its first 18 months. One who is 2 days over starts the next afresh.",
      ),
    ).toBeVisible();
    await press(form, "Save");

    const set = await (
      await grid("Italy")
    ).findByRole("button", {
      name: "Boundless leave: 25 days a year, approval in advance, no backdating, all that’s left carries over, for 18 months",
    });
    expect(set).toHaveTextContent(
      "All that’s left carries over, for 18 months",
    );
    expect(
      (
        await policies.policyAt({
          country: "IT",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toMatchObject({
      counting: {
        carryOver: { tiers: [{ cap: "unlimited", expiryMonths: 18 }] },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(again.getByRole("checkbox", { name: "No limit" })).toBeChecked();
    await chooseOption(again, "Carried days last", "For 60 months");
    await press(again, "Save");
    expect(
      await (
        await grid("Italy")
      ).findByRole("button", {
        name: /all that’s left carries over, for 60 months$/,
      }),
    ).toBeVisible();

    open("/policies/IT?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Boundless leave25 days a year, approval in advance, no backdating, all that’s left carries over, for 18 months → 25 days a year, approval in advance, no backdating, all that’s left carries over, for 60 months",
    );
  });

  it("takes a second Tier lasting longer than the first, as the cell, the dialog and the Changes say, and removes it", async () => {
    const type = await offered("Two-tier leave");
    await addedPolicy("NL");
    open("/policies/NL");

    fireEvent.click(
      await (
        await grid("Netherlands")
      ).findByRole("button", { name: /^Two-tier leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "20" } },
    );
    await chooseOption(form, "Carried days last", "For 6 months");
    fireEvent.click(form.getByRole("button", { name: "Add a second Tier" }));
    expect(
      form.queryByRole("button", { name: "Add a second Tier" }),
    ).toBeNull();
    fireEvent.click(
      form.getByRole("checkbox", { name: "No limit in the second Tier" }),
    );
    await chooseOption(form, "Second Tier’s days last", "For 60 months");
    expect(
      form.getByText(
        "A Worker with 7 days left when the Leave year ends takes 7 into the next, to use in its first 60 months. One who is 2 days over starts the next afresh.",
      ),
    ).toBeVisible();
    await press(form, "Save");

    const set = await (
      await grid("Netherlands")
    ).findByRole("button", {
      name: "Two-tier leave: 25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months",
    });
    expect(set).toHaveTextContent(
      "Up to 20 days for 6 months · then no limit for 60 months",
    );
    expect(
      (
        await policies.policyAt({
          country: "NL",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toMatchObject({
      counting: {
        carryOver: {
          tiers: [
            { cap: 20, expiryMonths: 6 },
            { cap: "unlimited", expiryMonths: 60 },
          ],
        },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(
      again.getByRole("checkbox", { name: "No limit in the second Tier" }),
    ).toBeChecked();
    fireEvent.click(again.getByRole("button", { name: "Remove" }));
    await press(again, "Save");
    expect(
      await (
        await grid("Netherlands")
      ).findByRole("button", {
        name: "Two-tier leave: 25 days a year, approval in advance, no backdating, up to 20 days carry over, for 6 months",
      }),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "NL",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toMatchObject({
      counting: { carryOver: { tiers: [{ cap: 20, expiryMonths: 6 }] } },
    });
    expect(
      (
        await policies.policyAt({
          country: "NL",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).not.toHaveProperty("counting.carryOver.tiers.1");

    open("/policies/NL?view=changes");
    const [removed, added] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(removed).toHaveTextContent(
      "Two-tier leave25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months → 25 days a year, approval in advance, no backdating, up to 20 days carry over, for 6 months",
    );
    expect(added).toHaveTextContent(
      "Not set here → 25 days a year, approval in advance, no backdating, up to 20 days for 6 months, then no limit for 60 months",
    );
  });

  it("refuses a second Tier that lasts no longer than the first, saving nothing", async () => {
    const type = await offered("Short second leave");
    await addedPolicy("DK");
    open("/policies/DK");

    fireEvent.click(
      await (
        await grid("Denmark")
      ).findByRole("button", { name: /^Short second leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    await chooseOption(form, "Carried days last", "For 6 months");
    fireEvent.click(form.getByRole("button", { name: "Add a second Tier" }));
    fireEvent.change(
      form.getByRole("spinbutton", {
        name: "Most days carried over in the second Tier",
      }),
      { target: { value: "5" } },
    );
    await chooseOption(form, "Second Tier’s days last", "For 6 months");
    await press(form, "Save");

    expect(
      await form.findByText(
        "Make the second Tier last longer than the first: its days are filled first",
      ),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "DK",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toBe(undefined);
  });

  it("refuses an expiry beyond 60 months with a field error, saving nothing", async () => {
    const type = await offered("Long-kept leave");
    await addedPolicy("AT");
    open("/policies/AT");

    fireEvent.click(
      await (
        await grid("Austria")
      ).findByRole("button", { name: /^Long-kept leave: / }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    // As a tampered form would send it: the list offers no more than 60.
    const expiry = document.querySelector<HTMLInputElement>(
      'input[name="carryOverExpiry"]',
    )!;
    expiry.value = "61";
    await press(form, "Save");

    expect(
      await form.findByText(/^Choose how long carried days last/),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "AT",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toBe(undefined);
  });

  it("is said in the Policy's Changes, as part of the Type's settings", async () => {
    const type = await offered("Recorded leave");
    const policy = await addedPolicy("UG");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perYear(25, {
        tiers: [{ cap: 2, expiryMonths: null }],
        deficitCarries: false,
        protectedBy: [],
      }),
      setUpDay,
    );
    open("/policies/UG?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Recorded leaveNot set here → 25 days a year, approval in advance, no backdating, up to 2 days carry over",
    );
  });
});

describe("a Type's Waiting period", () => {
  it("is set in the Type's dialog by its length, unit and variant, as the cell and the Changes say, and refused without a length", async () => {
    const type = await offered("Waited leave");
    await addedPolicy("TD");
    open("/policies/TD");

    fireEvent.click(
      await (
        await grid("Chad")
      ).findByRole("button", { name: /^Waited leave: / }),
    );
    const form = await dialog();
    await chooseOption(form, "Waiting period", "In months");
    await chooseOption(
      form,
      "During the Waiting period",
      "Earned from the Start date, credited once it’s over",
    );
    await press(form, "Save");
    expect(
      await form.findByText("Give a Waiting period of 1 to 24 months"),
    ).toBeVisible();
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Waiting period length" }),
      { target: { value: "6" } },
    );
    await press(form, "Save");

    const set = await (
      await grid("Chad")
    ).findByRole("button", {
      name: "Waited leave: 25 days a year, approval in advance, no backdating, nothing carries over, a Waiting period of 6 months, credited once it’s over",
    });
    expect(set).toHaveTextContent("Waiting period of 6 months");
    expect(
      (
        await policies.policyAt({
          country: "TD",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toMatchObject({
      counting: {
        waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
      },
    });

    fireEvent.click(set);
    const again = await dialog();
    expect(
      again.getByRole("spinbutton", { name: "Waiting period length" }),
    ).toHaveValue(6);
    await chooseOption(again, "Waiting period", "None");
    await press(again, "Save");
    expect(
      await (
        await grid("Chad")
      ).findByRole("button", {
        name: /nothing carries over, no Waiting period$/,
      }),
    ).toBeVisible();

    open("/policies/TD?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Waited leave25 days a year, approval in advance, no backdating, nothing carries over, a Waiting period of 6 months, credited once it’s over → 25 days a year, approval in advance, no backdating, nothing carries over, no Waiting period",
    );
  });
});

describe("a Type's unit", () => {
  /** The Type named `name`'s button in the grid named `policy`. */
  const typeButton = async (policy: string, name: string) =>
    (await grid(policy)).findByRole("button", {
      name: new RegExp(`^${name}: `),
    });

  it("is chosen in the Type's dialog, Days or Hours, each with its hint, and Weeks too for a Type counted per Arrival", async () => {
    await offered("Unit choice leave");
    await addedPolicy("GL");
    open("/policies/GL");

    fireEvent.click(await typeButton("Greenland", "Unit choice leave"));
    const form = await dialog();
    const counted = within(
      form.getByRole("radiogroup", { name: "Counted in" }),
    );
    expect(
      counted.getByRole("radio", { name: /^As the layers above: Days/ }),
    ).toBeChecked();
    expect(counted.getByRole("radio", { name: /^Days/ })).not.toBeChecked();
    expect(
      counted.getByText("Every Working day costs 1, a Half day 0.5"),
    ).toBeVisible();
    expect(
      counted.getByText(
        "A Working day costs its length that date, a Half day half",
      ),
    ).toBeVisible();
    expect(counted.queryByRole("radio", { name: /^Weeks/ })).toBeNull();

    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));

    expect(counted.getByRole("radio", { name: /^Weeks/ })).toBeChecked();
    expect(
      counted.getByRole("radio", { name: /^Calendar days/ }),
    ).toBeVisible();
    expect(counted.getAllByRole("radio")).toHaveLength(4);
  });

  it("is left to the layers above unless chosen, and set where chosen, days included", async () => {
    const type = await offered("Unit left leave");
    await addedPolicy("PW");
    open("/policies/PW");

    fireEvent.click(await typeButton("Palau", "Unit left leave"));
    let form = await dialog();
    await press(form, "Save");
    const left = {
      ...annual,
      counting: { ...annual.counting, proRate: true },
    } as const;
    await waitFor(async () =>
      expect(
        (
          await policies.policyAt({
            country: "PW",
            region: null,
            accountId: null,
          })
        )?.entries[type.id],
      ).toEqual(left),
    );

    fireEvent.click(await typeButton("Palau", "Unit left leave"));
    form = await dialog();
    expect(
      form.getByRole("radio", { name: /^As the layers above: Days/ }),
    ).toBeChecked();
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    await press(form, "Save");

    await waitFor(async () =>
      expect(
        (
          await policies.policyAt({
            country: "PW",
            region: null,
            accountId: null,
          })
        )?.entries[type.id],
      ).toEqual({
        ...left,
        counting: { ...left.counting, unit: "days" },
      }),
    );
  });

  it("restates the Default's own Allowance and Carry-over cap in a warning when its unit changes", async () => {
    await offered(
      "Default restated leave",
      perYear(20, { ...noCarryOver, tiers: [{ cap: 4, expiryMonths: 3 }] }),
    );
    open("/policies/default");

    fireEvent.click(await typeButton("Default", "Default restated leave"));
    const form = await dialog();
    expect(
      form.queryByRole("radio", { name: /^As the layers above/ }),
    ).toBeNull();
    expect(form.queryByTestId("restating")).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));

    const restating = within(form.getByTestId("restating"));
    expect(
      restating.getByText(
        "Now it gives 20 days a year, carrying over up to 4 days. Counted in hours, it says its Allowance and Carry-over cap afresh.",
      ),
    ).toBeVisible();
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(null);
    expect(
      restating.getByRole("button", { name: "Use 160h (20 days × 8h)" }),
    ).toBeVisible();
    expect(restating.getByRole("button", { name: "Use 32h" })).toBeVisible();
  });

  it("restates the Allowance and Carry-over cap in a warning where it differs from the layers above, refusing to save until both are given", async () => {
    await offered(
      "Restated leave",
      perYear(25, { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: 3 }] }),
    );
    const policy = await addedPolicy("FO");
    await policies.setStandardDay(policy.id, 450, "2026-06-15");
    open("/policies/FO");

    fireEvent.click(await typeButton("Faroe Islands", "Restated leave"));
    const form = await dialog();
    expect(form.queryByTestId("restating")).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));

    const restating = within(form.getByTestId("restating"));
    expect(restating.getByRole("note")).toHaveAttribute("data-tone", "warning");
    expect(
      restating.getByText(
        "Default gives 25 days a year, carrying over up to 5 days. Counted in hours, this Policy says its own Allowance and Carry-over cap.",
      ),
    ).toBeVisible();
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(null);
    expect(
      restating.getByRole("spinbutton", { name: "Most carried over, hours" }),
    ).toHaveValue(null);
    await press(form, "Save");

    expect(
      await form.findByText(/^Give an Allowance in whole hours and minutes/),
    ).toBeVisible();
    expect(
      form.getByText(/^Give the most carried over in whole hours and minutes/),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "FO",
          region: null,
          accountId: null,
        })
      )?.entries,
    ).toEqual({});

    fireEvent.click(
      restating.getByRole("button", {
        name: "Use 187h 30m (25 days × 7h 30m)",
      }),
    );
    fireEvent.click(restating.getByRole("button", { name: "Use 37h 30m" }));
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(187);
    expect(
      restating.getByRole("spinbutton", { name: "Allowance, minutes" }),
    ).toHaveValue(30);
    await press(form, "Save");

    const set = await (
      await grid("Faroe Islands")
    ).findByRole("button", {
      name: "Restated leave: 187h 30m a year, approval in advance, no backdating, up to 37h 30m carry over, for 3 months",
    });
    expect(set).toHaveTextContent("187h 30m a year");
    expect(set).toHaveTextContent("Up to 37h 30m carry over, for 3 months");
  });

  it("says in the Changes what carries over in hours, in both Tiers", async () => {
    const type = await offered("Chronicled hours");
    const policy = await addedPolicy("MZ");
    const inHours = perYear(12_000, {
      ...noCarryOver,
      tiers: [
        { cap: 2250, expiryMonths: 3 },
        { cap: 600, expiryMonths: 60 },
      ],
    });
    await policies.setPolicyType(
      policy.id,
      type.id,
      {
        ...inHours,
        counting: { ...inHours.counting, unit: "hours" } as Counting,
      },
      setUpDay,
    );
    open("/policies/MZ?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "200h a year, approval in advance, no backdating, up to 37h 30m for 3 months, then up to 10h for 60 months",
    );
  });

  it("has a layer counting in another unit state each of its Tiers' caps", async () => {
    await offered(
      "Restated tiers",
      perYear(25, {
        ...noCarryOver,
        tiers: [
          { cap: 20, expiryMonths: 6 },
          { cap: 5, expiryMonths: 60 },
        ],
      }),
    );
    await addedPolicy("BG");
    open("/policies/BG");

    fireEvent.click(await typeButton("Bulgaria", "Restated tiers"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    const secondCap = form.getByRole("spinbutton", {
      name: "Most carried over in the second Tier, hours",
    });
    expect(secondCap).toHaveValue(null);
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Allowance, hours" }),
      { target: { value: "200" } },
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most carried over, hours" }),
      { target: { value: "160" } },
    );
    await press(form, "Save");

    expect(
      await form.findByText(
        /^Give the most carried over in whole hours and minutes/,
      ),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "BG",
          region: null,
          accountId: null,
        })
      )?.entries,
    ).toEqual({});

    fireEvent.change(secondCap, { target: { value: "40" } });
    await press(form, "Save");
    // The open dialog hides the grid. On a loaded CI runner this save and
    // the page's reload outlasted the shared wait (vitest.setup.ts), so the
    // close gets longer, and the test room for it (below).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 15_000,
    });
    expect(
      await (
        await grid("Bulgaria")
      ).findByRole("button", {
        name: "Restated tiers: 200h a year, approval in advance, no backdating, up to 160h for 6 months, then up to 40h for 60 months",
      }),
    ).toBeVisible();
  }, 30_000);

  it("goes back to the layer above's amounts when its unit is chosen again", async () => {
    await offered("Changed back leave");
    await addedPolicy("GI");
    open("/policies/GI");

    fireEvent.click(await typeButton("Gibraltar", "Changed back leave"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));

    expect(form.queryByTestId("restating")).toBeNull();
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(25);
  });
});

describe("a Type's Pro-rate setting", () => {
  /** The Type named `name`'s button in the grid named `policy`. */
  const typeButton = async (policy: string, name: string) =>
    (await grid(policy)).findByRole("button", {
      name: new RegExp(`^${name}: `),
    });

  it("is a checkbox in the Type's dialog, on by default, with a part-time Worker's share worked out, and the cell says so", async () => {
    await offered("Pro-rated leave");
    await addedPolicy("NU");
    open("/policies/NU");

    const button = await typeButton("Niue", "Pro-rated leave");
    expect(button).toHaveTextContent("Pro-rated by Working pattern");
    fireEvent.click(button);
    const form = await dialog();
    const checkbox = form.getByRole("checkbox", {
      name: "Pro-rate by Working pattern",
    });
    expect(checkbox).toBeChecked();
    expect(
      form.getByText(
        "Against the Full-time week (Working week × 8h): a Worker on Mon–Thu, 7h 30m a day, where the Working week is Monday to Friday, gets 20 days of 25 days.",
      ),
    ).toBeVisible();

    fireEvent.click(checkbox);
    expect(
      form.getByText(
        "Every Worker gets the whole Allowance, whatever their Working pattern.",
      ),
    ).toBeVisible();
    await press(form, "Save");

    expect(
      await (
        await grid("Niue")
      ).findByRole("button", { name: /^Pro-rated leave: .*not pro-rated/ }),
    ).toHaveTextContent("Not pro-rated");
    const types = await policies.listTypes();
    const id = types.find(({ name }) => name === "Pro-rated leave")!.id;
    const entry = (
      await policies.policyAt({ country: "NU", region: null, accountId: null })
    )?.entries[id];
    expect(entry !== "withdrawn" && entry?.counting).toMatchObject({
      per: "leaveYear",
      proRate: false,
    });
  });

  it("is not offered for a Type counted per Arrival", async () => {
    await offered("Arrival only leave");
    await addedPolicy("TK");
    open("/policies/TK");

    fireEvent.click(await typeButton("Tokelau", "Arrival only leave"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(
      form.queryByRole("checkbox", { name: "Pro-rate by Working pattern" }),
    ).toBeNull();
  });
});
