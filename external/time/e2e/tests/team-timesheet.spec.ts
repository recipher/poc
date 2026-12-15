import type { Page } from "@playwright/test";

import {
  askingWorker,
  kenjisRecordedDay,
  stubUrl,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, pageAs, test, enterTime } from "../test.ts";

// An Approver's Correction (ADR 0080): tom, Brightside Homes'
// Owner, corrects the day Kenji Watanabe recorded on Tuesday 2 June from
// the Timesheet tab on Kenji's page in Team, with a reason. The save's
// `Timesheet day changed` reaches the stub's Bus, whose forwarder Nudges
// Kenji's My timesheet, open in another browser, which shows the
// Correction without a reload. Brightside Homes' Policy in Japan, which
// the global setup adds, makes Kenji's Timesheet Required; no other spec
// touches his Timesheet. Before it, tom's list says how many of Kenji's
// days are Missing, the one Worker of his who has any: the Working days
// from 1 June to the last one gone but the 2nd, which he recorded.

test.use({ user: "tom" });

/** How long a write may take to show on the other page. */
const nudged = { timeout: 10_000 };

const { id } = askingWorker;
const { label } = kenjisRecordedDay;
const reason = "He started early for the delivery";

/** A Week sheet's row for the day named `label`, such as "Tue 2 Jun". */
const dayRow = (page: Page) =>
  page.getByRole("row", { name: new RegExp(`^${label}\\b`) });

test("tom corrects Kenji's day from Team's Timesheet tab, announced at the Bus, and Kenji's sheet shows it at once", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const kenji = await pageAs(browser, "kenji");
  try {
    // Kenji listens on his own sheet. Nothing replays a Nudge, so it waits
    // until it hears them before tom saves.
    await open(kenji.page, `${timeUrl}/my-timesheet?week=2026-06-01`);
    await expect(kenji.page.locator(":root")).toHaveAttribute(
      "data-nudges",
      "connected",
      nudged,
    );
    await kenji.page.evaluate(() => {
      (window as { unreloaded?: boolean }).unreloaded = true;
    });
    const kenjisDay = dayRow(kenji.page);
    await expect(kenjisDay).toContainText("09:00–17:00");

    await open(page, `${timeUrl}/team`);
    const list = page.getByRole("region", { name: "Team" });
    const row = list.getByRole("link", { name: new RegExp(askingWorker.name) });
    await expect(row.getByText("9 missing")).toBeVisible();
    await list
      .getByRole("checkbox", { name: "Only with missing days (9)" })
      .click();
    await expect(page).toHaveURL(`${timeUrl}/team?missing=1`);
    await expect(list.getByRole("link", { name: /missing/ })).toHaveCount(1);
    await expect(row).toHaveAttribute("href", `/team/${id}?missing=1`);

    await open(page, `${timeUrl}/team/${id}`);
    await page
      .getByRole("navigation", { name: "Worker" })
      .getByRole("link", { name: "Timesheet" })
      .click();
    await expect(page).toHaveURL(`${timeUrl}/team/${id}/timesheet`);
    // Monday 1 June, the day before, is Missing: it opens their week.
    await page
      .getByRole("region", { name: "Missing" })
      .getByRole("link", { name: "Mon 1 Jun" })
      .click();
    await expect(page).toHaveURL(
      `${timeUrl}/team/${id}/timesheet?week=2026-06-01`,
    );

    const day = dayRow(page);
    await day.click();
    await expect(page.getByText("Changing a recorded day")).toBeVisible();
    await enterTime(page.getByLabel("Start").first(), "08:00");
    await enterTime(page.getByLabel("End").first(), "16:00");
    await page.getByLabel("Why").fill(reason);
    await page.getByRole("button", { name: "Save" }).click();

    await expect(day).toContainText("08:00–16:00");
    await expect(day.getByRole("button", { name: "Changed" })).toBeVisible();

    await expect(kenjisDay).toContainText("08:00–16:00", nudged);
    await expect(
      kenjisDay.getByRole("button", { name: "Changed" }),
    ).toBeVisible();
    expect(
      await kenji.page.evaluate(
        () => (window as { unreloaded?: boolean }).unreloaded,
      ),
    ).toBe(true);
  } finally {
    await kenji.context.close();
  }

  const accepted = await page.request.get(`${stubUrl}/__test/events`);
  expect(accepted.ok()).toBe(true);
  expect(await accepted.json()).toContainEqual({
    source: "poc.time",
    detailType: "Timesheet day changed",
    detail: expect.objectContaining({
      by: expect.objectContaining({ name: users.tom.name }),
      reason,
      before: { stretches: [kenjisRecordedDay.stretch], notWorked: false },
      timesheetDay: expect.objectContaining({
        workerId: id,
        date: kenjisRecordedDay.date,
        stretches: [{ start: "08:00", end: "16:00" }],
        notWorked: false,
      }),
    }),
  });
});
