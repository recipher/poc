import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import type { RollingSetting } from "../lib/rolling-setting";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// A Type counted per Rolling period on a Policy's page (ADR 0103). Each
// case uses its own Countries and Types, so none clashes with another's.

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
const perRolling = (setting: Partial<RollingSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: true,
    ...setting,
  },
});

function open(url: string) {
  renderAt(url, data, { email: alice.email, policies, entitlements });
}

async function offered(name: string, settings: TypeSettings = annual) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}

/** Adds the Policy at a layer. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const added = await policies.addPolicy({ country, region: null, accountId });
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value;
}

/** The button of the Type named `name` in the Policy named `policy`'s own column. */
const cell = async (policy: string, name: string | RegExp) =>
  within(
    await screen.findByRole("table", { name: `${policy} Policy` }),
  ).findByRole("button", { name });

/** The Type's dialog, opened from its cell and set per Rolling period. */
async function chosenPerRolling(policy: string, name: string) {
  fireEvent.click(await cell(policy, new RegExp(`^${name}: `)));
  const form = within(await screen.findByRole("dialog"));
  fireEvent.click(form.getByRole("radio", { name: /^Per Rolling period/ }));
  return form;
}

const type = (form: ReturnType<typeof within>, name: string, value: string) =>
  fireEvent.change(form.getByRole("spinbutton", { name }), {
    target: { value },
  });
const save = (form: ReturnType<typeof within>) => press(form, "Save");

const proRateLabel = "Pro-rate by Working pattern, up as well as down";
const lengthLabel = "Rolling period’s length";
const runsLabel = "Rolling period runs";

describe("a Type counted per Rolling period", () => {
  it("is set as a sentence with its example in dates, pro-rated to begin with, as its cell and the Changes say", async () => {
    await offered("Carer’s leave");
    const { id } = await addedPolicy("AO");
    await policies.setFullTimeWeek(id, { days: 5, minutes: 2400 });
    open("/policies/AO");

    const form = await chosenPerRolling("Angola", "Carer’s leave");
    for (const name of ["Accrual", "Waiting period"]) {
      expect(form.queryByRole("combobox", { name })).toBeNull();
    }
    expect(form.queryByRole("group", { name: "Carry-over" })).toBeNull();
    expect(form.queryByRole("radio", { name: /^Weeks/ })).toBeNull();
    expect(form.getByRole("spinbutton", { name: lengthLabel })).toHaveValue(12);
    expect(
      form.getByRole("combobox", { name: "Rolling period in" }),
    ).toHaveTextContent("months");
    expect(form.getByRole("combobox", { name: runsLabel })).toHaveTextContent(
      "back from each day taken",
    );
    expect(
      form.getByText(
        "A day taken on 10 Mar 2027 is counted with everything taken since 11 Mar 2026. Days beyond the Allowance are shown, never refused.",
      ),
    ).toBeVisible();
    type(form, "Allowance", "5");
    expect(form.getByRole("checkbox", { name: proRateLabel })).toBeChecked();
    expect(
      form.getByText(
        /^By their pattern on each day taken, against the Full-time week \(5 days, 40h\)\. Of 5 days, a Worker on 4 days gets 4 days, and one on 6 days 6 days\./,
      ),
    ).toBeVisible();
    await save(form);

    expect(
      await cell(
        "Angola",
        "Carer’s leave: 5 days in any 12 months, approval in advance, no backdating, pro-rated by Working pattern",
      ),
    ).toHaveTextContent(
      "5 days in any 12 monthsApproval in advance · no backdatingPro-rated by Working pattern",
    );

    open("/policies/AO?view=changes");
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent(
      "Carer’s leaveNot set here → 5 days in any 12 months, approval in advance, no backdating, pro-rated by Working pattern",
    );
  });

  it("counts in hours, its Change saying them", async () => {
    await offered("Hourly rolling leave");
    await addedPolicy("BI");
    open("/policies/BI");

    const form = await chosenPerRolling("Burundi", "Hourly rolling leave");
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    type(form, "Allowance, hours", "40");
    type(form, lengthLabel, "6");
    await save(form);

    expect(
      await cell("Burundi", /^Hourly rolling leave: 40h in any 6 months/),
    ).toBeInTheDocument();
    open("/policies/BI?view=changes");
    expect(
      within(await screen.findByRole("list", { name: "Changes" })).getAllByRole(
        "listitem",
      )[0],
    ).toHaveTextContent(/→ 40h in any 6 months/);
  });

  it("runs from the first day taken where chosen, as its example, its cell and the Changes say, and keeps it across units", async () => {
    await offered("Care leave");
    await addedPolicy("BB");
    open("/policies/BB");

    const form = await chosenPerRolling("Barbados", "Care leave");
    await chooseOption(form, runsLabel, "from the first day taken");
    expect(
      form.getByText(
        "First taken on 10 Mar 2027: that period runs to 9 Mar 2028. The next starts with the first day taken after that. Days beyond the Allowance are shown, never refused.",
      ),
    ).toBeVisible();
    expect(form.queryByText(/in any/)).toBeNull();
    expect(
      form.getByText(/^By their pattern on the day the period starts, against/),
    ).toBeVisible();
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    expect(form.getByRole("combobox", { name: runsLabel })).toHaveTextContent(
      "from the first day taken",
    );
    type(form, "Allowance, hours", "80");
    await save(form);

    expect(
      await cell(
        "Barbados",
        /^Care leave: 80h in 12 months from the first day taken, /,
      ),
    ).toBeInTheDocument();
    open("/policies/BB?view=changes");
    expect(
      within(await screen.findByRole("list", { name: "Changes" })).getAllByRole(
        "listitem",
      )[0],
    ).toHaveTextContent(/→ 80h in 12 months from the first day taken/);
  });

  it("asks for an Allowance and a length in bounds, saving nothing, and keeps what was typed", async () => {
    await offered("Blank rolling leave");
    await addedPolicy("BJ");
    open("/policies/BJ");

    const form = await chosenPerRolling("Benin", "Blank rolling leave");
    type(form, lengthLabel, "13");
    await save(form);

    expect(
      await form.findByText(/Give a whole number of months from 1 to 12$/),
    ).toBeVisible();
    expect(form.getByText(/^Give an Allowance in whole/)).toBeVisible();
    expect(form.getByRole("spinbutton", { name: lengthLabel })).toHaveValue(13);
    expect(
      (
        await policies.policyAt({
          country: "BJ",
          region: null,
          accountId: null,
        })
      )?.entries,
    ).toEqual({});
  });

  it("notes where an Account Policy gives less, its cell saying what differs, and leaves its Unit to the layers above", async () => {
    const lesser = await offered("Lesser rolling leave");
    const country = await addedPolicy("CG");
    await policies.setPolicyType(country.id, lesser.id, perRolling(), setUpDay);
    const account = await addedPolicy("CG", acme);
    open(`/policies/CG/${acme}`);
    const table = await screen.findByRole("table", {
      name: /^Acme Construction in Congo/,
    });
    fireEvent.click(
      within(table).getByRole("button", { name: /^Lesser rolling leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    fireEvent.click(form.getByRole("radio", { name: /^As the layers above/ }));
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(5);
    expect(form.queryByText(/^Less than/)).toBeNull();
    type(form, "Allowance", "3");
    expect(
      form.getByText(
        /^Less than .* gives: 3 days, not 5 days\. Allowed, but is it meant\?$/,
      ),
    ).toBeVisible();
    await save(form);

    expect(
      await screen.findByRole("button", {
        name: /^Lesser rolling leave: 3 days in any 12 months, .*; 3 days, not 5 days/,
      }),
    ).toHaveTextContent(/3 days, not 5 days/);
    expect(
      (
        await policies.policyAt({
          country: "CG",
          region: null,
          accountId: acme,
        })
      )?.entries[lesser.id],
    ).not.toHaveProperty("counting.unit");
    expect(account.id).toBeDefined();
  });

  it("restates another unit's Allowance", async () => {
    const restated = await offered("Restated rolling leave");
    const country = await addedPolicy("CD");
    await policies.setPolicyType(
      country.id,
      restated.id,
      perRolling(),
      setUpDay,
    );
    await addedPolicy("CD", acme);
    open(`/policies/CD/${acme}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Restated rolling leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));

    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));

    const restating = within(form.getByTestId("restating"));
    expect(
      restating.getByText(
        /gives 5 days in any 12 months\. Counted in hours, this Policy says its own Allowance\.$/,
      ),
    ).toBeVisible();
    fireEvent.click(restating.getByRole("button", { name: /^Use 40h/ }));
    expect(
      form.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(40);
    expect(form.queryByText(/^Less than/)).toBeNull();
  });

  it("has the page warn when Holidays float into it", async () => {
    const floated = await offered("Floated rolling leave");
    const country = await addedPolicy("CV");
    await policies.setHolidays(
      country.id,
      { kind: "floating", typeId: floated.id },
      "2026-06-15",
    );
    const account = await addedPolicy("CV", acme);
    await policies.setPolicyType(
      account.id,
      floated.id,
      perRolling(),
      setUpDay,
    );
    open(`/policies/CV/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Floated rolling leave, which counts per Rolling period here, so they add nothing.",
    );
  });

  it("may be picked as giving another Type Protected days", async () => {
    await offered("Giving rolling leave", perRolling());
    await offered("Given yearly leave");
    open("/policies/default");

    fireEvent.click(
      await cell("Default", /^Given yearly leave’s Protected days/),
    );

    expect(
      within(await screen.findByRole("dialog")).getByRole("checkbox", {
        name: "Giving rolling leave",
      }),
    ).toBeEnabled();
  });

  it("notes turning pro-rating on, keeps the note across Units and blank Allowance", async () => {
    const whole = await offered("Whole rolling leave");
    const country = await addedPolicy("GA");
    await policies.setPolicyType(
      country.id,
      whole.id,
      perRolling({
        length: { count: 6, unit: "months" },
        runs: "forward",
        proRate: false,
      }),
      setUpDay,
    );
    await addedPolicy("GA", acme);
    open(`/policies/GA/${acme}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Whole rolling leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.queryByText(/^Less than/)).toBeNull();

    // Turning pro-rating on notes it.
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Gabon gives: pro-rated, not given whole. Allowed, but is it meant?",
    );

    // Switching to Hours leaves Allowance blank, yet still compares length,
    // direction and pro-rating without mentioning Allowances.
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    expect(
      form.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(null);
    type(form, lengthLabel, "12");
    await chooseOption(form, runsLabel, "back from each day taken");
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Gabon gives: in any 12 months, not 6 months; back from each day taken, not from the first day taken; pro-rated, not given whole. Allowed, but is it meant?",
    );
    // Turning pro-rating off removes only that phrase.
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Gabon gives: in any 12 months, not 6 months; back from each day taken, not from the first day taken. Allowed, but is it meant?",
    );
  });

  it("does not note turning pro-rating off where the layer above has it on", async () => {
    const proRated = await offered("Pro-rated rolling leave");
    const country = await addedPolicy("GM");
    await policies.setPolicyType(
      country.id,
      proRated.id,
      perRolling({ proRate: true }),
      setUpDay,
    );
    await addedPolicy("GM", acme);
    open(`/policies/GM/${acme}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Pro-rated rolling leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.queryByText(/^Less than/)).toBeNull();
  });

  it("does not note pro-rating over a calendar-day layer above, while keeping length and direction", async () => {
    const calendar = await offered("Calendar rolling leave");
    const ghana = await addedPolicy("GH");
    await policies.setPolicyType(
      ghana.id,
      calendar.id,
      perRolling({
        unit: "calendarDays",
        length: { count: 6, unit: "months" },
        runs: "forward",
        proRate: false,
      }),
      setUpDay,
    );
    await addedPolicy("GH", acme);
    open(`/policies/GH/${acme}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Calendar rolling leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.queryByText(/^Less than/)).toBeNull();
    type(form, lengthLabel, "12");
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Ghana gives: in 12 months, not 6 months. Allowed, but is it meant?",
    );
  });
});
