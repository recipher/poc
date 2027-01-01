import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { doesNotCount } from "../lib/policies";
import { annual, dialog, grid, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { setUpDay } from "../test/set-up-day.ts";

// A Policy's own settings: Holidays, Timesheet, Standard day and Full-time
// week.
// Each case uses its own Countries and Types, so none clashes with another's.

const { policies, open, offered, addedPolicy } = await policyPages();

const acme = seededAccount("Acme Construction");

describe("a Policy's Holidays", () => {
  const holidaysCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Holidays" })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("shows each layer's beside the Leave year, Fixed where none sets them, and where they come from", async () => {
    const type = await offered("Floated leave");
    const country = await addedPolicy("KE");
    await addedPolicy("KE", acme);
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open(`/policies/KE/${acme}`);

    const cells = await holidaysCells("Acme Construction in Kenya");
    expect(cells[0]).toHaveTextContent("Fixed");
    expect(cells[1]).toHaveTextContent("Floating into Floated leave");
    expect(
      within(cells[2]).getByRole("button", { name: /^Holidays: / }),
    ).toHaveAccessibleName("Holidays: Floating into Floated leave, from Kenya");
    expect(
      within(cells[0]).getByLabelText(
        "Holidays: Fixed, as no Policy sets them",
      ),
    ).toBeInTheDocument();
  });

  it("makes them Floating into a Type that counts, then Fixed, then leaves them to the layer above", async () => {
    await offered("Chosen leave");
    await offered("Sickish", { ...annual, counting: doesNotCount });
    await addedPolicy("TZ");
    open("/policies/TZ");

    fireEvent.click(
      await (
        await grid("Tanzania")
      ).findByRole("button", { name: /^Holidays: / }),
    );
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Floating/ }));
    const typeSelect = form.getByRole("combobox", { name: "Type" });
    fireEvent.click(typeSelect);
    fireEvent.keyDown(typeSelect, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"));
    // Only a Type that counts against an Entitlement is offered.
    expect(options.queryByRole("option", { name: "Sickish" })).toBeNull();
    fireEvent.click(options.getByRole("option", { name: "Chosen leave" }));
    await press(form, "Save");

    const floating = await (
      await grid("Tanzania")
    ).findByRole("button", { name: "Holidays: Floating into Chosen leave" });
    fireEvent.click(floating);
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Fixed/ }));
    await press(form, "Save");

    fireEvent.click(
      await (
        await grid("Tanzania")
      ).findByRole("button", { name: "Holidays: Fixed" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(
      await (
        await grid("Tanzania")
      ).findByRole("button", {
        name: "Holidays: Fixed, as no Policy sets them",
      }),
    ).toBeInTheDocument();
    expect(
      (
        await policies.policyAt({
          country: "TZ",
          region: null,
          accountId: null,
        })
      )?.holidays,
    ).toBeNull();
  });

  it("refuses Floating without a Type, saving nothing", async () => {
    await addedPolicy("ZM");
    open("/policies/ZM");

    fireEvent.click(
      await (
        await grid("Zambia")
      ).findByRole("button", { name: /^Holidays: / }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Floating/ }));
    await press(form, "Save");

    expect(
      await form.findByText("Choose the Type they’re added to"),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "ZM",
          region: null,
          accountId: null,
        })
      )?.holidays,
    ).toBeNull();
  });

  it("warns when the Type they float into doesn't count in this Policy", async () => {
    const type = await offered("Withdrawable leave");
    const country = await addedPolicy("MW");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    const account = await addedPolicy("MW", acme);
    await policies.setPolicyType(
      account.id,
      type.id,
      {
        ...annual,
        counting: doesNotCount,
      },
      setUpDay,
    );
    open(`/policies/MW/${acme}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Holidays float into Withdrawable leave, which doesn’t count against an Entitlement here, so they add nothing.",
    );
  });

  it("refuses Archiving the Type they float into, saying why", async () => {
    const type = await offered("Archivable leave");
    const country = await addedPolicy("LS");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/LS");

    fireEvent.click(
      await (
        await grid("Lesotho")
      ).findByRole("button", { name: "Archive Archivable leave" }),
    );
    await press(await dialog(), "Archive");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The Lesotho Policy floats its Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
    expect(
      (await policies.listTypes()).find(({ id }) => id === type.id)?.archived,
    ).toBe(false);
  });

  it("names the first of several Policies floating into the Type, and how many more", async () => {
    const type = await offered("Doubly floated leave");
    for (const country of ["LR", "LY"] as const) {
      const policy = await addedPolicy(country);
      await policies.setHolidays(
        policy.id,
        { kind: "floating", typeId: type.id },
        "2026-06-15",
      );
    }
    open("/policies/LR");

    fireEvent.click(
      await (
        await grid("Liberia")
      ).findByRole("button", { name: "Archive Doubly floated leave" }),
    );
    await press(await dialog(), "Archive");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The Liberia Policy and 1 more float their Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
  });

  it("refuses withdrawing the Type they float into, saying why", async () => {
    const type = await offered("Unwithdrawable leave");
    const country = await addedPolicy("KH");
    await policies.setHolidays(
      country.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/KH");

    fireEvent.click(
      await (
        await grid("Cambodia")
      ).findByRole("button", { name: /^Unwithdrawable leave: / }),
    );
    const form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Withdraw in Cambodia" }));

    expect(await form.findByRole("alert")).toHaveTextContent(
      "The Cambodia Policy floats its Holidays into that Type: make them Fixed there, or float them into another Type, first",
    );
  });

  it("offers no Remove for a Policy that sets only its Holidays", async () => {
    const policy = await addedPolicy("BW");
    await policies.setHolidays(policy.id, { kind: "fixed" }, "2026-06-15");
    open("/policies/BW");

    await grid("Botswana");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const type = await offered("Historic leave");
    const policy = await addedPolicy("NA");
    await policies.setHolidays(
      policy.id,
      {
        kind: "floating",
        typeId: type.id,
      },
      "2026-06-15",
    );
    open("/policies/NA?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "HolidaysFrom the layer above → Floating into Historic leave",
    );
  });
});

describe("a Policy's Timesheet", () => {
  /** The Timesheet cells in the grid named `name`. */
  const timesheetCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Timesheet" })
        .closest("tr")!,
    ).getAllByRole("cell");

  /** Opens the Timesheet cell of the grid named `name`. */
  const openTimesheet = async (name: string) =>
    fireEvent.click(
      await (await grid(name)).findByRole("button", { name: /^Timesheet: / }),
    );

  it("shows each layer's, Off from the Default, and where it comes from", async () => {
    const country = await addedPolicy("TT");
    await addedPolicy("TT", acme);
    await policies.setTimesheet(country.id, {
      state: "required",
      from: "2027-01-04",
    });
    open(`/policies/TT/${acme}`);

    const cells = await timesheetCells(
      "Acme Construction in Trinidad & Tobago",
    );
    expect(cells[0]).toHaveTextContent("Off");
    expect(cells[1]).toHaveTextContent("Required from 4 Jan 2027");
    expect(
      within(cells[2]).getByRole("button", { name: /^Timesheet: / }),
    ).toHaveAccessibleName(
      "Timesheet: Required from 4 Jan 2027, from Trinidad & Tobago",
    );
  });

  it("makes it Required from today, edits the date into the future, makes it Optional, then leaves it to the layer above", async () => {
    await addedPolicy("JM");
    open("/policies/JM");

    await openTimesheet("Jamaica");
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Required/ }));
    // The renderer's today.
    expect(form.getByLabelText("Applies from")).toHaveValue("2026-06-15");
    await press(form, "Save");

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", {
        name: "Timesheet: Required from 15 Jun 2026",
      }),
    );
    form = await dialog();
    fireEvent.change(form.getByLabelText("Applies from"), {
      target: { value: "2027-02-01" },
    });
    await press(form, "Save");

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Required from 1 Feb 2027" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Optional/ }));
    await press(form, "Save");

    fireEvent.click(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Optional" }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Use Default" }));
    expect(
      await (
        await grid("Jamaica")
      ).findByRole("button", { name: "Timesheet: Off, from Default" }),
    ).toBeInTheDocument();
    expect(
      (
        await policies.policyAt({
          country: "JM",
          region: null,
          accountId: null,
        })
      )?.timesheet,
    ).toBeNull();
  });

  it("refuses Required without a date, saving nothing", async () => {
    await addedPolicy("BB");
    open("/policies/BB");

    await openTimesheet("Barbados");
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Required/ }));
    fireEvent.change(form.getByLabelText("Applies from"), {
      target: { value: "" },
    });
    await press(form, "Save");

    expect(
      await form.findByText("Give the date it applies from"),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "BB",
          region: null,
          accountId: null,
        })
      )?.timesheet,
    ).toBeNull();
  });

  it("refuses an Account Policy a setting lower than its Country's, saving nothing", async () => {
    const country = await addedPolicy("BS");
    await policies.setTimesheet(country.id, { state: "optional" });
    await addedPolicy("BS", acme);
    open(`/policies/BS/${acme}`);

    await openTimesheet("Acme Construction in the Bahamas");
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Off/ }));
    await press(form, "Save");

    expect(
      await form.findByText(
        "An Account Policy may raise the Timesheet its Country or Region gives, never lower it",
      ),
    ).toBeVisible();
    expect(
      (
        await policies.policyAt({
          country: "BS",
          region: null,
          accountId: acme,
        })
      )?.timesheet,
    ).toBeNull();
  });

  it("offers no Remove for a Policy that sets only its Timesheet", async () => {
    const policy = await addedPolicy("BZ");
    await policies.setTimesheet(policy.id, { state: "off" });
    open("/policies/BZ");

    await grid("Belize");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const policy = await addedPolicy("GY");
    await policies.setTimesheet(policy.id, {
      state: "required",
      from: "2027-01-04",
    });
    open("/policies/GY?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "TimesheetFrom the layer above → Required from 4 Jan 2027",
    );
  });
});

describe("a Policy's Standard day", () => {
  /** The Standard day cells in the grid named `name`. */
  const standardDayCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Standard day" })
        .closest("tr")!,
    ).getAllByRole("cell");

  /** Opens the Standard day cell of the grid named `name`. */
  const openStandardDay = async (name: string) =>
    fireEvent.click(
      await (
        await grid(name)
      ).findByRole("button", { name: /^Standard day: / }),
    );

  it("shows each layer's under Leave year starts, 8h from the Default, bold where set and faint where inherited", async () => {
    const country = await addedPolicy("KI");
    await addedPolicy("KI", acme);
    await policies.setStandardDay(country.id, 450, "2026-06-15");
    open(`/policies/KI/${acme}`);

    const table = await grid("Acme Construction in Kiribati");
    const headers = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(headers.indexOf("Standard day")).toBe(
      headers.indexOf("Leave year starts") + 1,
    );
    const cells = await standardDayCells("Acme Construction in Kiribati");
    expect(cells[0]).toHaveTextContent("8hWithout a Working pattern");
    expect(cells[1]).toHaveTextContent("7h 30mWithout a Working pattern");
    expect(cells[1]!.firstElementChild).toHaveClass("font-medium");
    const own = within(cells[2]).getByRole("button", {
      name: /^Standard day: /,
    });
    expect(own).toHaveAccessibleName("Standard day: 7h 30m, from Kiribati");
    expect(own).toHaveClass("text-muted-foreground/70");
  });

  it("sets it in hours and minutes, saying nothing is Recounted where no Type counts in hours, then leaves it to the layer above when blank", async () => {
    await addedPolicy("TV");
    open("/policies/TV");

    await openStandardDay("Tuvalu");
    let form = await dialog();
    expect(form.getByText(/Default gives 8h/)).toBeVisible();
    expect(
      form.getByText(
        "No Type counts in hours here, so saving Recounts nothing.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "7" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "30" },
    });
    await press(form, "Save");

    fireEvent.click(
      await (
        await grid("Tuvalu")
      ).findByRole("button", { name: "Standard day: 7h 30m" }),
    );
    expect(
      (
        await policies.policyAt({
          country: "TV",
          region: null,
          accountId: null,
        })
      )?.standardDay,
    ).toBe(450);
    form = await dialog();
    expect(form.getByLabelText("Hours")).toHaveValue(7);
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "" },
    });
    await press(form, "Save");

    expect(
      await (
        await grid("Tuvalu")
      ).findByRole("button", { name: "Standard day: 8h, from Default" }),
    ).toBeInTheDocument();
    expect(
      (
        await policies.policyAt({
          country: "TV",
          region: null,
          accountId: null,
        })
      )?.standardDay,
    ).toBeNull();
  });

  it("refuses nothing at all, more than 24h, and minutes past 59, saving nothing", async () => {
    await addedPolicy("NR");
    open("/policies/NR");

    await openStandardDay("Nauru");
    const form = await dialog();
    for (const [hours, minutes] of [
      ["0", "0"],
      ["24", "1"],
      ["7", "60"],
      ["7.5", ""],
    ] as const) {
      fireEvent.change(form.getByLabelText("Hours"), {
        target: { value: hours },
      });
      fireEvent.change(form.getByLabelText("Minutes"), {
        target: { value: minutes },
      });
      await press(form, "Save");

      expect(
        await form.findByText(
          "Give whole hours and minutes, more than 0 and at most 24h",
        ),
      ).toBeVisible();
    }
    expect(
      (
        await policies.policyAt({
          country: "NR",
          region: null,
          accountId: null,
        })
      )?.standardDay,
    ).toBeNull();
  });

  it("is never blank on the Default", async () => {
    open("/policies/default");

    await openStandardDay("Default");
    const form = await dialog();
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), {
      target: { value: "" },
    });
    await press(form, "Save");

    expect(
      await form.findByText("The Default Policy always has a Standard day"),
    ).toBeVisible();
    expect((await policies.defaultPolicy()).standardDay).toBe(480);
  });

  it("offers no Remove for a Policy that sets only its Standard day", async () => {
    const policy = await addedPolicy("FM");
    await policies.setStandardDay(policy.id, 420, "2026-06-15");
    open("/policies/FM");

    await grid("Micronesia");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is said in the Policy's Changes", async () => {
    const policy = await addedPolicy("MH");
    await policies.setStandardDay(policy.id, 450, "2026-06-15");
    open("/policies/MH?view=changes");

    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      "Standard dayFrom the layer above → 7h 30m",
    );
  });
});

describe("a Policy's Full-time week", () => {
  /** The Full-time week cells in the grid named `name`. */
  const fullTimeCells = async (name: string) =>
    within(
      (await grid(name))
        .getByRole("rowheader", { name: "Full-time week" })
        .closest("tr")!,
    ).getAllByRole("cell");

  it("offers no Remove for a Policy that sets only its Full-time week", async () => {
    const policy = await addedPolicy("VU");
    await policies.setFullTimeWeek(policy.id, { days: 5, minutes: 2250 });
    open("/policies/VU");

    await grid("Vanuatu");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("shows each layer's under Standard day, the Working week × Standard day where no Policy sets it", async () => {
    const country = await addedPolicy("WF");
    await addedPolicy("WF", acme);
    await policies.setStandardDay(country.id, 450, "2026-06-15");
    await policies.setFullTimeWeek(country.id, { days: 5, minutes: 2250 });
    open(`/policies/WF/${acme}`);

    const name = "Acme Construction in Wallis & Futuna";
    const table = await grid(name);
    const headers = table
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(headers.indexOf("Full-time week")).toBe(
      headers.indexOf("Standard day") + 1,
    );
    const cells = await fullTimeCells(name);
    expect(cells[0]).toHaveTextContent("Working week × 8h");
    expect(cells[1]).toHaveTextContent("5 days, 37h 30m");
    expect(cells[1]!.firstElementChild).toHaveClass("font-medium");
    expect(
      within(cells[2]).getByRole("button", { name: /^Full-time week: / }),
    ).toHaveAccessibleName(
      "Full-time week: 5 days, 37h 30m, from Wallis & Futuna",
    );
  });

  it("is set as days and hours a week together, saying Allowances move at once, and left to the layer above when both are blank", async () => {
    await addedPolicy("PN");
    open("/policies/PN");

    fireEvent.click(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", { name: "Full-time week: Working week × 8h" }),
    );
    let form = await dialog();
    expect(
      form.getByText(/Allowances pro-rated by Working pattern move at once/),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Days a week"), {
      target: { value: "4" },
    });
    await press(form, "Save");
    expect(
      await form.findByText(
        "Give both: 1 to 7 days a week, and more than 0 hours, at most 24h a day",
      ),
    ).toBeVisible();

    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "32" } });
    await press(form, "Save");
    fireEvent.click(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", { name: "Full-time week: 4 days, 32h" }),
    );
    expect(
      (
        await policies.policyAt({
          country: "PN",
          region: null,
          accountId: null,
        })
      )?.fullTimeWeek,
    ).toEqual({
      days: 4,
      minutes: 1920,
    });

    form = await dialog();
    fireEvent.change(form.getByLabelText("Days a week"), {
      target: { value: "" },
    });
    fireEvent.change(form.getByLabelText("Hours"), { target: { value: "" } });
    fireEvent.change(form.getByLabelText("Minutes"), { target: { value: "" } });
    await press(form, "Save");
    expect(
      await (
        await grid("Pitcairn Islands")
      ).findByRole("button", {
        name: "Full-time week: Working week × 8h",
      }),
    ).toBeInTheDocument();
    expect(
      (
        await policies.policyAt({
          country: "PN",
          region: null,
          accountId: null,
        })
      )?.fullTimeWeek,
    ).toBeNull();
  });
});
