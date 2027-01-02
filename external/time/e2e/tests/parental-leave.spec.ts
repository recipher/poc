import type { Page } from "@playwright/test";

import {
  expectingWorker,
  placingWorker,
  stubUrl,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, pageAs, pickDate, test } from "../test.ts";

// Parental leave on the suite's fixed today, Monday 15 June 2026. rhys is
// the suite's own Worker on Cobalt Facilities in the United Kingdom, with
// no Arrival, whose Policy there offers Paternity leave, 2 weeks for each
// Arrival, from the day itself to 52 weeks after. sara owns Cobalt, so
// decides his requests, and Priyanka Nair's, seeded: Adoption leave and
// Shared parental leave for a Placement expected 27 July 2026, neither
// decided. No other spec touches rhys or Priyanka.

const day = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}:`) });

/** The card of `name`, a Type and an Arrival, on the Balances strip. */
const card = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Balances" })
    .getByRole("listitem", { name });

test.describe(`${users.rhys.name}, expecting a child`, () => {
  test.use({ user: "rhys" });

  test("asks for Paternity leave for a new Arrival, sara approves it, and he adds the date of birth", async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/my-time-off`);

    // Two weeks from the due date, Monday 22 June to Sunday 5 July.
    await day(page, "Monday 22 June 2026").click();
    await day(page, "Sunday 5 July 2026").click();
    const asking = page.getByRole("form", { name: "Time off" });
    await asking.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "Paternity leave" }).click();
    await expect(
      asking
        .getByRole("radiogroup", { name: "Which Arrival?" })
        .getByRole("radio", { name: "A new one" }),
    ).toBeChecked();
    await expect(asking.getByRole("radio", { name: "Birth" })).toBeChecked();
    await pickDate(page, asking, "Due date", "2026-06-22");
    await expect(asking.getByText(/will see this Arrival/)).toHaveText(
      "All your Approvers will see this Arrival: its kind, dates and how many children. That’s your Account Owner, Workforce managers and HR managers, any HR team members who cover you, and our Administrators. Nobody else will.",
    );
    await expect(asking.getByLabel("Weeks")).toHaveValue("2");
    const counts = asking.getByRole("region", { name: "What it counts" });
    await expect(counts).toContainText("Counts 2 weeks");
    await expect(counts).toContainText("to take by 20 Jun 2027");
    await asking.getByRole("button", { name: "Request Leave" }).click();
    await expect(
      page.getByRole("region", { name: /^Notifications/ }).getByRole("status"),
    ).toHaveText("Requested Paternity leave");

    const due = card(page, "Paternity leave, Birth, due 22 Jun 2026");
    await expect(due).toContainText(
      "Birth, due 22 Jun 2026 · take it by 20 Jun 2027",
    );
    await expect(
      page.getByRole("button", {
        name: "Monday 22 June 2026: Working day, 8 hours, Paternity leave (Requested)",
      }),
    ).toBeVisible();

    // sara, Cobalt's Owner, approves it from Team.
    const sara = await pageAs(browser, "sara");
    try {
      await sara.page.setViewportSize({ width: 1280, height: 800 });
      await open(sara.page, `${timeUrl}/team/${expectingWorker.id}`);
      const selected = sara.page.getByRole("region", {
        name: "Selected Worker",
      });
      const toDecide = selected.getByRole("region", { name: "To decide" });
      const leave = toDecide.getByRole("article", {
        name: "Leave for Birth, due 22 Jun 2026",
      });
      await expect(leave).toContainText(
        `${expectingWorker.name} asks for Leave: Birth, due 22 Jun 2026`,
      );
      await expect(leave).toContainText(
        "None of this Arrival’s Leave is Approved yet",
      );
      await expect(
        leave.getByRole("listitem", { name: /^Paternity leave, / }),
      ).toContainText("2 weeks");
      await leave.getByRole("button", { name: "Approve" }).click();

      await expect(
        selected.getByRole("button", {
          name: "Monday 22 June 2026: Working day, 8 hours, Paternity leave (Approved)",
        }),
      ).toBeVisible();
      await expect(toDecide).toHaveCount(0);
    } finally {
      await sara.context.close();
    }

    // Born ten days early: the Window, and the last day to take it, move
    // with the date of birth.
    await open(page, `${timeUrl}/my-time-off`);
    await expect(
      page.getByRole("button", {
        name: "Monday 22 June 2026: Working day, 8 hours, Paternity leave (Approved)",
      }),
    ).toBeVisible();
    await due.getByRole("button", { name: "Add date of birth" }).click();
    const adding = page.getByRole("dialog", { name: "Add date of birth" });
    await pickDate(page, adding, "Date of birth", "2026-06-12");
    await expect(
      adding.getByRole("region", { name: "What it does" }),
    ).toContainText(
      "Paternity leave may then be taken from 12 Jun 2026 to 10 Jun 2027.",
    );
    await adding.getByRole("button", { name: "Save" }).click();

    const born = card(page, "Paternity leave, Birth, 12 Jun 2026");
    await expect(born).toContainText(
      "Birth, 12 Jun 2026 · take it by 10 Jun 2027",
    );
    await expect(
      born.getByRole("button", { name: "Add date of birth" }),
    ).toHaveCount(0);

    // What the stub's Bus heard of it: the request and its approval, each
    // in weeks, and nothing of the Arrival, its dates, kind or children.
    const accepted = await page.request.get(`${stubUrl}/__test/events`);
    expect(accepted.ok()).toBe(true);
    const events = (
      (await accepted.json()) as {
        detailType: string;
        detail: { timeOff?: { workerId: string } };
      }[]
    ).filter((event) => event.detail.timeOff?.workerId === expectingWorker.id);
    expect(events).toEqual([
      expect.objectContaining({
        detailType: "Time off added",
        detail: expect.objectContaining({
          unit: "weeks",
          typeName: "Paternity leave",
          timeOff: expect.objectContaining({
            firstDay: "2026-06-22",
            lastDay: "2026-07-05",
            state: "requested",
          }),
        }),
      }),
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          unit: "weeks",
          timeOff: expect.objectContaining({ state: "approved" }),
        }),
      }),
    ]);
    const sent = JSON.stringify(events);
    expect(sent).not.toMatch(/arrival/i);
    expect(sent).not.toMatch(/birth/i);
    expect(sent).not.toMatch(/children/i);
    expect(sent).not.toContain("2026-06-12");
  });
});

test.describe(`${users.sara.name}, Cobalt Facilities' Owner`, () => {
  test.use({ user: "sara" });

  test("approves both of Priyanka's requests for one Arrival with Approve all", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team/${placingWorker.id}`);

    const selected = page.getByRole("region", { name: "Selected Worker" });
    const toDecide = selected.getByRole("region", { name: "To decide" });
    const leave = toDecide.getByRole("article", {
      name: "Leave for Placement, expected 27 Jul 2026",
    });
    await expect(leave).toContainText(
      `${placingWorker.name} asks for Leave: Placement, expected 27 Jul 2026`,
    );
    await expect(
      leave.getByRole("listitem", {
        name: "Adoption leave, 27 Jul 2026 – 13 Dec 2026",
      }),
    ).toContainText("20 weeks");
    await expect(
      leave.getByRole("listitem", {
        name: "Shared parental leave, 14 Dec 2026 – 7 Feb 2027",
      }),
    ).toContainText("8 weeks");
    await leave.getByRole("button", { name: "Approve all" }).click();

    await expect(leave).toHaveCount(0);
    await expect(
      selected.getByRole("button", {
        name: "Monday 27 July 2026: Working day, 8 hours, Adoption leave (Approved)",
      }),
    ).toBeVisible();
    await expect(
      selected.getByRole("status").filter({ hasText: /wasn’t decided/ }),
    ).toHaveCount(0);
  });
});
