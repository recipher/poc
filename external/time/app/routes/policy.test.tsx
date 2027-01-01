import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies";
import { location, renderAt } from "../test/render";
import {
  annual,
  asked,
  dialog,
  grid,
  perYear,
  policyPages,
} from "../test/policy-page";
import { policyRow, policyRows } from "../test/list";
import { press } from "../test/press";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { findToast } from "../test/toasts";

// Country and Account Policies' pages. Each case uses its own
// Countries and Types, so none clashes with another's.

const { data, policies, open, offered, addedPolicy } = await policyPages();

const acme = seededAccount("Acme Construction");
const cobalt = seededAccount("Cobalt Facilities");

describe("the list of Policies", () => {
  it("lists the Default, then each Country with its Accounts under it, with their Workers", async () => {
    await addedPolicy("BE", cobalt);
    open("/policies/default");

    const rows = await policyRows();
    expect(rows[0]).toHaveTextContent(/^Default72 Workers$/);
    // Lotte Peeters is Cobalt's in Belgium; Thomas Dubois is Granite's.
    const belgium = rows.findIndex((row) =>
      row.textContent.startsWith("Belgium"),
    );
    expect(rows[belgium]).toHaveTextContent(/^Belgium2 Workers$/);
    expect(rows[belgium + 1]).toHaveTextContent(
      /^Cobalt FacilitiesIn Belgium · 1 Worker$/,
    );
    expect(rows[belgium + 1]).toHaveAttribute("href", `/policies/BE/${cobalt}`);
  });

  it("counts Policies, 10 a page, opening on the page of the one open and keeping the address's", async () => {
    for (const country of [
      "AL",
      "AM",
      "AZ",
      "BA",
      "BY",
      "CY",
      "EE",
      "GE",
      "IS",
      "LI",
      "LU",
      "MD",
      "ME",
      "MK",
      "MT",
      "YE",
    ] as const)
      await addedPolicy(country);
    const total = (await policies.listPolicies()).length;
    open("/policies/YE");

    await policyRow(/^Yemen/);
    const pager = within(screen.getByRole("navigation", { name: "Pages" }));
    const first = Math.floor((total - 1) / 10) * 10 + 1;
    expect(
      pager.getByText(`${first} to ${total} of ${total}`),
    ).toBeInTheDocument();

    fireEvent.click(pager.getByRole("link", { name: "Previous page" }));

    expect(
      await pager.findByText(`${first - 10} to ${first - 1} of ${total}`),
    ).toBeInTheDocument();
    expect(await policyRows()).toHaveLength(10);
    expect(location()).toBe(`/policies/YE?page=${(first - 1) / 10}`);
    expect(screen.getByRole("link", { name: "Changes" })).toHaveAttribute(
      "href",
      `/policies/YE?page=${(first - 1) / 10}&view=changes`,
    );
  });

  it("keeps its search as a Policy opens, and clears it where nothing matches", async () => {
    await addedPolicy("FJ");
    open("/policies?q=fiji");
    fireEvent.click(await policyRow(/^Fiji/));
    await waitFor(() => expect(location()).toBe("/policies/FJ?q=fiji"));
    await grid("Fiji");

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Policies" }),
      { target: { value: "atlantis" } },
    );
    expect(await screen.findByText("No Policies match")).toBeVisible();
    expect(screen.getByText("You searched for “atlantis”.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await policyRow(/^Fiji/);
    expect(location()).toBe("/policies/FJ");
  });

  it("searches by Account name, keeping its Country", async () => {
    await addedPolicy("PT", acme);
    await addedPolicy("ES");
    open("/policies/default");

    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search Policies" }),
      { target: { value: "acme" } },
    );

    // Portugal may start on a later page: it shows once the search applies.
    await policyRow(/^Portugal/);
    await waitFor(async () =>
      expect(
        (await policyRows()).map(({ textContent }) => textContent).join(),
      ).not.toContain("Spain"),
    );
    await policyRow(/^Acme ConstructionIn Portugal/);
  });

  it("adds a Policy for a Country and an Account, and opens it", async () => {
    open("/policies/default");

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Policy" }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("combobox", { name: "Country" }));
    fireEvent.click(await screen.findByRole("option", { name: "Chile" }));
    await chooseOption(form, "Account", "Acme Construction");
    fireEvent.click(form.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(location()).toBe(`/policies/CL/${acme}`));
    const table = await grid("Acme Construction in Chile");
    expect(
      table.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toEqual([
      "Setting",
      "DefaultOpen to change",
      "ChileOpen to change",
      "Acme Construction in ChileThis Policy: click a cell to change it",
    ]);
    // Catalina Muñoz is Acme's in Chile.
    expect(
      screen.getByRole("list", { name: "Workers under this Policy" }),
    ).toHaveTextContent("Catalina Muñoz");
  });
});

describe("who may open a Policy", () => {
  it("is Not permitted to anyone but an Administrator", async () => {
    await addedPolicy("KZ");
    renderAt("/policies/KZ", data, {
      email: "tomhughes@recipher.co.uk",
      grants: {},
      policies,
    });

    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("a layer with no Policy", () => {
  it("says so, and Add starts one, empty", async () => {
    await offered("Unchanged leave");
    open("/policies/FR");

    expect(
      await screen.findByRole("heading", { name: "No Policy for France yet" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    const table = await grid("France");
    expect(
      table.getByRole("button", { name: /^Unchanged leave: / }),
    ).toHaveAccessibleName(
      "Unchanged leave: 25 days a year, approval in advance, no backdating, nothing carries over, from Default",
    );
    expect(
      table.getByRole("button", { name: /^Leave year starts/ }),
    ).toHaveAccessibleName("Leave year starts: 1 January, from Default");
  });

  it("goes to a Country's address in capitals, and finds no Country or Account that isn't one", async () => {
    await addedPolicy("IS");
    open("/policies/is");
    await waitFor(() => expect(location()).toBe("/policies/IS"));
    expect(await grid("Iceland")).toBeTruthy();
  });

  it.each(["/policies/XX", "/policies/IS/01KZ00000000000000000000ZZ"])(
    "finds no Policy at %s",
    async (url) => {
      open(url);

      expect(
        await screen.findByRole("heading", { name: /not found/i }),
      ).toBeInTheDocument();
    },
  );
});

describe("a Policy's grid", () => {
  it("shows each layer's say, editing only its own column, another's heading opening it", async () => {
    const type = await offered("Stacked leave");
    const country = await addedPolicy("UY");
    await policies.setPolicyType(country.id, type.id, perYear(20), setUpDay);
    await addedPolicy("UY", acme);
    open(`/policies/UY/${acme}`);

    const table = await grid("Acme Construction in Uruguay");
    const row = within(
      table.getByRole("rowheader", { name: /^Stacked leave/ }).closest("tr")!,
    );
    const cells = row.getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("25 days a year");
    expect(cells[1]).toHaveTextContent("20 days a year");
    expect(
      within(cells[2]).getByRole("button", { name: /^Stacked leave: / }),
    ).toHaveAccessibleName(
      "Stacked leave: 20 days a year, approval in advance, no backdating, nothing carries over, from Uruguay",
    );
    // Only the Policy's own column has buttons.
    expect(within(cells[1]).queryByRole("button")).toBeNull();
    expect(table.getByRole("link", { name: /^Uruguay/ })).toHaveAttribute(
      "href",
      "/policies/UY",
    );
  });

  it("sets a Type in its own column, saying what the layer above gives, and hands it back", async () => {
    await offered("Handed leave");
    await addedPolicy("PH");
    open("/policies/PH");

    fireEvent.click(
      await (
        await grid("Philippines")
      ).findByRole("button", {
        name: /^Handed leave: /,
      }),
    );
    const form = await dialog();
    expect(
      screen.getByText(/^Default gives: 25 days a year, approval in advance/),
    ).toBeVisible();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "30" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    const set = await (
      await grid("Philippines")
    ).findByRole("button", {
      name: "Handed leave: 30 days a year, approval in advance, no backdating, nothing carries over",
    });
    fireEvent.click(set);
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Use Default" }),
    );

    expect(
      await (
        await grid("Philippines")
      ).findByRole("button", {
        name: "Handed leave: 25 days a year, approval in advance, no backdating, nothing carries over, from Default",
      }),
    ).toBeInTheDocument();
  });

  it("withdraws a Type in a Country Policy, struck through", async () => {
    await offered("Dropped leave");
    await addedPolicy("HR");
    open("/policies/HR");

    fireEvent.click(
      await (
        await grid("Croatia")
      ).findByRole("button", {
        name: /^Dropped leave: /,
      }),
    );
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Withdraw in Croatia" }),
    );
    // Asked first: nothing is withdrawn by then.
    const asking = await asked();
    expect(
      asking.getByText(/^Workers here can’t have it any more/),
    ).toBeVisible();
    await press(asking, "Cancel");
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Withdraw in Croatia" }),
    );
    await press(await asked(), "Withdraw");
    expect(await findToast("status")).toHaveTextContent(
      "Withdrew Dropped leave",
    );

    const withdrawn = await (
      await grid("Croatia")
    ).findByRole("button", { name: "Dropped leave: Withdrawn" });
    expect(within(withdrawn).getByText("Withdrawn")).toHaveClass(
      "line-through",
    );
  });

  it("offers no withdrawing in an Account Policy", async () => {
    await offered("Firm leave");
    await addedPolicy("EG", acme);
    open(`/policies/EG/${acme}`);

    fireEvent.click(
      await (
        await grid("Acme Construction in Egypt")
      ).findByRole("button", { name: /^Firm leave: / }),
    );

    const form = await dialog();
    expect(form.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(form.queryByRole("button", { name: /^Withdraw/ })).toBeNull();
  });

  it("sets its Leave year, saying first how many Workers' it moves, or leaves it to the layer above", async () => {
    // Catalina Muñoz is the one Worker in Chile.
    await addedPolicy("CL");
    open("/policies/CL");
    const own = async () =>
      (
        await policies.policyAt({
          country: "CL",
          region: null,
          accountId: null,
        })
      )?.leaveYear;
    const moves =
      "This moves the Leave years of 1 Worker. Leave years that have ended stay as they are. The time between the last of those and the new start gives a share of the Allowance, and anything left of it carries over.";

    fireEvent.click(
      await (
        await grid("Chile")
      ).findByRole("button", {
        name: /^Leave year starts/,
      }),
    );
    let form = await dialog();
    expect(form.getByText("Default starts it on 1 January.")).toBeVisible();
    expect(form.queryByRole("note")).toBeNull();
    await chooseOption(form, "Month", "April");
    expect(await form.findByRole("note")).toHaveTextContent(moves);
    await chooseOption(form, "Month", "January");
    await waitFor(() => expect(form.queryByRole("note")).toBeNull());
    await chooseOption(form, "Month", "April");
    // Not before it says so.
    expect(form.getByRole("button", { name: "Save" })).toBeDisabled();
    await press(form, "Save");
    const set = await (
      await grid("Chile")
    ).findByRole("button", { name: "Leave year starts: 1 April" });

    fireEvent.click(set);
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(form.getByRole("combobox", { name: "Month" })).toHaveTextContent(
      "January",
    );
    expect(form.getByText("Saving leaves it to Default.")).toBeVisible();
    expect(await form.findByRole("note")).toHaveTextContent(moves);
    expect(await own()).toEqual({ day: 1, month: 4 });

    await press(form, "Save");
    expect(
      await (
        await grid("Chile")
      ).findByRole("button", {
        name: "Leave year starts: 1 January, from Default",
      }),
    ).toBeInTheDocument();
    expect(await own()).toBeNull();
  });

  it("sets the Leave year typed after handing it back, and says nothing where it moves nobody", async () => {
    // Nobody works in Bhutan.
    const bhutan = await addedPolicy("BT");
    await policies.setLeaveYear(bhutan.id, { day: 1, month: 4 });
    open("/policies/BT");

    fireEvent.click(
      await (
        await grid("Bhutan")
      ).findByRole("button", { name: "Leave year starts: 1 April" }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    fireEvent.change(form.getByRole("spinbutton", { name: "Day" }), {
      target: { value: "6" },
    });
    expect(form.queryByText("Saving leaves it to Default.")).toBeNull();
    await waitFor(() =>
      expect(form.queryByText(/^Counting the Workers/)).toBeNull(),
    );
    expect(form.queryByRole("note")).toBeNull();
    await press(form, "Save");

    expect(
      await (
        await grid("Bhutan")
      ).findByRole("button", { name: "Leave year starts: 6 January" }),
    ).toBeInTheDocument();
  });

  it("starts the Leave year on each Worker's Start date, checked against a preview of the first Type on their Balance cards", async () => {
    const uruguay = await addedPolicy("UY");
    const aardvark = await offered("Aardvark leave", perYear(3));
    await policies.setPolicyType(
      uruguay.id,
      aardvark.id,
      {
        ...annual,
        counting: {
          per: "leaveYear",
          allowance: 15,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 36, allowance: 16 }],
          },
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    await offered("Aardwolf leave", perYear(7));
    open("/policies/UY");

    fireEvent.click(
      await (
        await grid("Uruguay")
      ).findByRole("button", {
        name: "Leave year starts: 1 January, from Default",
      }),
    );
    const form = await dialog();
    expect(
      form.getByRole("radio", { name: "On the same day for everyone" }),
    ).toBeChecked();
    fireEvent.click(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    expect(form.queryByRole("spinbutton", { name: "Day" })).toBeNull();

    const preview = within(form.getByRole("region", { name: "Preview" }));
    const years = () =>
      within(preview.getByRole("list", { name: "Their first Leave years" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    // Today's, until it's changed.
    expect(years()[0]).toBe("15 Jun 2026 – 14 Jun 202715 days");
    await pickDate(
      preview.getByLabelText("Someone who starts on"),
      "2024-01-15",
    );
    expect(years()).toEqual([
      "15 Jan 2024 – 14 Jan 202515 days",
      "15 Jan 2025 – 14 Jan 202615 days",
      "15 Jan 2026 – 14 Jan 202715 days",
      "15 Jan 2027 – 14 Jan 202816 days3 years on 15 Jan 2027",
    ]);
    expect(
      preview.getByRole("combobox", { name: "would have, of" }),
    ).toHaveTextContent("Aardvark leave");
    await chooseOption(preview, "would have, of", "Aardwolf leave");
    expect(years()[3]).toBe("15 Jan 2027 – 14 Jan 20287 days");

    await press(form, "Save");
    fireEvent.click(
      await (
        await grid("Uruguay")
      ).findByRole("button", {
        name: "Leave year starts: On each Worker’s Start date",
      }),
    );
    expect(
      (
        await policies.policyAt({
          country: "UY",
          region: null,
          accountId: null,
        })
      )?.leaveYear,
    ).toEqual({
      from: "startDate",
      months: 0,
    });
  });

  it("lets an Account's Policy have either kind of Leave year under its Country's other", async () => {
    const country = await addedPolicy("PY");
    await addedPolicy("PY", acme);
    await policies.setLeaveYear(country.id, { from: "startDate", months: 0 });
    open(`/policies/PY/${acme}`);
    const own = async () =>
      (
        await policies.policyAt({
          country: "PY",
          region: null,
          accountId: acme,
        })
      )?.leaveYear;
    const name = "Acme Construction in Paraguay";

    fireEvent.click(
      await (
        await grid(name)
      ).findByRole("button", {
        name: "Leave year starts: On each Worker’s Start date, from Paraguay",
      }),
    );
    let form = await dialog();
    expect(
      form.getByText("Paraguay starts it on each Worker’s Start date."),
    ).toBeVisible();
    fireEvent.click(
      form.getByRole("radio", { name: "On the same day for everyone" }),
    );
    await chooseOption(form, "Month", "April");
    await press(form, "Save");
    const fixed = await (
      await grid(name)
    ).findByRole("button", { name: "Leave year starts: 1 April" });
    expect(await own()).toMatchObject({ day: 1, month: 4 });

    fireEvent.click(fixed);
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Paraguay" }));
    expect(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    ).toBeChecked();
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));

    await policies.setLeaveYear(country.id, { day: 1, month: 7 });
    const account = (await policies.policyAt({
      country: "PY",
      region: null,
      accountId: acme,
    }))!;
    await policies.setLeaveYear(account.id, { from: "startDate", months: 0 });
    expect(await own()).toEqual({ from: "startDate", months: 0 });
  });

  it("has one line in its History for the Leave year, where older Changes keep their two", async () => {
    const policy = await addedPolicy("SR");
    await policies.setLeaveYear(policy.id, { day: 1, month: 4 });
    await policies.setLeaveYear(policy.id, { from: "startDate", months: 0 });
    await policies.setLeaveYear(policy.id, null);
    const owner = await testDb<DB>({ owner: true });
    await owner
      .updateTable("history")
      .set({
        before: JSON.stringify({ leaveYearDay: null, leaveYearMonth: null }),
        after: JSON.stringify({ leaveYearDay: 1, leaveYearMonth: 4 }),
      })
      .where("recordId", "=", policy.id)
      .where("version", "=", 2)
      .execute();
    open("/policies/SR?view=changes");

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent(
      "Leave year startsOn each Worker’s Start date → From the layer above",
    );
    expect(changes[1]).toHaveTextContent(
      "Leave year starts1 April → On each Worker’s Start date",
    );
    expect(changes[2]).toHaveTextContent(/Leave year starts on day.* → 1/);
    expect(changes[2]).toHaveTextContent(/Leave year starts in.* → April/);
  });

  it("lists a Country's Account Policies under its grid", async () => {
    await addedPolicy("SN", acme);
    open("/policies/SN");

    const accounts = within(
      (
        await screen.findByRole("heading", {
          name: "Accounts with a Policy of their own here",
        })
      ).closest("section")!,
    );
    expect(
      accounts.getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute("href", `/policies/SN/${acme}`);
  });
});

describe("a Leave year that starts some months after the Start date", () => {
  /** Its note where a Type's Waiting period doesn't match, `name`'s line. */
  const noted = (
    scope: Pick<typeof screen, "queryByRole">,
    name: string,
  ): string | null => {
    const note = scope.queryByRole("note", { name: "Waiting periods" });
    return (
      note &&
      (within(note)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
        .find((text) => text.startsWith(name)) ??
        null)
    );
  };
  const none = (name: string) =>
    `${name} has no Waiting period, so a Worker has a share of it for their first 6 months, and a full Allowance after that.`;

  it("is chosen from on it to 11 months after it, the preview, grid and History saying which", async () => {
    const eritrea = await addedPolicy("ER");
    const aardvark = await offered("Aardvark yearly leave", {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 10,
        waitingPeriod: {
          length: 6,
          unit: "months",
          variant: "nothingUntilEnd",
        },
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 18, allowance: 11 }],
        },
        carryOver: noCarryOver,
      },
    });
    open("/policies/ER");
    fireEvent.click(
      await (
        await grid("Eritrea")
      ).findByRole("button", { name: /^Leave year starts/ }),
    );
    const form = await dialog();
    fireEvent.click(
      form.getByRole("radio", { name: "By each Worker’s Start date" }),
    );
    const starts = form.getByRole("combobox", { name: "Starts" });
    expect(starts).toHaveTextContent("on it");
    fireEvent.click(starts);
    fireEvent.keyDown(starts, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toHaveLength(12);
    expect([options[0], options[1], options[11]]).toEqual([
      "on it",
      "1 month after it",
      "11 months after it",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "6 months after it" }));

    const preview = within(form.getByRole("region", { name: "Preview" }));
    await pickDate(
      preview.getByLabelText("Someone who starts on"),
      "2026-04-01",
    );
    await chooseOption(preview, "would have, of", aardvark.name);
    expect(
      within(preview.getByRole("list", { name: "Their first Leave years" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "1 Oct 2025 – 30 Sep 20260 daysin the Waiting period",
      "1 Oct 2026 – 30 Sep 202710 days",
      "1 Oct 2027 – 30 Sep 202811 days1 year 6 months on 1 Oct 2027",
      "1 Oct 2028 – 30 Sep 202911 days",
    ]);
    await press(form, "Save");

    expect(
      await (
        await grid("Eritrea")
      ).findByRole("button", {
        name: "Leave year starts: 6 months after each Worker’s Start date",
      }),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "ER",
          region: null,
          accountId: null,
        })
      )?.leaveYear,
    ).toEqual({
      from: "startDate",
      months: 6,
    });
    expect(eritrea.leaveYear).toBeNull();
    cleanup();
    open("/policies/ER?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Leave year startsFrom the layer above → 6 months after each Worker’s Start date",
    );
  });

  it("notes a Waiting period that doesn't match in its dialog, the Type's and under the grid, while it holds", async () => {
    const type = await offered("Unwaited leave");
    const lesotho = await addedPolicy("LS");
    await policies.setLeaveYear(lesotho.id, { from: "startDate", months: 0 });
    open("/policies/LS");

    // In the Leave year dialog, as the months are chosen.
    fireEvent.click(
      await (
        await grid("Lesotho")
      ).findByRole("button", { name: /^Leave year starts/ }),
    );
    expect(noted(screen, type.name)).toBeNull();
    const form = await dialog();
    await chooseOption(form, "Starts", "6 months after it");
    expect(noted(form, type.name)).toBe(none(type.name));
    // Never refused.
    await press(form, "Save");

    // Under the grid.
    const cell = async () =>
      (await grid("Lesotho")).findByRole("button", {
        name: new RegExp(`^${type.name}: `),
      });
    await waitFor(() => expect(noted(screen, type.name)).toBe(none(type.name)));

    // In the Type's dialog, of that Type alone, as it's typed.
    fireEvent.click(await cell());
    const settings = await dialog();
    const line = () =>
      settings.queryByRole("note", { name: "Waiting periods" })?.textContent;
    expect(line()).toBe(none(type.name));
    await chooseOption(settings, "Waiting period", "In months");
    expect(line()).toBeUndefined();
    const typed = (length: string) =>
      fireEvent.change(
        settings.getByRole("spinbutton", { name: "Waiting period length" }),
        { target: { value: length } },
      );
    typed("3");
    expect(line()).toBe(
      "Unwaited leave’s Waiting period is 3 months, but the first full Leave year starts after 6. A Worker has a share of it in between.",
    );
    typed("8");
    expect(line()).toMatch(/A Worker waits 2 months into that year/);
    typed("6");
    expect(line()).toBeUndefined();
    await chooseOption(
      settings,
      "During the Waiting period",
      "Earned from the Start date, credited once it’s over",
    );
    expect(line()).toMatch(/^Unwaited leave is earned during its Waiting/);
    await chooseOption(
      settings,
      "During the Waiting period",
      "Nothing is earned until it ends",
    );
    await press(settings, "Save");

    // It matches now, so its line has gone.
    await waitFor(() => expect(noted(screen, type.name)).toBeNull());
    expect(await cell()).toHaveTextContent("Waiting period of 6 months");
  });
});

describe("a Policy's Changes", () => {
  it("lists its own and every Type's, a cell's by its Type's name", async () => {
    const type = await offered("Chronicled leave");
    const policy = await addedPolicy("SB");
    await policies.setPolicyType(policy.id, type.id, perYear(12.5), setUpDay);
    open("/policies/SB?view=changes");

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    const [edited] = changes.getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Chronicled leaveNot set here → 12.5 days a year, approval in advance, no backdating, nothing carries over",
    );
    expect(
      changes.getByText("Type Chronicled leave", { exact: false }),
    ).toBeInTheDocument();
  });
});

describe("removing a Policy", () => {
  it("removes an empty one, adds it again, and shows both in its Changes", async () => {
    const policy = await addedPolicy("ZW");
    open("/policies/ZW");

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Zimbabwe’s Policy" }),
    );
    const asked = await dialog();
    expect(
      asked.getByRole("heading", { name: "Remove Zimbabwe’s Policy?" }),
    ).toBeVisible();
    expect(asked.getByText(/You can add it again\.$/)).toBeVisible();
    await press(asked, "Remove");
    expect(await findToast("status")).toHaveTextContent(
      "Removed Zimbabwe’s Policy",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await grid("Zimbabwe");
    expect(
      (
        await policies.policyAt({
          country: "ZW",
          region: null,
          accountId: null,
        })
      )?.id,
    ).toBe(policy.id);

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    const kinds = changes
      .getAllByRole("listitem")
      .map((item) => item.querySelector("header")?.textContent ?? "");
    expect(kinds.slice(0, 3)).toEqual([
      "Added againAlice",
      "RemovedAlice",
      "AddedAlice",
    ]);
    expect(changes.queryByText("removed")).toBeNull();
  });

  it("keeps it when asked and told not to", async () => {
    await addedPolicy("WS");
    open("/policies/WS");

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Samoa’s Policy" }),
    );
    await press(await dialog(), "Cancel");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      await policies.policyAt({ country: "WS", region: null, accountId: null }),
    ).toBeDefined();
  });

  it("offers no Remove for a Policy that sets something", async () => {
    await addedPolicy("TO");
    const policy = (await policies.policyAt({
      country: "TO",
      region: null,
      accountId: null,
    }))!;
    await policies.setLeaveYear(policy.id, { day: 1, month: 7 });
    open("/policies/TO");

    await grid("Tonga");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });
});
