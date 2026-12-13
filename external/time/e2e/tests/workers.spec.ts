import {
  accountOwnerOf,
  archivedWorker,
  ownWorker,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

// Who sees which Workers is FGA's answer from the suite's store, where
// `e2e/fga.ts` wrote each User's tuples as Worker's and Account's drains
// would, filtering Time's Copy in `time_e2e`. Today's list is at
// `/workers` until Team's list replaces it.

test.describe(`${users.tom.name}, an Account Owner`, () => {
  test.use({ user: "tom" });

  test("sees only his Account's Workers", async ({ page }) => {
    await open(page, `${timeUrl}/workers`);

    const list = page.getByRole("region", { name: "Workers" });
    // Brightside Homes' six, less the one Archived, and no one else.
    const rows = list.getByRole("listitem");
    await expect(rows).toHaveCount(accountOwnerOf.workers - 1);
    await expect(rows.filter({ hasText: accountOwnerOf.name })).toHaveCount(
      accountOwnerOf.workers - 1,
    );
    await expect(list.getByText("Page 1 of 1")).toBeVisible();
    // Sanne Visser is on Acme Construction, which isn't his.
    await expect(list.getByText(ownWorker.name)).toHaveCount(0);
  });

  test("searches, pages and shows the Archived", async ({ page }) => {
    await open(page, `${timeUrl}/workers?size=2`);

    const list = page.getByRole("region", { name: "Workers" });
    await expect(list.getByText("Page 1 of 3")).toBeVisible();
    await list.getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL(`${timeUrl}/workers?page=2&size=2`);
    await expect(list.getByText("Page 2 of 3")).toBeVisible();

    await list
      .getByRole("searchbox", { name: "Search workers" })
      .fill("Electrician");
    await expect(page).toHaveURL(`${timeUrl}/workers?q=Electrician&size=2`);
    await expect(list.getByText("Page 1 of 2")).toBeVisible();
    await expect(list.getByText("Esther Maetala")).toHaveCount(0);

    await open(page, `${timeUrl}/workers`);
    await list.getByRole("link", { name: "Show archived" }).click();
    await expect(page).toHaveURL(`${timeUrl}/workers?archived`);
    await expect(
      list.getByRole("link", { name: /Brightside Homes/ }),
    ).toHaveCount(1);
    await expect(list.getByText(archivedWorker.name)).toBeVisible();
  });

  test("keeps the list's search onto a Worker's page and back", async ({
    page,
  }) => {
    // Narrow, where a Worker's page shows alone, with a link back.
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${timeUrl}/workers?q=Electrician&size=2`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    await expect(page).toHaveURL(
      `${timeUrl}/workers/01KH2DJ200ANPDR339BN0RCDS5?q=Electrician&size=2`,
    );
    await expect(
      page.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "All workers" }).click();
    await expect(page).toHaveURL(`${timeUrl}/workers?q=Electrician&size=2`);
    await expect(
      page.getByRole("searchbox", { name: "Search workers" }),
    ).toHaveValue("Electrician");
  });

  test("sees a Worker's header over the greyed strip", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/workers`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    const selected = page.getByRole("region", { name: "Selected worker" });
    await expect(
      selected.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(selected.getByText("Electrician").first()).toBeVisible();
    await expect(selected.getByText("Active")).toBeVisible();
    await expect(selected.getByText(accountOwnerOf.name)).toBeVisible();
    // In Isolation there's no Shell to follow a link through.
    await expect(selected.getByText("Open in Worker")).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    const strip = selected.getByRole("navigation", { name: "Worker" });
    for (const tab of ["Leave", "Absence", "Timesheets"]) {
      await expect(strip.getByText(tab)).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    await expect(strip.getByRole("link")).toHaveCount(0);
    await expect(
      selected.getByText("Leave, absence and timesheets will show here."),
    ).toBeVisible();
  });
});

test.describe(`${users.sanne.name}, a Worker who may view only herself`, () => {
  test.use({ user: "sanne" });

  test("goes straight to her own page, with no list", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${timeUrl}/workers`);

    await expect(page).toHaveURL(`${timeUrl}/workers/${ownWorker.id}`);
    await expect(
      page
        .getByRole("complementary", { name: "Worker" })
        .getByRole("heading", { name: ownWorker.name }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Workers" })).toHaveCount(0);
  });
});

test.describe(`${users.wendy.name}, a Workforce manager of a Worker Time doesn't hold`, () => {
  test.use({ user: "wendy" });

  test("sees the empty state", async ({ page }) => {
    await page.goto(`${timeUrl}/workers`);

    await expect(page).toHaveURL(`${timeUrl}/workers`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Workers" }),
    ).toBeVisible();
    await expect(
      page.getByText("No workers on your accounts yet."),
    ).toBeVisible();
  });
});
