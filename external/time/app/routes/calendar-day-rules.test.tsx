import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { chooseOption } from "../test/select";

// Setting the Scheduling rules of a Type in calendar days (ADR 0119), as
// Russia's 14 calendar days in one go.

const { policies, open, offered } = await policyPages();

const twentyEight: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance: 28,
    dayCount: { days: "exceptHolidays" },
    carryOver: noCarryOver,
  },
};

describe("the Scheduling rules of a Type in calendar days", () => {
  it("are set in its own row, saying what a day and a week are, their notes in calendar days", async () => {
    const { id } = await offered("Отпуск", twentyEight);
    open("/policies/default");
    fireEvent.click(
      await (
        await grid("Default")
      ).findByRole("button", { name: "Отпуск’s Scheduling rules: None" }),
    );
    const form = await dialog();
    expect(
      form.getByText(
        /counting every day except Holidays: a day here is one it counts, and a week is 7 of them/,
      ),
    ).toBeVisible();

    // 5 weeks are 35 calendar days, more than the 28 it gives.
    await chooseOption(form, "Kind of Requirement", "In total");
    fireEvent.click(form.getByRole("button", { name: "Add a Requirement" }));
    expect(form.queryByText(/is more than the Allowance/)).toBeNull();
    fireEvent.change(form.getByLabelText("Total length"), {
      target: { value: "5" },
    });
    expect(
      form.getByText(
        "5 weeks in the Leave year is more than the Allowance, 28 calendar days.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Total length"), {
      target: { value: "4" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await (
        await grid("Default")
      ).findByRole("button", {
        name: "Отпуск’s Scheduling rules: 4 weeks in the Leave year",
      }),
    ).toBeVisible();
    expect((await policies.defaultPolicy()).entries[id]).toMatchObject({
      counting: {
        unit: "calendarDays",
        dayCount: { days: "exceptHolidays" },
        schedulingRules: [
          { kind: "total", length: { amount: 4, unit: "weeks" } },
        ],
      },
    });
  });
});
