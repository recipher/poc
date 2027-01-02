import type { Page } from "@playwright/test";

import {
  accountOwnerOf,
  archivedWorker,
  ownWorker,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

// Whose time each User may manage is FGA's answer from the suite's store,
// where `e2e/fga.ts` wrote each User's tuples as Worker's and Account's
// drains would, filtering Time's Copy in `time_e2e`. On the suite's fixed
// today, Luka Kovačević, on tom's Account, has the seed's Requested Annual
// leave, 29 June to 1 July 2026, for tom to decide.

const luka = { id: "01KEDEEB00QN9NMTWKHRHS5RQ9", name: "Luka Kovačević" };
const esther = { id: "01KK073A004WPDE1EXJYQ35EFR", name: "Esther Maetala" };

const day = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}:`) });

test.describe(`${users.tom.name}, an Account Owner`, () => {
  test.use({ user: "tom" });

  test("sees only his Account's Workers, under its name", async ({ page }) => {
    await open(page, `${timeUrl}/team`);

    const list = page.getByRole("region", { name: "Team" });
    // Brightside Homes' six, less the one Archived, and no one else.
    const group = list.getByRole("list", { name: accountOwnerOf.name });
    await expect(group.getByRole("link")).toHaveCount(
      accountOwnerOf.workers - 1,
    );
    await expect(list.getByRole("list")).toHaveCount(1);
    await expect(list.getByText(/^1 to (\d+) of \1$/)).toBeVisible();
    // Sanne Visser is on Acme Construction, which isn't his.
    await expect(list.getByText(ownWorker.name)).toHaveCount(0);
  });

  test("searches and shows the Archived", async ({ page }) => {
    await open(page, `${timeUrl}/team`);

    const list = page.getByRole("region", { name: "Team" });
    await list
      .getByRole("searchbox", { name: "Search Workers" })
      .fill("Electrician");
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician`);
    await expect(list.getByText("Esther Maetala")).toHaveCount(0);

    await open(page, `${timeUrl}/team`);
    await list.getByRole("button", { name: "Filter" }).click();
    await page.getByRole("switch", { name: "Show Archived" }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?archived`);
    await expect(list.getByText(archivedWorker.name)).toBeVisible();
  });

  test("keeps the list's search onto a Worker's page and back, narrow", async ({
    page,
  }) => {
    // Narrow, where a Worker's page shows alone.
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${timeUrl}/team?q=Electrician`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    await expect(page).toHaveURL(
      `${timeUrl}/team/01KH2DJ200ANPDR339BN0RCDS5?q=Electrician`,
    );
    await expect(
      page.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Team" })).toBeHidden();

    await page.getByRole("link", { name: "Back to Workers" }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician`);
    await expect(
      page.getByRole("searchbox", { name: "Search Workers" }),
    ).toHaveValue("Electrician");
  });

  test("sees who's off in the list's place on a narrow phone, a week at a time", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, `${timeUrl}/team?q=Electrician`);

    const views = page.getByRole("group", { name: "Team’s lists" });
    // All three fit on one line.
    await expect(views.getByRole("link")).toHaveCount(3);
    expect((await views.boundingBox())!.height).toBeLessThan(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
    await views.getByRole("link", { name: /^Who’s off/ }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician&list=off`);

    await expect(page.getByRole("searchbox")).toBeHidden();
    await expect(page.getByRole("button", { name: /^Filter/ })).toBeHidden();
    const off = page.getByRole("region", { name: /^Who’s off: This week/ });
    // Today, Monday, is the first day there.
    await expect(off.getByRole("heading", { level: 3 }).first()).toContainText(
      "Mon 15 Jun",
    );
    // Luka's request is the week after next.
    for (let week = 0; week < 2; week += 1) {
      await page.getByRole("button", { name: "Next week" }).click();
    }
    const shown = page.getByRole("region", {
      name: /^Who’s off: The week after next/,
    });
    const lukas = shown.getByRole("link", { name: luka.name }).first();
    await expect(lukas).toContainText("Annual leave · Requested");
    expect((await lukas.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await lukas.click();
    await expect(page.getByRole("heading", { name: luka.name })).toBeVisible();

    await page.getByRole("link", { name: "Back to Who’s off" }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician&list=off`);
    await expect(lukas).toBeVisible();

    // A wide screen shows the Workers, with who's off beside them.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(views.getByRole("link")).toHaveText(["Workers", /^Requests/]);
    await expect(views.getByRole("link", { name: "Workers" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByRole("region", { name: "Who’s off", exact: true }),
    ).toBeVisible();
  });

  test("sees a Worker's header beside the list", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    const selected = page.getByRole("region", { name: "Selected Worker" });
    await expect(
      selected.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(selected.getByText("Electrician").first()).toBeVisible();
    await expect(selected.getByText("Active")).toBeVisible();
    await expect(
      selected.getByRole("link", { name: accountOwnerOf.name }),
    ).toBeVisible();
    await expect(selected.getByText("Pay group")).toHaveCount(0);
    // In Isolation there's no Shell to follow a link through.
    await expect(selected.getByText("Open in Worker")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(page.getByRole("region", { name: "Team" })).toBeVisible();
  });

  test("sees Luka's request to decide, and approves it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team`);

    const row = page
      .getByRole("region", { name: "Team" })
      .getByRole("link", { name: new RegExp(luka.name) });
    await expect(row.getByText("1 to decide")).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(`${timeUrl}/team/${luka.id}`);

    const selected = page.getByRole("region", { name: "Selected Worker" });
    await expect(
      selected
        .getByRole("navigation", { name: "Worker" })
        .getByRole("link", { name: "Time off" }),
    ).toHaveAttribute("aria-current", "page");
    const toDecide = selected.getByRole("region", { name: "To decide" });
    const request = toDecide.getByRole("article");
    await expect(request).toHaveCount(1);
    await expect(request).toContainText("Annual leave");
    await expect(request).toContainText("3 days");
    await request.getByRole("button", { name: "Approve" }).click();

    await expect(
      selected.getByRole("button", {
        name: "Monday 29 June 2026: Working day, 8 hours, Annual leave (Approved)",
      }),
    ).toBeVisible();
    await expect(toDecide).toHaveCount(0);
    await expect(row.getByText(/to decide/)).toHaveCount(0);
  });

  test("records Leave for Esther, which approves it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team/${esther.id}`);

    const selected = page.getByRole("region", { name: "Selected Worker" });
    await day(page, "Tuesday 4 August 2026").click();
    await day(page, "Wednesday 5 August 2026").click();
    const recording = page.getByRole("form", { name: "Time off" });
    await recording.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "Annual leave" }).click();
    const counts = recording.getByRole("region", { name: "What it counts" });
    await expect(counts).toContainText("Counts 2 days");
    await expect(
      recording.getByText("Recording it approves it."),
    ).toBeVisible();
    await recording.getByRole("button", { name: "Record Leave" }).click();

    await expect(
      selected.getByRole("button", {
        name: "Tuesday 4 August 2026: Working day, 8 hours, Annual leave (Approved)",
      }),
    ).toBeVisible();
  });

  test("follows an old Worker link to Team", async ({ page }) => {
    await page.goto(`${timeUrl}/workers/01KH2DJ200ANPDR339BN0RCDS5`);

    await expect(page).toHaveURL(`${timeUrl}/team/01KH2DJ200ANPDR339BN0RCDS5`);
  });
});

test.describe(`${users.sanne.name}, a Worker`, () => {
  test.use({ user: "sanne" });

  test("follows an old link to her own page to My time off", async ({
    page,
  }) => {
    await page.goto(`${timeUrl}/workers/${ownWorker.id}`);

    await expect(page).toHaveURL(`${timeUrl}/my-time-off`);
  });
});

test.describe(`${users.hana.name}, an HR manager`, () => {
  test.use({ user: "hana" });

  test("sees her Account's Workers, and may record Leave for them", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team/${esther.id}`);

    const group = page
      .getByRole("region", { name: "Team" })
      .getByRole("list", { name: accountOwnerOf.name });
    await expect(group.getByRole("link")).toHaveCount(
      accountOwnerOf.workers - 1,
    );
    await page.getByRole("button", { name: "Record Time off" }).click();
    await page
      .getByRole("form", { name: "Time off" })
      .getByRole("combobox", { name: "Type" })
      .click();
    await expect(
      page.getByRole("option", { name: "Annual leave" }),
    ).toBeVisible();
  });
});

test.describe(`${users.wendy.name}, a Workforce manager of a Worker Time doesn't hold`, () => {
  test.use({ user: "wendy" });

  test("sees an empty list", async ({ page }) => {
    await page.goto(`${timeUrl}/team`);

    await expect(
      page.getByRole("region", { name: "Team" }).getByText("No Workers yet"),
    ).toBeVisible();
  });
});

test.describe(`${users.alice.name}, an Administrator`, () => {
  // The seed makes Spain's Timesheet Required from four Mondays before
  // today, leaving Íñigo Fernández three Missing days in the last 4 weeks:
  // two in the last 7 and one older. No spec records his days.
  const inigo = { id: "01KFVSK900D2X72RNEB6CCWT4Q", name: "Íñigo Fernández" };

  test("sees Íñigo's Missing days, and narrows to Workers with any", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team?q=Fern%C3%A1ndez`);

    const list = page.getByRole("region", { name: "Team" });
    const row = list.getByRole("link", { name: new RegExp(inigo.name) });
    await expect(row.getByText("3 Missing")).toBeVisible();
    await list.getByRole("button", { name: "Filter" }).click();
    const filter = page.getByRole("switch", {
      name: /^Only with Missing days \(\d+\)$/,
    });
    await expect(filter).not.toBeChecked();

    await filter.click();
    await expect(page).toHaveURL(`${timeUrl}/team?q=Fern%C3%A1ndez&missing`);
    await expect(filter).toBeChecked();
    await expect(row).toHaveAttribute(
      "href",
      `/team/${inigo.id}?q=Fern%C3%A1ndez&missing`,
    );
  });

  test("sees who's off all week once, above the days, on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${timeUrl}/team?list=off`);

    const off = page.getByRole("region", { name: /^Who’s off: This week/ });
    const headings = off.getByRole("heading", { level: 3 });
    await expect(headings.first()).toHaveText("All week");
    await expect(headings.nth(1)).toContainText("Mon 15 Jun");
    // The seed's Emily Carter is on Maternity leave throughout.
    const emily = off.getByRole("link", { name: /^Emily Carter:/ });
    await expect(emily).toHaveCount(1);
    await expect(
      off.getByRole("list", { name: "All week" }).getByRole("link", {
        name: "Emily Carter: Maternity leave (Approved)",
      }),
    ).toBeVisible();
    await expect(emily).toHaveAttribute("href", /^\/team\/\w+\?list=off$/);
  });
});
