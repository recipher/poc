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
import {
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// A Type counted per Occasion on a Policy's page (ADR 0103). Each case uses
// its own Countries and Types, so none clashes with another's.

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
const perOccasion = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 5, deadline: null, mostBlocks: null },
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

/** The Type's dialog, opened from its cell and set per Occasion. */
async function chosenPerOccasion(policy: string, name: string) {
  fireEvent.click(await cell(policy, new RegExp(`^${name}: `)));
  const form = within(await screen.findByRole("dialog"));
  fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
  return form;
}

const type = (form: ReturnType<typeof within>, name: string, value: string) =>
  fireEvent.change(form.getByRole("spinbutton", { name }), {
    target: { value },
  });
const save = (form: ReturnType<typeof within>) => press(form, "Save");

const proRateLabel = "Pro-rate by Working pattern, up as well as down";

describe("a Type counted per Occasion", () => {
  it("is set with its Allowance, approval and backdating, pro-rating off to begin with, as its cell and the Changes say", async () => {
    await offered("Bereavement leave");
    const { id } = await addedPolicy("AO");
    await policies.setFullTimeWeek(id, { days: 5, minutes: 2400 });
    open("/policies/AO");

    const form = await chosenPerOccasion("Angola", "Bereavement leave");
    expect(
      form.getByRole("checkbox", { name: "Needs approval in advance" }),
    ).toBeChecked();
    expect(form.getByRole("combobox", { name: "Backdating" })).toBeVisible();
    expect(form.getByRole("radio", { name: /^Days/ })).toBeChecked();
    expect(
      form.queryByRole("radio", { name: /^As the layers above/ }),
    ).toBeNull();
    for (const name of ["Accrual", "Waiting period"]) {
      expect(form.queryByRole("combobox", { name })).toBeNull();
    }
    expect(form.queryByRole("group", { name: "Carry-over" })).toBeNull();
    type(form, "Allowance", "3");
    const proRate = form.getByRole("checkbox", { name: proRateLabel });
    expect(proRate).not.toBeChecked();
    fireEvent.click(proRate);
    expect(
      form.getByText(
        "By their pattern on the Occasion’s date, against the Full-time week (5 days, 40h). Of 3 days, a Worker on 4 days gets 2.5 days, and one on 6 days 4 days. Per Leave year, nobody gets more than the Allowance.",
      ),
    ).toBeVisible();
    await save(form);

    expect(
      await cell(
        "Angola",
        "Bereavement leave: 3 days an Occasion, approval in advance, no backdating, pro-rated by Working pattern",
      ),
    ).toHaveTextContent(
      "3 days an OccasionApproval in advance · no backdatingPro-rated by Working pattern",
    );

    open("/policies/AO?view=changes");
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent(
      "Bereavement leaveNot set here → 3 days an Occasion, approval in advance, no backdating, pro-rated by Working pattern",
    );
  });

  it("has no fixed amount, or counts in weeks, which are never pro-rated", async () => {
    await offered("Dependants leave");
    await addedPolicy("BI");
    open("/policies/BI");

    const form = await chosenPerOccasion("Burundi", "Dependants leave");
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    expect(
      form.getByText("Every calendar day counting, seven to a week"),
    ).toBeVisible();
    expect(form.queryByRole("checkbox", { name: proRateLabel })).toBeNull();
    expect(
      form.getByText(
        "Never pro-rated: every calendar day counts, so a part-timer’s days off are in it already.",
      ),
    ).toBeVisible();
    fireEvent.click(form.getByRole("checkbox", { name: "No fixed amount" }));
    expect(form.queryByRole("spinbutton", { name: "Allowance" })).toBeNull();
    await save(form);

    expect(
      await cell(
        "Burundi",
        "Dependants leave: No fixed amount, per Occasion, approval in advance, no backdating, not pro-rated",
      ),
    ).toHaveTextContent(/^No fixed amount, per Occasion.*Not pro-rated$/);
  });

  it("counts in calendar days, offered besides any other way, and never pro-rated", async () => {
    await offered("Marriage leave");
    await addedPolicy("ES");
    open("/policies/ES");

    const form = await chosenPerOccasion("Spain", "Marriage leave");
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    expect(
      form.getByText(
        "Days from the first to the last cost 1 each, Working days or not",
      ),
    ).toBeVisible();
    expect(
      form.getByText("Whole calendar days an Occasion; 0 for none"),
    ).toBeVisible();
    expect(form.queryByRole("checkbox", { name: proRateLabel })).toBeNull();
    expect(
      form.getByText("Given whole, whatever a Worker’s Working pattern."),
    ).toBeVisible();
    // Any other way goes back to a unit of its own.
    for (const name of [
      /^Per Leave year/,
      /^Per Arrival/,
      /^Per Rolling period/,
      /^Doesn’t count/,
    ]) {
      fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
      fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
      fireEvent.click(form.getByRole("radio", { name }));
      expect(
        form.getByRole("radio", { name: /^Calendar days/ }),
      ).not.toBeChecked();
      const units = form.getByRole("radiogroup", { name: "Counted in" });
      expect(
        within(units).getAllByRole("radio", { checked: true }),
      ).toHaveLength(1);
    }
    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    type(form, "Allowance", "15");
    await save(form);

    expect(
      await cell(
        "Spain",
        "Marriage leave: 15 calendar days an Occasion, approval in advance, no backdating, not pro-rated",
      ),
    ).toHaveTextContent(/^15 calendar days an Occasion/);

    open("/policies/ES?view=changes");
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent("→ 15 calendar days an Occasion");
  });

  it("asks for an Allowance, saving nothing without one, and keeps what was typed", async () => {
    await offered("Blank leave");
    await addedPolicy("BJ");
    open("/policies/BJ");

    const form = await chosenPerOccasion("Benin", "Blank leave");
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    await save(form);

    expect(
      await form.findByText(/^Give an Allowance in whole hours and minutes/),
    ).toBeVisible();
    expect(form.getByRole("checkbox", { name: proRateLabel })).toBeChecked();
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

  it("goes back to the Leave year's own amounts when that's chosen again", async () => {
    await offered("Undecided leave");
    await addedPolicy("BW");
    open("/policies/BW");

    const form = await chosenPerOccasion("Botswana", "Undecided leave");
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Per Leave year/ }));

    expect(form.getByRole("radio", { name: /^Days/ })).toBeChecked();
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(25);
  });

  it("drops the Scheduling rules and Protected days it had per Leave year, saying so", async () => {
    const protecting = await offered("Ruling sickness");
    await offered("Ruled leave", {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          ...noCarryOver,
          protectedBy: [{ typeId: protecting.id, expiryMonths: null }],
        },
        schedulingRules: [
          { kind: "mostInOneBlock", length: { amount: 5, unit: "days" } },
        ],
      },
    });
    open("/policies/default");

    const form = await chosenPerOccasion("Default", "Ruled leave");
    expect(
      form.getByText(
        "Not counted per Leave year, Ruled leave drops its Scheduling rules here.",
      ),
    ).toBeVisible();
    type(form, "Allowance", "2");
    await save(form);

    expect(
      await cell("Default", /^Ruled leave: 2 days an Occasion/),
    ).toBeInTheDocument();
  });

  it("notes where an Account Policy gives less than its Country's, restates another unit, and saves it all the same", async () => {
    const lesser = await offered("Lesser occasion leave");
    const country = await addedPolicy("CG");
    await policies.setPolicyType(
      country.id,
      lesser.id,
      perOccasion(),
      setUpDay,
    );
    await addedPolicy("CG", acme);
    open(`/policies/CG/${acme}`);
    const table = await screen.findByRole("table", {
      name: /^Acme Construction in Congo/,
    });
    fireEvent.click(
      within(table).getByRole("button", { name: /^Lesser occasion leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(5);
    expect(form.queryByText(/^Less than/)).toBeNull();

    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    const restating = within(form.getByTestId("restating"));
    expect(
      restating.getByText(
        /gives 5 days an Occasion\. Counted in hours, this Policy says its own Allowance\.$/,
      ),
    ).toBeVisible();
    fireEvent.click(restating.getByRole("button", { name: /^Use 40h/ }));
    expect(
      form.getByRole("spinbutton", { name: "Allowance, hours" }),
    ).toHaveValue(40);

    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));
    type(form, "Allowance", "3");
    expect(
      form.getByText(
        /^Less than .* gives: 3 days, not 5 days\. Allowed, but is it meant\?$/,
      ),
    ).toBeVisible();
    await save(form);

    expect(
      await screen.findByRole("button", {
        name: /^Lesser occasion leave: 3 days an Occasion/,
      }),
    ).toBeInTheDocument();
  });

  it("takes a Deadline and most Blocks, which its cell and the Changes say", async () => {
    await offered("Parental bereavement leave");
    await addedPolicy("CM");
    open("/policies/CM");

    const form = await chosenPerOccasion(
      "Cameroon",
      "Parental bereavement leave",
    );
    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    type(form, "Allowance", "2");
    expect(form.getByRole("combobox", { name: "Deadline" })).toHaveTextContent(
      "No Deadline",
    );
    expect(
      form.queryByRole("spinbutton", { name: "Deadline’s length" }),
    ).toBeNull();
    await chooseOption(form, "Deadline", "Finish within");
    type(form, "Deadline’s length", "940");
    fireEvent.click(
      form.getByRole("checkbox", { name: "Warn past a number of Blocks" }),
    );
    type(form, "Most Blocks", "2");
    await save(form);

    // Refused past 18 years, keeping the rest.
    expect(
      await form.findByText(
        "Give a whole number for the Deadline, at most 18 years",
      ),
    ).toBeVisible();
    expect(form.getByRole("spinbutton", { name: "Most Blocks" })).toHaveValue(
      2,
    );
    type(form, "Deadline’s length", "56");
    await save(form);

    const summary =
      "2 weeks an Occasion, finish within 56 weeks, up to 2 Blocks, approval in advance, no backdating, not pro-rated";
    expect(
      await cell("Cameroon", `Parental bereavement leave: ${summary}`),
    ).toHaveTextContent(
      "2 weeks an OccasionFinish within 56 weeks · up to 2 BlocksApproval in advance",
    );

    open("/policies/CM?view=changes");
    expect(
      within(await screen.findByRole("list", { name: "Changes" })).getAllByRole(
        "listitem",
      )[0],
    ).toHaveTextContent(`Not set here → ${summary}`);
  });

  it("notes a sooner Deadline and fewer Blocks than the layer above gives, whatever the unit", async () => {
    const dated = await offered("Dated occasion leave");
    const country = await addedPolicy("GA");
    await policies.setPolicyType(
      country.id,
      dated.id,
      perOccasion({
        gives: {
          allowance: 5,
          deadline: { by: "start", count: 8, unit: "weeks" },
          mostBlocks: null,
        },
      }),
      setUpDay,
    );
    await addedPolicy("GA", acme);
    open(`/policies/GA/${acme}`);
    fireEvent.click(
      within(
        await screen.findByRole("table", {
          name: /^Acme Construction in Gabon/,
        }),
      ).getByRole("button", { name: /^Dated occasion leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.queryByText(/^Less than/)).toBeNull();

    type(form, "Deadline’s length", "4");
    fireEvent.click(
      form.getByRole("checkbox", { name: "Warn past a number of Blocks" }),
    );
    expect(
      form.getByText(
        /^Less than .* gives: start within 4 weeks, not start within 8 weeks; up to 1 Block, not any number of Blocks\. Allowed, but is it meant\?$/,
      ),
    ).toBeVisible();

    fireEvent.click(form.getByRole("radio", { name: /^Weeks/ }));
    await chooseOption(form, "Deadline", "Finish within");
    expect(
      form.getByText(/finish within 8 weeks, not start within 8 weeks/),
    ).toBeVisible();
  });

  it("has the page warn when Holidays float into it", async () => {
    const floated = await offered("Floated occasion leave");
    const country = await addedPolicy("CV");
    await policies.setHolidays(
      country.id,
      { kind: "floating", typeId: floated.id },
      "2026-06-15",
    );
    const account = await addedPolicy("CV", acme);
    // The Account's Policy, which leaves its Holidays to the Country's.
    await policies.setPolicyType(
      account.id,
      floated.id,
      perOccasion(),
      setUpDay,
    );
    open(`/policies/CV/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Floated occasion leave, which counts per Occasion here, so they add nothing.",
    );
  });

  it("may be picked as giving another Type Protected days", async () => {
    await offered("Giving occasion leave", perOccasion());
    await offered("Given annual leave");
    open("/policies/default");

    fireEvent.click(
      await cell("Default", /^Given annual leave’s Protected days/),
    );

    expect(
      within(await screen.findByRole("dialog")).getByRole("checkbox", {
        name: "Giving occasion leave",
      }),
    ).toBeEnabled();
  });

  it("notes turning pro-rating on for a fixed Allowance, not when there is no fixed amount or turning it off", async () => {
    const whole = await offered("Whole occasion leave");
    const ghana = await addedPolicy("GH");
    await policies.setPolicyType(
      ghana.id,
      whole.id,
      perOccasion({ proRate: false }),
      setUpDay,
    );
    await addedPolicy("GH", acme);
    open(`/policies/GH/${acme}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Whole occasion leave: / }),
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.queryByText(/^Less than/)).toBeNull();

    // Turning pro-rating on notes it.
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Ghana gives: pro-rated, not given whole. Allowed, but is it meant?",
    );

    // No fixed amount has no Allowance to scale, so the phrase disappears.
    fireEvent.click(form.getByRole("checkbox", { name: "No fixed amount" }));
    expect(form.queryByText(/^Less than/)).toBeNull();
    fireEvent.click(form.getByRole("checkbox", { name: "No fixed amount" }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Ghana gives: pro-rated, not given whole. Allowed, but is it meant?",
    );

    // Works in hours against a days layer above as well.
    fireEvent.click(form.getByRole("radio", { name: /^Hours/ }));
    fireEvent.click(form.getByRole("checkbox", { name: proRateLabel }));
    expect(form.getByText(/^Less than/)).toHaveTextContent(
      "Less than Ghana gives: pro-rated, not given whole. Allowed, but is it meant?",
    );
  });

  it("does not note pro-rating when turning it off or over weeks or calendar days", async () => {
    const proRated = await offered("Pro-rated occasion leave");
    const gambia = await addedPolicy("GM");
    await policies.setPolicyType(
      gambia.id,
      proRated.id,
      perOccasion({ proRate: true }),
      setUpDay,
    );
    const inWeeks = await offered("Weekly occasion leave");
    await policies.setPolicyType(
      gambia.id,
      inWeeks.id,
      perOccasion({ unit: "weeks", proRate: false }),
      setUpDay,
    );
    const inCalendarDays = await offered("Calendar occasion leave");
    await policies.setPolicyType(
      gambia.id,
      inCalendarDays.id,
      perOccasion({ unit: "calendarDays", proRate: false }),
      setUpDay,
    );
    await addedPolicy("GM", acme);
    open(`/policies/GM/${acme}`);

    // Turning pro-rating off where the layer above has it on.
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^Pro-rated occasion leave: /,
      }),
    );
    const offForm = within(await screen.findByRole("dialog"));
    fireEvent.click(offForm.getByRole("checkbox", { name: proRateLabel }));
    expect(offForm.queryByText(/^Less than/)).toBeNull();
    fireEvent.click(offForm.getByRole("button", { name: "Cancel" }));

    // Layer above in weeks: switching to Days with pro-rating on is not less.
    fireEvent.click(
      screen.getByRole("button", { name: /^Weekly occasion leave: / }),
    );
    const weeksForm = within(await screen.findByRole("dialog"));
    fireEvent.click(weeksForm.getByRole("radio", { name: /^Days/ }));
    fireEvent.click(weeksForm.getByRole("checkbox", { name: proRateLabel }));
    expect(weeksForm.queryByText(/^Less than/)).toBeNull();
    fireEvent.click(weeksForm.getByRole("button", { name: "Cancel" }));

    // Layer above in calendar days: switching to Days with pro-rating on is not less.
    fireEvent.click(
      screen.getByRole("button", { name: /^Calendar occasion leave: / }),
    );
    const calForm = within(await screen.findByRole("dialog"));
    fireEvent.click(calForm.getByRole("radio", { name: /^Days/ }));
    fireEvent.click(calForm.getByRole("checkbox", { name: proRateLabel }));
    expect(calForm.queryByText(/^Less than/)).toBeNull();
  });
});
