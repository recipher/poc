import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { doesNotCount, noCarryOver, type TypeSettings } from "../lib/policies";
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

// What protects or pauses a Type, and one counted per Arrival, set in a
// Policy's grid.
// Each case uses its own Countries and Types, so none clashes with another's.

const { policies, open, offered, addedPolicy } = await policyPages();

const acme = seededAccount("Acme Construction");

describe("a Type's Protected days", () => {
  /** Adds a Type of `family`, offered in no Policy. */
  async function addedType(name: string, family: "leave" | "absence") {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value;
  }

  it("are a row under each Type that counts per Leave year, a line for each protecting Type, or None", async () => {
    const maternity = await addedType("Shielding maternity leave", "leave");
    const sickness = await addedType("Shielding sickness", "absence");
    const type = await offered("Shielded leave");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      sickness.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: doesNotCount,
      },
      setUpDay,
    );
    const country = await addedPolicy("MZ");
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(25, {
        ...noCarryOver,
        protectedBy: [
          { typeId: maternity.id, expiryMonths: 12 },
          { typeId: sickness.id, expiryMonths: null },
        ],
      }),
      setUpDay,
    );
    open("/policies/MZ");

    const table = await grid("Mozambique");
    const rows = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(rows.indexOf("Protected days", rows.indexOf("Shielded leave"))).toBe(
      rows.indexOf("Shielded leave") + 2,
    );
    // Its Steps come first.
    const shielded = table
      .getByRole("rowheader", { name: "Shielded leave" })
      .closest("tr")!.nextElementSibling!.nextElementSibling as HTMLElement;
    const [byDefault, inCountry] = within(shielded).getAllByRole("cell");
    expect(byDefault).toHaveTextContent("None");
    expect(inCountry).toHaveTextContent(
      "Shielding maternity leave, for 12 monthsShielding sickness, for good",
    );
    expect(within(inCountry).getByRole("button")).toHaveAccessibleName(
      "Shielded leave’s Protected days: Shielding maternity leave, for 12 months; Shielding sickness, for good",
    );
    // Sickness doesn't count, so has no Protected days of its own.
    expect(rows[rows.indexOf("Shielding sickness") + 1]).not.toBe("Steps");
    expect(rows[rows.indexOf("Shielding sickness") + 2]).not.toBe(
      "Protected days",
    );
  });

  it("are set in their own dialog, any other Type ticked with how long it keeps them, copying the Type's other settings into the Policy", async () => {
    const maternity = await addedType("Keeping maternity leave", "leave");
    const sickness = await addedType("Keeping sickness", "absence");
    const type = await offered(
      "Kept leave",
      perYear(28, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      }),
    );
    await addedPolicy("RW");
    open("/policies/RW");

    fireEvent.click(
      await (
        await grid("Rwanda")
      ).findByRole("button", { name: /^Kept leave’s Protected days: None/ }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "Saving sets all of Kept leave’s settings in Rwanda, copied from Default: later changes there won’t reach it.",
      ),
    ).toBeVisible();
    expect(form.queryByRole("checkbox", { name: "Kept leave" })).toBeNull();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Keeping maternity leave" }),
    );
    await chooseOption(
      form,
      "Keeping maternity leave keeps them",
      "For 12 months",
    );
    fireEvent.click(form.getByRole("checkbox", { name: "Keeping sickness" }));
    await chooseOption(form, "Keeping sickness keeps them", "For 60 months");
    await press(form, "Save");

    expect(
      await (
        await grid("Rwanda")
      ).findByRole("button", {
        name: "Kept leave’s Protected days: Keeping maternity leave, for 12 months; Keeping sickness, for 60 months",
      }),
    ).toBeInTheDocument();
    const policy = await policies.policyAt({
      country: "RW",
      region: null,
      accountId: null,
    });
    expect(policy?.entries[type.id]).toEqual(
      perYear(28, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [
          { typeId: maternity.id, expiryMonths: 12 },
          { typeId: sickness.id, expiryMonths: 60 },
        ],
      }),
    );
  });

  it.each([
    ["not pro-rated", { proRate: false }],
    ["pro-rated", { proRate: true }],
    ["that left to the layer above", {}],
  ])("keep the Type %s", async (says, proRate) => {
    const illness = await addedType(`Illness, ${says}`, "absence");
    const base = perYear(25);
    if (base.counting.per !== "leaveYear")
      throw new Error("Not per Leave year");
    const type = await offered(`Settled leave, ${says}`, {
      ...base,
      counting: { ...base.counting, ...proRate },
    });
    open("/policies/default");
    fireEvent.click(
      await (
        await grid("Default")
      ).findByRole("button", {
        name: new RegExp(`^Settled leave, ${says}’s Protected days: None`),
      }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("checkbox", { name: `Illness, ${says}` }));
    await press(form, "Save");

    await waitFor(async () => {
      const entry = (await policies.defaultPolicy()).entries[type.id];
      expect(entry).toMatchObject({
        counting: { carryOver: { protectedBy: [{ typeId: illness.id }] } },
      });
      const { counting } = entry as TypeSettings;
      expect("proRate" in counting ? counting.proRate : undefined).toBe(
        "proRate" in proRate ? proRate.proRate : undefined,
      );
    });
  });

  it("are kept when the Type's settings are saved, and the settings dialog says handing it back takes them too", async () => {
    const maternity = await addedType("Lasting maternity leave", "leave");
    const type = await offered("Lasting leave");
    const country = await addedPolicy("MG");
    const kept = {
      ...noCarryOver,
      protectedBy: [{ typeId: maternity.id, expiryMonths: 18 }],
    };
    await policies.setPolicyType(
      country.id,
      type.id,
      perYear(25, kept),
      setUpDay,
    );
    open("/policies/MG");

    fireEvent.click(
      await (
        await grid("Madagascar")
      ).findByRole("button", { name: /^Lasting leave: / }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        "“Use Default” drops all of Lasting leave’s settings here, its Protected days and Scheduling rules too.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    await press(form, "Save");

    await (
      await grid("Madagascar")
    ).findByRole("button", { name: /^Lasting leave: 30 days a year/ });
    // The dialog says whether it's pro-rated, so saving it says so too.
    const saved = perYear(30, kept);
    expect(
      (
        await policies.policyAt({
          country: "MG",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toEqual({
      ...saved,
      counting: { ...saved.counting, proRate: true },
    });
  });

  it("are said in the Policy's Changes", async () => {
    const maternity = await addedType("Logged maternity leave", "leave");
    const type = await offered("Logged leave");
    const policy = await addedPolicy("AO");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perYear(25, {
        ...noCarryOver,
        protectedBy: [{ typeId: maternity.id, expiryMonths: 15 }],
      }),
      setUpDay,
    );
    open("/policies/AO?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Logged leaveNot set here → 25 days a year, approval in advance, no backdating, nothing carries over, its Protected days kept by Logged maternity leave, for 15 months",
    );
  });
});

describe("the Types pausing a Type's Accrual", () => {
  it("are offered only while Accrual is monthly, never the Type itself, and said in the cell and the Changes", async () => {
    const added = await policies.addType({
      name: "Paused unpaid leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Paused unpaid leave was refused");
    const unpaid = added.value;
    const type = await offered("Paused annual leave");
    await addedPolicy("DJ");
    open("/policies/DJ");

    fireEvent.click(
      await (
        await grid("Djibouti")
      ).findByRole("button", { name: /^Paused annual leave: / }),
    );
    const form = await dialog();
    expect(
      form.queryByRole("group", { name: "Paused by" }),
    ).not.toBeInTheDocument();
    await chooseOption(form, "Accrual", "Monthly");
    const pausedBy = within(form.getByRole("group", { name: "Paused by" }));
    expect(
      pausedBy.queryByRole("checkbox", { name: "Paused annual leave" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      pausedBy.getByRole("checkbox", { name: "Paused unpaid leave" }),
    );
    await press(form, "Save");

    await (
      await grid("Djibouti")
    ).findByRole("button", { name: /^Paused annual leave: 25 days a year/ });
    const entry = (
      await policies.policyAt({ country: "DJ", region: null, accountId: null })
    )?.entries[type.id];
    expect(entry).toMatchObject({
      counting: { accrual: "monthly", pausedBy: [unpaid.id] },
    });

    open("/policies/DJ?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Paused annual leaveNot set here → 25 days a year, approval in advance, no backdating, nothing carries over, earned monthly, paused by Paused unpaid leave",
    );
  });

  it("are kept, unshown, when Accrual goes back to upfront", async () => {
    const added = await policies.addType({
      name: "Kept unpaid leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Kept unpaid leave was refused");
    const unpaid = added.value;
    const type = await offered("Kept annual leave");
    const policy = await addedPolicy("ER");
    await policies.setPolicyType(
      policy.id,
      type.id,
      {
        ...annual,
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
          accrual: "monthly",
          pausedBy: [unpaid.id],
        },
      },
      setUpDay,
    );
    open("/policies/ER");

    fireEvent.click(
      await (
        await grid("Eritrea")
      ).findByRole("button", { name: /^Kept annual leave: / }),
    );
    const form = await dialog();
    expect(
      within(form.getByRole("group", { name: "Paused by" })).getByRole(
        "checkbox",
        { name: "Kept unpaid leave" },
      ),
    ).toBeChecked();
    await chooseOption(form, "Accrual", "Upfront");
    expect(
      form.queryByRole("group", { name: "Paused by" }),
    ).not.toBeInTheDocument();
    await press(form, "Save");

    await waitFor(async () =>
      expect(
        (
          await policies.policyAt({
            country: "ER",
            region: null,
            accountId: null,
          })
        )?.entries[type.id],
      ).toMatchObject({
        counting: { accrual: "upfront", pausedBy: [unpaid.id] },
      }),
    );
  });
});

describe("a Type counted per Arrival", () => {
  /** Leave counted per Arrival, in weeks, as a Country may set it. */
  const perArrival = (
    setting: Partial<
      Extract<TypeSettings["counting"], { per: "arrival" }>
    > = {},
  ): TypeSettings => ({
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: 2,
      ...setting,
    },
  });

  /** The cells of the row of the Type named `name` in `table`. */
  const cells = (table: ReturnType<typeof within>, name: string) =>
    within(
      table
        .getByRole("rowheader", { name: new RegExp(`^${name}`) })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("is set in the Type's one dialog, with its Window as an example in dates, and its cell says it", async () => {
    await offered("Born leave");
    await addedPolicy("LI");
    open("/policies/LI");

    fireEvent.click(
      await (
        await grid("Liechtenstein")
      ).findByRole("button", {
        name: /^Born leave: /,
      }),
    );
    const form = await dialog();
    expect(form.getByRole("radio", { name: /^Per Leave year/ })).toBeChecked();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(
      form.queryByRole("checkbox", { name: "Needs approval in advance" }),
    ).toBeNull();
    expect(form.queryByRole("combobox", { name: "Backdating" })).toBeNull();
    expect(form.queryByRole("group", { name: "Carry-over" })).toBeNull();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "39" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window opens" }), {
      target: { value: "11" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window closes" }), {
      target: { value: "18" },
    });
    await chooseOption(form, "Window closes in", "months");
    expect(
      form.getByText(
        "For a child due 10 Mar 2027, leave may be taken from 23 Dec 2026 to 9 Sep 2028.",
        { exact: false },
      ),
    ).toBeVisible();
    fireEvent.click(
      form.getByRole("checkbox", {
        name: "A different Allowance for two or more children",
      }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", {
        name: "Allowance for two or more children",
      }),
      { target: { value: "52" } },
    );
    fireEvent.click(
      form.getByRole("checkbox", { name: "Warn past a number of Blocks" }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Most Blocks" }), {
      target: { value: "3" },
    });
    await press(form, "Save");

    const set = await (
      await grid("Liechtenstein")
    ).findByRole("button", {
      name: "Born leave: 39 weeks an Arrival, 52 for two or more children, from 11 weeks before to 18 months after, up to 3 Blocks",
    });
    expect(set).toHaveTextContent(
      "39 weeks an Arrival, 52 for two or more childrenFrom 11 weeks before to 18 months after · up to 3 Blocks",
    );
    expect(set).not.toHaveTextContent(/approval/i);
  });

  it("counts in Working days, or has no limit but the Window", async () => {
    await offered("Days leave");
    await offered("Unlimited leave");
    await addedPolicy("SM");
    open("/policies/SM");

    fireEvent.click(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Days leave: /,
      }),
    );
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "10.5" },
    });
    await press(form, "Save");
    expect(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Days leave: 10.5 days an Arrival, from the day to 1 year after/,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: /^Unlimited leave: /,
      }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.click(
      form.getByRole("checkbox", { name: "No limit but the Window" }),
    );
    expect(form.queryByRole("spinbutton", { name: "Allowance" })).toBeNull();
    await press(form, "Save");
    expect(
      await (
        await grid("San Marino")
      ).findByRole("button", {
        name: "Unlimited leave: No limit but the Window, from the day to 1 year after, any number of Blocks",
      }),
    ).toBeInTheDocument();
  });

  it("refuses a Window that closes more than 18 years after, or not at all, and half weeks, saving nothing", async () => {
    await offered("Long leave");
    await addedPolicy("AD");
    open("/policies/AD");

    fireEvent.click(
      await (
        await grid("Andorra")
      ).findByRole("button", {
        name: /^Long leave: /,
      }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "2.5" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Window closes" }), {
      target: { value: "19" },
    });
    await chooseOption(form, "Window closes in", "years");
    await press(form, "Save");

    expect(
      await form.findByText("Give the Window’s close, at most 18 years after"),
    ).toBeVisible();
    expect(
      form.getByText("Give an Allowance in whole weeks, from 0 to 366"),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "AD",
          region: null,
          accountId: null,
        })
      )?.entries,
    ).toEqual({});
  });

  it("notes where an Account Policy gives less than its Country's, and saves it all the same", async () => {
    const type = await offered("Lesser leave");
    const country = await addedPolicy("MC");
    await policies.setPolicyType(country.id, type.id, perArrival(), setUpDay);
    await addedPolicy("MC", acme);
    open(`/policies/MC/${acme}`);

    const table = await grid("Acme Construction in Monaco");
    fireEvent.click(
      within(cells(table, "Lesser leave")[2]).getByRole("button", {
        name: /^Lesser leave: /,
      }),
    );
    const form = await dialog();
    expect(form.getByRole("radio", { name: /^Per Arrival/ })).toBeChecked();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "26" },
    });
    expect(
      form.getByText(
        "Less than Monaco gives: 26 weeks, not 52 weeks. Allowed, but is it meant?",
      ),
    ).toBeVisible();
    // In another unit, its amounts are said afresh instead.
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    expect(
      within(form.getByTestId("restating")).getByText(
        "Monaco gives 52 weeks an Arrival. Counted in days, this Policy says its own Allowance.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(52);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "26" },
    });
    await press(form, "Save");

    expect(
      await (
        await grid("Acme Construction in Monaco")
      ).findByRole("button", {
        name: /^Lesser leave: 26 weeks an Arrival/,
      }),
    ).toBeInTheDocument();
  });

  it("replaces every setting of its Type, a Leave year's Allowance and carry-over too", async () => {
    const type = await offered(
      "Replaced leave",
      perYear(25, {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      }),
    );
    const country = await addedPolicy("LU");
    await policies.setPolicyType(country.id, type.id, perArrival(), setUpDay);
    open("/policies/LU");

    const [byDefault, inCountry] = cells(
      await grid("Luxembourg"),
      "Replaced leave",
    );
    expect(byDefault).toHaveTextContent("Up to 5 days carry over");
    expect(inCountry).toHaveTextContent(
      "52 weeks an ArrivalFrom 11 weeks before to 1 year after · up to 2 Blocks",
    );
    expect(inCountry).not.toHaveTextContent(/carr/);
  });

  it("is said in the Policy's Changes", async () => {
    const type = await offered("Changed arrival leave");
    const policy = await addedPolicy("MT");
    await policies.setPolicyType(
      policy.id,
      type.id,
      perArrival({ allowance: null, mostBlocks: null }),
      setUpDay,
    );
    open("/policies/MT?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Changed arrival leaveNot set here → No limit but the Window, from 11 weeks before to 1 year after, any number of Blocks",
    );
  });

  it.each([
    [
      "hours",
      "KM",
      { unit: "hours", allowance: 4800, allowanceForSeveral: 7230 },
      "80h an Arrival, 120h 30m for two or more children",
    ],
    [
      "hours with no limit",
      "ST",
      { unit: "hours", allowance: null, allowanceForSeveral: null },
      "No limit but the Window",
    ],
    [
      "days",
      "SC",
      { unit: "days", allowance: 10.5, allowanceForSeveral: 15 },
      "10.5 days an Arrival, 15 for two or more children",
    ],
    [
      "weeks",
      "CV",
      { unit: "weeks", allowance: 52, allowanceForSeveral: 60 },
      "52 weeks an Arrival, 60 for two or more children",
    ],
  ] as const)(
    "says its amounts in %s in the Policy's Changes",
    async (counted, country, setting, amounts) => {
      const type = await offered(`Arrival leave in ${counted}`);
      const policy = await addedPolicy(country);
      await policies.setPolicyType(
        policy.id,
        type.id,
        perArrival(setting),
        setUpDay,
      );
      open(`/policies/${country}?view=changes`);

      const [edited] = within(
        await screen.findByRole("list", { name: "Changes" }),
      ).getAllByRole("listitem");
      expect(edited).toHaveTextContent(
        `Not set here → ${amounts}, from 11 weeks before to 1 year after, up to 2 Blocks`,
      );
    },
  );

  it("isn't one Holidays may float into, and the page warns as it does for one that doesn't count", async () => {
    const type = await offered("Floated arrival leave");
    const country = await addedPolicy("CY");
    await policies.setHolidays(
      country.id,
      { kind: "floating", typeId: type.id },
      "2026-06-15",
    );
    const account = await addedPolicy("CY", acme);
    await policies.setPolicyType(account.id, type.id, perArrival(), setUpDay);
    open(`/policies/CY/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Floated arrival leave, which counts per Arrival here, so they add nothing.",
    );
  });
});
